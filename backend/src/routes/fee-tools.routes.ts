import { Router } from 'express'
import { z } from 'zod'
import { pool } from '../config/database'
import { authenticate } from '../middleware/auth.middleware'
import { requireAccess, requireRole } from '../middleware/authorize.middleware'
import { crudRouter, f, validId } from '../lib/crud'
import { audit } from '../lib/audit'

const router = Router()

const today = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .optional()

const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => !Number.isNaN(new Date(`${value}T00:00:00Z`).getTime()))

// Scholarships: only a school administrator approves a discount.
router.use(
  '/scholarships',
  crudRouter({
    table: 'scholarships',
    entity: 'scholarship',
    orderBy: 't.created_at DESC',
    searchColumns: ['student_id', 'kind', 'reason'],
    readRoles: ['school_admin', 'accountant', 'auditor'],
    writeRoles: ['school_admin'],
    fields: [
      f.ref('studentId', 'student_id', false),
      f.choice('kind', 'kind', ['Sibling', 'Staff Child', 'Sponsored', 'Merit', 'Other']),
      f.choice('discountType', 'discount_type', ['Percent', 'Fixed']),
      f.num('discountValue', 'discount_value', { min: 0.01, max: 99999999 }),
      f.text('reason', 'reason', 255, true),
      f.bool('active', 'active', true),
    ],
    extraSelect: [
      `(SELECT full_name FROM students WHERE student_id = t.student_id) AS "studentName"`,
    ],
  }),
)

// Everything below is for the school administrator and the accountant.
router.use(
  authenticate,
  requireAccess(
    ['school_admin', 'accountant', 'cashier', 'auditor'],
    ['school_admin', 'accountant', 'cashier'],
  ),
)

// GET /api/fee-tools/receipts/:receiptNo
router.get('/receipts/:receiptNo', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT p.receipt_no, p.amount::float8 AS amount, p.method, p.reference,
              TO_CHAR(p.payment_date, 'YYYY-MM-DD') AS date,
              i.invoice_no, i.student_id, i.student_name, i.grade, i.fee_name,
              i.amount::float8 AS invoice_amount,
              i.discount_amount::float8 AS discount_amount,
              COALESCE((SELECT SUM(x.amount) FROM payments x
                        WHERE x.invoice_id = i.id), 0)::float8 AS paid_total,
              (SELECT full_name FROM users WHERE id = p.created_by) AS received_by
       FROM payments p JOIN invoices i ON i.id = p.invoice_id
       WHERE p.receipt_no = $1`,
      [req.params.receiptNo],
    )

    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Receipt not found.' })
    }

    const row = result.rows[0]
    const school = await pool.query(
      `SELECT settings FROM app_settings WHERE category = 'school'`,
    )
    const finance = await pool.query(
      `SELECT settings->>'currency' AS currency FROM app_settings WHERE category = 'finance'`,
    )

    return res.status(200).json({
      success: true,
      receipt: {
        receiptNo: row.receipt_no,
        date: row.date,
        amount: row.amount,
        method: row.method,
        reference: row.reference,
        invoiceNo: row.invoice_no,
        studentId: row.student_id,
        studentName: row.student_name,
        grade: row.grade,
        feeName: row.fee_name,
        invoiceAmount: row.invoice_amount,
        discountAmount: row.discount_amount,
        balance: Math.max(row.invoice_amount - row.paid_total, 0),
        receivedBy: row.received_by ?? '',
        currency: finance.rows[0]?.currency || 'ETB',
        school: {
          name: school.rows[0]?.settings?.schoolName || 'Yema School',
          address: school.rows[0]?.settings?.address || '',
          phone: school.rows[0]?.settings?.phone || '',
        },
      },
    })
  } catch (error) {
    console.error('Receipt error:', error)

    return res.status(500).json({ success: false, message: 'Unable to load the receipt.' })
  }
})

const installmentSchema = z.object({
  studentId: z.string().trim().min(1).max(30),
  feeStructureId: z.string().regex(/^\d+$/),
  count: z.number().int().min(2).max(12),
  firstDueDate: date,
})

// POST /api/fee-tools/installments
// Splits one fee into equal monthly invoices (after any scholarship).
router.post('/installments', requireRole('school_admin', 'accountant'), async (req, res) => {
  const parsed = installmentSchema.safeParse(req.body)

  if (!parsed.success || !validId(parsed.data.feeStructureId)) {
    return res.status(400).json({
      success: false,
      message: 'Please provide a student, a fee, 2 to 12 installments and a first due date.',
    })
  }

  const { studentId, feeStructureId, count, firstDueDate } = parsed.data
  const client = await pool.connect()

  try {
    await client.query('BEGIN')

    const context = await client.query(
      `SELECT s.student_id, s.full_name, s.grade, f.id AS fee_id, f.name,
              f.grade AS fee_grade, f.amount
       FROM students s CROSS JOIN fee_structures f
       WHERE LOWER(s.student_id) = LOWER($1) AND f.id = $2::bigint`,
      [studentId, feeStructureId],
    )

    if (context.rows.length === 0) {
      await client.query('ROLLBACK')
      return res.status(404).json({ success: false, message: 'Student or fee not found.' })
    }

    const c = context.rows[0]

    if (c.fee_grade !== 'All Grades' && c.fee_grade !== c.grade) {
      await client.query('ROLLBACK')
      return res.status(400).json({
        success: false,
        message: 'This fee does not apply to the student grade.',
      })
    }

    const fee = Number(c.amount)
    const scholarships = await client.query(
      `SELECT kind, discount_type, discount_value FROM scholarships
       WHERE student_id = $1 AND active`,
      [c.student_id],
    )

    let discount = 0
    const kinds: string[] = []

    for (const row of scholarships.rows) {
      const value = Number(row.discount_value)
      discount += row.discount_type === 'Percent' ? (fee * value) / 100 : value
      kinds.push(row.kind)
    }

    discount = Math.min(Math.round(discount * 100) / 100, fee)
    const net = Math.round((fee - discount) * 100) / 100

    if (net <= 0) {
      await client.query('ROLLBACK')
      return res.status(400).json({
        success: false,
        message: 'The scholarship covers the full fee, so no invoices are needed.',
      })
    }

    // Work in cents so the installments add up exactly.
    const cents = Math.round(net * 100)
    const base = Math.floor(cents / count)
    const group = `INS-${Date.now()}`
    const created: string[] = []

    for (let index = 0; index < count; index += 1) {
      const part = index === count - 1 ? cents - base * (count - 1) : base
      const discountPart =
        Math.round((discount / count) * 100) / 100

      const due = new Date(`${firstDueDate}T00:00:00Z`)
      due.setUTCMonth(due.getUTCMonth() + index)

      const inserted = await client.query(
        `INSERT INTO invoices (student_id, student_name, grade, fee_structure_id,
                               fee_name, amount, due_date, created_by,
                               discount_amount, discount_reason, installment_group)
         VALUES ($1, $2, $3, $4, $5, $6, $7::date, $8, $9, $10, $11)
         RETURNING invoice_no`,
        [
          c.student_id, c.full_name, c.grade, c.fee_id, c.name,
          part / 100, due.toISOString().slice(0, 10),
          res.locals.authUser.id, discountPart, kinds.join(', '), group,
        ],
      )

      created.push(inserted.rows[0].invoice_no as string)
    }

    await client.query('COMMIT')

    audit(res, 'action', 'installments', c.student_id, {
      group,
      count,
      invoices: created,
    })

    return res.status(201).json({ success: true, invoices: created })
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    console.error('Installments error:', error)

    return res.status(500).json({
      success: false,
      message: 'Unable to create the installments.',
    })
  } finally {
    client.release()
  }
})

// GET /api/fee-tools/overdue?today=YYYY-MM-DD
router.get('/overdue', async (req, res) => {
  const parsedToday = today.safeParse(req.query.today)

  if (!parsedToday.success) {
    return res.status(400).json({ success: false, message: 'Invalid date.' })
  }

  try {
    const result = await pool.query(
      `SELECT i.id::text AS id, i.invoice_no AS "invoiceNo",
              i.student_id AS "studentId", i.student_name AS "studentName",
              i.grade, i.fee_name AS "feeName",
              (i.amount - COALESCE(pt.paid, 0))::float8 AS balance,
              TO_CHAR(i.due_date, 'YYYY-MM-DD') AS "dueDate",
              (COALESCE($1::date, CURRENT_DATE) - i.due_date)::int AS "daysLate",
              s.guardian_name AS "guardianName", s.guardian_phone AS "guardianPhone",
              (SELECT COUNT(*)::int FROM reminder_log r WHERE r.invoice_id = i.id) AS reminders,
              (SELECT TO_CHAR(MAX(r.created_at), 'YYYY-MM-DD')
                 FROM reminder_log r WHERE r.invoice_id = i.id) AS "lastReminder"
       FROM invoices i
       JOIN students s ON s.student_id = i.student_id
       LEFT JOIN LATERAL (
         SELECT SUM(p.amount) AS paid FROM payments p WHERE p.invoice_id = i.id
       ) pt ON TRUE
       WHERE i.amount > COALESCE(pt.paid, 0)
         AND i.due_date < COALESCE($1::date, CURRENT_DATE)
       ORDER BY i.due_date, i.invoice_no`,
      [parsedToday.data ?? null],
    )

    return res.status(200).json({ success: true, items: result.rows })
  } catch (error) {
    console.error('Overdue error:', error)

    return res.status(500).json({ success: false, message: 'Unable to load overdue invoices.' })
  }
})

const reminderSchema = z.object({
  invoiceId: z.string().regex(/^\d+$/),
  channel: z.enum(['SMS', 'Phone Call', 'Telegram', 'In Person', 'Other']),
  message: z.string().trim().max(500).default(''),
})

// POST /api/fee-tools/reminders
// Records that a reminder was sent. Yema does not send the message itself.
router.post('/reminders', requireRole('school_admin', 'accountant'), async (req, res) => {
  const parsed = reminderSchema.safeParse(req.body)

  if (!parsed.success || !validId(parsed.data.invoiceId)) {
    return res.status(400).json({ success: false, message: 'Invalid reminder.' })
  }

  try {
    const inserted = await pool.query(
      `INSERT INTO reminder_log (invoice_id, channel, message, sent_by)
       VALUES ($1::bigint, $2, $3, $4) RETURNING id::text AS id`,
      [parsed.data.invoiceId, parsed.data.channel, parsed.data.message, res.locals.authUser.id],
    )

    audit(res, 'action', 'reminder', parsed.data.invoiceId, parsed.data)

    return res.status(201).json({ success: true, id: inserted.rows[0].id })
  } catch (error) {
    if ((error as { code?: string }).code === '23503') {
      return res.status(404).json({ success: false, message: 'Invoice not found.' })
    }

    console.error('Reminder error:', error)

    return res.status(500).json({ success: false, message: 'Unable to record the reminder.' })
  }
})

// Expected cash for a day: cash fees and other cash income received, minus
// approved cash expenses paid.
async function expectedCash(day: string) {
  const result = await pool.query(
    `SELECT
       (COALESCE((SELECT SUM(amount) FROM payments
                  WHERE payment_date = $1::date AND method = 'Cash'), 0)
        + COALESCE((SELECT SUM(amount) FROM income_records
                    WHERE income_date = $1::date AND payment_method = 'Cash'), 0))::float8 AS received,
       COALESCE((SELECT SUM(amount) FROM expenses
                 WHERE expense_date = $1::date AND payment_method = 'Cash' AND status = 'Approved'), 0)::float8 AS spent`,
    [day],
  )

  const { received, spent } = result.rows[0] as { received: number; spent: number }

  return { received, spent, expected: Math.round((received - spent) * 100) / 100 }
}

// GET /api/fee-tools/cash-closings
router.get('/cash-closings', async (_req, res) => {
  try {
    const result = await pool.query(
      `SELECT c.id::text AS id, TO_CHAR(c.closing_date, 'YYYY-MM-DD') AS date,
              c.expected_cash::float8 AS "expectedCash",
              c.counted_cash::float8 AS "countedCash",
              c.difference::float8 AS difference, c.note,
              (SELECT full_name FROM users WHERE id = c.closed_by) AS "closedBy"
       FROM cash_closings c ORDER BY c.closing_date DESC LIMIT 100`,
    )

    return res.status(200).json({ success: true, items: result.rows })
  } catch (error) {
    console.error('Cash closings error:', error)

    return res.status(500).json({ success: false, message: 'Unable to load cash closings.' })
  }
})

// GET /api/fee-tools/cash-closings/preview?date=YYYY-MM-DD
router.get('/cash-closings/preview', async (req, res) => {
  const day = date.safeParse(req.query.date)

  if (!day.success) {
    return res.status(400).json({ success: false, message: 'A valid date is required.' })
  }

  try {
    return res.status(200).json({ success: true, ...(await expectedCash(day.data)) })
  } catch (error) {
    console.error('Cash preview error:', error)

    return res.status(500).json({ success: false, message: 'Unable to calculate cash.' })
  }
})

const closingSchema = z.object({
  date,
  countedCash: z.number().min(0).max(999999999),
  note: z.string().trim().max(255).default(''),
})

// POST /api/fee-tools/cash-closings
router.post('/cash-closings', async (req, res) => {
  const parsed = closingSchema.safeParse(req.body)

  if (!parsed.success) {
    return res.status(400).json({ success: false, message: 'Please provide a date and counted cash.' })
  }

  try {
    const { expected } = await expectedCash(parsed.data.date)
    const difference = Math.round((parsed.data.countedCash - expected) * 100) / 100

    const inserted = await pool.query(
      `INSERT INTO cash_closings (closing_date, expected_cash, counted_cash, difference, note, closed_by)
       VALUES ($1::date, $2, $3, $4, $5, $6) RETURNING id::text AS id`,
      [parsed.data.date, expected, parsed.data.countedCash, difference, parsed.data.note, res.locals.authUser.id],
    )

    audit(res, 'action', 'cash closing', parsed.data.date, { expected, ...parsed.data, difference })

    return res.status(201).json({
      success: true,
      id: inserted.rows[0].id,
      expectedCash: expected,
      difference,
    })
  } catch (error) {
    if ((error as { code?: string }).code === '23505') {
      return res.status(409).json({
        success: false,
        message: 'This day has already been closed.',
      })
    }

    console.error('Cash closing error:', error)

    return res.status(500).json({ success: false, message: 'Unable to close the day.' })
  }
})

export default router
