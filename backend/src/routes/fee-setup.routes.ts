import { Router } from 'express'
import { z } from 'zod'
import { pool } from '../config/database'
import { authenticate } from '../middleware/auth.middleware'
import { requireAccess } from '../middleware/authorize.middleware'
import { audit } from '../lib/audit'
import { computeDiscount } from '../lib/fees'
import { assertPeriodOpen, PeriodClosedError } from '../lib/ledger'

const router = Router()

router.use(
  authenticate,
  requireAccess(['school_admin', 'accountant', 'auditor'], ['school_admin', 'accountant']),
)

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const idOk = (v: string) => /^\d{1,18}$/.test(v)

// -------------------------------------------------------------- settings ---
router.get('/settings', async (_req, res) => {
  try {
    const result = await pool.query(
      `SELECT grace_days AS "graceDays", penalty_type AS "penaltyType",
              penalty_value::float8 AS "penaltyValue" FROM fee_settings WHERE id = 1`,
    )

    return res.status(200).json({ success: true, settings: result.rows[0] })
  } catch (error) {
    console.error('Fee settings error:', error)
    return res.status(500).json({ success: false, message: 'Unable to load fee settings.' })
  }
})

router.put('/settings', async (req, res) => {
  const parsed = z
    .object({
      graceDays: z.number().int().min(0).max(365),
      penaltyType: z.enum(['None', 'Percent', 'Fixed']),
      penaltyValue: z.number().min(0).max(99999999),
    })
    .refine((v) => v.penaltyType !== 'Percent' || v.penaltyValue <= 100, 'A percentage cannot be above 100.')
    .safeParse(req.body)

  if (!parsed.success) {
    return res.status(400).json({ success: false, message: 'Please check the grace period and penalty values.' })
  }

  try {
    const d = parsed.data

    await pool.query(
      `UPDATE fee_settings SET grace_days = $1, penalty_type = $2, penalty_value = $3 WHERE id = 1`,
      [d.graceDays, d.penaltyType, d.penaltyValue],
    )

    audit(res, 'update', 'fee-settings', 1, d)
    return res.status(200).json({ success: true })
  } catch (error) {
    console.error('Save fee settings error:', error)
    return res.status(500).json({ success: false, message: 'Unable to save fee settings.' })
  }
})

// ------------------------------------------------------------ structures ---
router.get('/structures', async (_req, res) => {
  try {
    const result = await pool.query(
      `SELECT f.id::text AS id, f.name, f.frequency, f.grade, f.amount::float8 AS amount,
              f.academic_year AS "academicYear", f.fee_type AS "feeType", f.active,
              (SELECT COUNT(*) FROM fee_assignments a WHERE a.fee_structure_id = f.id AND a.status = 'Active')::int AS assigned,
              (SELECT COUNT(*) FROM invoices i WHERE i.fee_structure_id = f.id)::int AS invoices
       FROM fee_structures f ORDER BY f.academic_year DESC, f.name, f.grade`,
    )

    return res.status(200).json({ success: true, structures: result.rows })
  } catch (error) {
    console.error('Structures error:', error)
    return res.status(500).json({ success: false, message: 'Unable to load fee structures.' })
  }
})

router.put('/structures/:id', async (req, res) => {
  const parsed = z
    .object({
      amount: z.number().positive().max(99999999),
      academicYear: z.string().trim().max(20).default(''),
      active: z.boolean(),
    })
    .safeParse(req.body)
  const id = String(req.params.id)

  if (!parsed.success || !idOk(id)) {
    return res.status(400).json({ success: false, message: 'Please provide a valid amount.' })
  }

  const client = await pool.connect()

  try {
    await client.query('BEGIN')

    const old = await client.query(`SELECT amount::float8 AS amount FROM fee_structures WHERE id = $1::bigint FOR UPDATE`, [id])

    if (old.rows.length === 0) {
      await client.query('ROLLBACK')
      return res.status(404).json({ success: false, message: 'Fee structure not found.' })
    }

    const d = parsed.data

    // Existing invoices keep their own amount; only future invoices use the new one.
    if (Math.abs(old.rows[0].amount - d.amount) > 0.000001) {
      await client.query(
        `INSERT INTO fee_structure_history (fee_structure_id, old_amount, new_amount, changed_by)
         VALUES ($1::bigint, $2, $3, $4)`,
        [id, old.rows[0].amount, d.amount, res.locals.authUser.id],
      )
    }

    await client.query(
      `UPDATE fee_structures SET amount = $2, academic_year = $3, active = $4, updated_at = CURRENT_TIMESTAMP
       WHERE id = $1::bigint`,
      [id, d.amount, d.academicYear, d.active],
    )

    await client.query('COMMIT')
    audit(res, 'update', 'fee-structure', id, d)

    return res.status(200).json({ success: true })
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    console.error('Update structure error:', error)
    return res.status(500).json({ success: false, message: 'Unable to update the fee structure.' })
  } finally {
    client.release()
  }
})

router.get('/structures/:id/history', async (req, res) => {
  const id = String(req.params.id)

  if (!idOk(id)) return res.status(400).json({ success: false, message: 'Invalid fee structure.' })

  try {
    const result = await pool.query(
      `SELECT h.old_amount::float8 AS "oldAmount", h.new_amount::float8 AS "newAmount",
              TO_CHAR(h.changed_at, 'YYYY-MM-DD HH24:MI') AS "changedAt",
              (SELECT full_name FROM users WHERE id = h.changed_by) AS "changedBy"
       FROM fee_structure_history h WHERE h.fee_structure_id = $1::bigint ORDER BY h.id DESC`,
      [id],
    )

    return res.status(200).json({ success: true, history: result.rows })
  } catch (error) {
    console.error('Structure history error:', error)
    return res.status(500).json({ success: false, message: 'Unable to load the history.' })
  }
})

// ------------------------------------------------------------ assignments ---
router.get('/assignments', async (req, res) => {
  const structureId = typeof req.query.structureId === 'string' ? req.query.structureId : ''
  const studentId = typeof req.query.studentId === 'string' ? req.query.studentId : ''

  try {
    const result = await pool.query(
      `SELECT a.id::text AS id, a.student_id AS "studentId", s.full_name AS "studentName", s.grade, s.section,
              f.id::text AS "feeStructureId", f.name AS "feeName", f.frequency,
              COALESCE(a.custom_amount, f.amount)::float8 AS amount, a.status, a.note
       FROM fee_assignments a
       JOIN students s ON s.student_id = a.student_id
       JOIN fee_structures f ON f.id = a.fee_structure_id
       WHERE ($1 = '' OR a.fee_structure_id = $1::bigint) AND ($2 = '' OR a.student_id = $2)
       ORDER BY s.grade, s.full_name LIMIT 1000`,
      [idOk(structureId) ? structureId : '', studentId],
    )

    return res.status(200).json({ success: true, assignments: result.rows })
  } catch (error) {
    console.error('Assignments error:', error)
    return res.status(500).json({ success: false, message: 'Unable to load fee assignments.' })
  }
})

const assignSchema = z.object({
  feeStructureId: z.string().regex(/^\d+$/),
  studentIds: z.array(z.string().trim().min(1).max(30)).max(2000).optional(),
  grade: z.string().trim().max(30).optional(),
  section: z.string().trim().max(30).optional(),
  customAmount: z.number().positive().max(99999999).optional(),
  note: z.string().trim().max(255).default(''),
})

// Assign a fee to chosen students, or to a whole grade / section. A student
// can only be assigned the same fee once.
router.post('/assignments', async (req, res) => {
  const parsed = assignSchema.safeParse(req.body)

  if (!parsed.success) {
    return res.status(400).json({ success: false, message: 'Choose a fee and the students it applies to.' })
  }

  const d = parsed.data

  try {
    const fee = await pool.query(`SELECT grade, fee_type FROM fee_structures WHERE id = $1::bigint`, [d.feeStructureId])

    if (fee.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Fee structure not found.' })
    }

    if (d.customAmount !== undefined && fee.rows[0].fee_type !== 'Variable') {
      return res.status(400).json({ success: false, message: 'A custom amount is only for variable fees.' })
    }

    const grade = d.grade || (fee.rows[0].grade === 'All Grades' ? '' : fee.rows[0].grade)

    if (!d.studentIds?.length && !grade && !d.section) {
      return res.status(400).json({ success: false, message: 'Choose students, or a grade or section.' })
    }

    const result = await pool.query(
      `INSERT INTO fee_assignments (student_id, fee_structure_id, custom_amount, note, created_by)
       SELECT s.student_id, $1::bigint, $2, $3, $4
       FROM students s
       WHERE s.status = 'Active'
         AND ($5::text[] IS NULL OR s.student_id = ANY($5::text[]))
         AND ($6 = '' OR s.grade = $6)
         AND ($7 = '' OR s.section = $7)
       ON CONFLICT (student_id, fee_structure_id) DO NOTHING
       RETURNING id`,
      [d.feeStructureId, d.customAmount ?? null, d.note, res.locals.authUser.id, d.studentIds?.length ? d.studentIds : null, d.studentIds?.length ? '' : grade, d.studentIds?.length ? '' : d.section ?? ''],
    )

    audit(res, 'create', 'fee-assignment', d.feeStructureId, { assigned: result.rowCount })

    return res.status(201).json({ success: true, assigned: result.rowCount ?? 0 })
  } catch (error) {
    console.error('Assign fee error:', error)
    return res.status(500).json({ success: false, message: 'Unable to assign the fee.' })
  }
})

router.post('/assignments/:id/status', async (req, res) => {
  const parsed = z.object({ status: z.enum(['Active', 'Stopped']) }).safeParse(req.body)
  const id = String(req.params.id)

  if (!parsed.success || !idOk(id)) return res.status(400).json({ success: false, message: 'Invalid request.' })

  try {
    const result = await pool.query(
      `UPDATE fee_assignments SET status = $2 WHERE id = $1::bigint RETURNING id`,
      [id, parsed.data.status],
    )

    if (result.rows.length === 0) return res.status(404).json({ success: false, message: 'Assignment not found.' })

    audit(res, 'update', 'fee-assignment', id, parsed.data)
    return res.status(200).json({ success: true })
  } catch (error) {
    console.error('Assignment status error:', error)
    return res.status(500).json({ success: false, message: 'Unable to update the assignment.' })
  }
})

router.delete('/assignments/:id', async (req, res) => {
  const id = String(req.params.id)

  if (!idOk(id)) return res.status(400).json({ success: false, message: 'Invalid assignment.' })

  try {
    await pool.query(`DELETE FROM fee_assignments WHERE id = $1::bigint`, [id])
    audit(res, 'delete', 'fee-assignment', id)
    return res.status(200).json({ success: true })
  } catch (error) {
    console.error('Delete assignment error:', error)
    return res.status(500).json({ success: false, message: 'Unable to remove the assignment.' })
  }
})

// -------------------------------------------------------- bulk invoicing ---
const bulkSchema = z.object({
  feeStructureId: z.string().regex(/^\d+$/),
  // Billing period label, for example 2026-12, 2026-Q2 or 2026.
  period: z.string().trim().min(2).max(20),
  dueDate: day,
  grade: z.string().trim().max(30).optional(),
  section: z.string().trim().max(30).optional(),
})

router.post('/bulk-invoices', async (req, res) => {
  const parsed = bulkSchema.safeParse(req.body)

  if (!parsed.success) {
    return res.status(400).json({ success: false, message: 'Choose a fee, a billing period and a due date.' })
  }

  const d = parsed.data
  const client = await pool.connect()

  try {
    await assertPeriodOpen(new Date().toLocaleDateString('en-CA'), client)
    await client.query('BEGIN')

    const fee = await client.query(
      `SELECT id, name, amount::float8 AS amount, active FROM fee_structures WHERE id = $1::bigint`,
      [d.feeStructureId],
    )

    if (fee.rows.length === 0 || !fee.rows[0].active) {
      await client.query('ROLLBACK')
      return res.status(400).json({ success: false, message: 'This fee structure is not active.' })
    }

    const targets = await client.query(
      `SELECT s.student_id, s.full_name, s.grade, COALESCE(a.custom_amount, f.amount)::float8 AS gross
       FROM fee_assignments a
       JOIN students s ON s.student_id = a.student_id AND s.status = 'Active'
       JOIN fee_structures f ON f.id = a.fee_structure_id
       WHERE a.fee_structure_id = $1::bigint AND a.status = 'Active'
         AND ($2 = '' OR s.grade = $2) AND ($3 = '' OR s.section = $3)
       ORDER BY s.grade, s.full_name`,
      [d.feeStructureId, d.grade ?? '', d.section ?? ''],
    )

    let created = 0
    let existing = 0
    let covered = 0

    for (const t of targets.rows) {
      const discount = await computeDiscount(client, t.student_id, t.gross)
      const net = Math.round((t.gross - discount.amount) * 100) / 100

      if (net <= 0) {
        covered += 1
        continue
      }

      const inserted = await client.query(
        `INSERT INTO invoices (student_id, student_name, grade, fee_structure_id, fee_name, amount,
                               due_date, created_by, discount_amount, discount_reason, billing_period)
         VALUES ($1, $2, $3, $4::bigint, $5, $6, $7, $8, $9, $10, $11)
         ON CONFLICT (student_id, fee_structure_id, billing_period) WHERE billing_period IS NOT NULL
         DO NOTHING RETURNING id`,
        [t.student_id, t.full_name, t.grade, d.feeStructureId, fee.rows[0].name, net, d.dueDate,
         res.locals.authUser.id, discount.amount, discount.reason, d.period],
      )

      if (inserted.rows.length > 0) created += 1
      else existing += 1
    }

    await client.query('COMMIT')
    audit(res, 'action', 'bulk-invoices', d.feeStructureId, { period: d.period, created, existing })

    return res.status(201).json({
      success: true,
      created,
      alreadyBilled: existing,
      coveredByScholarship: covered,
      students: targets.rows.length,
    })
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)

    if (error instanceof PeriodClosedError) {
      return res.status(409).json({ success: false, message: error.message })
    }

    console.error('Bulk invoices error:', error)
    return res.status(500).json({ success: false, message: 'Unable to generate the invoices.' })
  } finally {
    client.release()
  }
})

// -------------------------------------------------------------- penalties ---
router.post('/penalties/apply', async (req, res) => {
  const parsed = z.object({ asOf: day.optional() }).safeParse(req.body ?? {})

  if (!parsed.success) return res.status(400).json({ success: false, message: 'Invalid date.' })

  const asOf = parsed.data.asOf ?? new Date().toLocaleDateString('en-CA')
  const client = await pool.connect()

  try {
    await assertPeriodOpen(asOf, client)
    await client.query('BEGIN')

    const settings = await client.query(
      `SELECT grace_days, penalty_type, penalty_value::float8 AS penalty_value FROM fee_settings WHERE id = 1`,
    )
    const s = settings.rows[0]

    if (s.penalty_type === 'None' || s.penalty_value <= 0) {
      await client.query('ROLLBACK')
      return res.status(400).json({ success: false, message: 'Set a late penalty in Fee Setup first.' })
    }

    let structure = await client.query(`SELECT id FROM fee_structures WHERE name = 'Penalty' ORDER BY id LIMIT 1`)

    if (structure.rows.length === 0) {
      structure = await client.query(
        `INSERT INTO fee_structures (name, frequency, grade, amount, created_by)
         VALUES ('Penalty', 'Monthly', 'All Grades', 1, $1) RETURNING id`,
        [res.locals.authUser.id],
      )
    }

    const due = await client.query(
      `SELECT i.id, i.student_id, i.student_name, i.grade, i.invoice_no,
              (i.amount - COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.invoice_id = i.id), 0))::float8 AS outstanding
       FROM invoices i
       WHERE i.fee_name <> 'Penalty' AND i.penalty_for IS NULL
         AND i.due_date + $1::int < $2::date
         AND i.amount > COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.invoice_id = i.id), 0)
         AND NOT EXISTS (SELECT 1 FROM invoices x WHERE x.penalty_for = i.id)`,
      [s.grace_days, asOf],
    )

    let created = 0

    for (const inv of due.rows) {
      const raw = s.penalty_type === 'Percent' ? (inv.outstanding * s.penalty_value) / 100 : s.penalty_value
      const amount = Math.round(raw * 100) / 100

      if (amount <= 0) continue

      await client.query(
        `INSERT INTO invoices (student_id, student_name, grade, fee_structure_id, fee_name, amount,
                               due_date, created_by, penalty_for)
         VALUES ($1, $2, $3, $4, 'Penalty', $5, ($6::date + 14), $7, $8)`,
        [inv.student_id, inv.student_name, inv.grade, structure.rows[0].id, amount, asOf,
         res.locals.authUser.id, inv.id],
      )
      created += 1
    }

    await client.query('COMMIT')
    audit(res, 'action', 'penalties', asOf, { created })

    return res.status(201).json({ success: true, created })
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)

    if (error instanceof PeriodClosedError) {
      return res.status(409).json({ success: false, message: error.message })
    }

    console.error('Apply penalties error:', error)
    return res.status(500).json({ success: false, message: 'Unable to apply penalties.' })
  } finally {
    client.release()
  }
})

export default router
