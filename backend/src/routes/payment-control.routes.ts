import { Router } from 'express'
import type { PoolClient } from 'pg'
import { z } from 'zod'
import { pool } from '../config/database'
import { authenticate } from '../middleware/auth.middleware'
import { requireAccess, requireRole } from '../middleware/authorize.middleware'
import { audit } from '../lib/audit'
import { assertPeriodOpen, PeriodClosedError } from '../lib/ledger'

const router = Router()

router.use(
  authenticate,
  requireAccess(
    ['school_admin', 'accountant', 'cashier', 'auditor'],
    ['school_admin', 'accountant', 'cashier'],
  ),
)

const adminOnly = requireRole('school_admin')
const accountantUp = requireRole('school_admin', 'accountant')
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const idOk = (v: string) => /^\d{1,18}$/.test(v)
const METHODS = ['Cash', 'Bank Transfer', 'Mobile Banking', 'POS', 'Other'] as const

function fail(res: import('express').Response, error: unknown, message: string) {
  if (error instanceof PeriodClosedError) {
    return res.status(409).json({ success: false, message: error.message })
  }

  if ((error as { code?: string }).code === '23505') {
    return res.status(409).json({ success: false, message: 'This reference or request already exists.' })
  }

  console.error(message, error)
  return res.status(500).json({ success: false, message })
}

// ------------------------------------------------- payment allocation ---
const allocateSchema = z.object({
  studentId: z.string().trim().min(1).max(30),
  amount: z.number().positive().max(99999999),
  method: z.enum(METHODS),
  paymentDate: day,
  reference: z.string().trim().max(100).default(''),
})

// One parent payment is spread over the student's oldest unpaid invoices.
router.post('/allocate', async (req, res) => {
  const parsed = allocateSchema.safeParse(req.body)

  if (!parsed.success) {
    return res.status(400).json({ success: false, message: 'Please provide a student, an amount, a method and a date.' })
  }

  const d = parsed.data
  const client = await pool.connect()

  try {
    await assertPeriodOpen(d.paymentDate, client)
    await client.query('BEGIN')

    const invoices = await client.query(
      `SELECT i.id, i.invoice_no,
              (i.amount - COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.invoice_id = i.id), 0))::float8 AS due
       FROM invoices i
       WHERE i.student_id = $1
         AND i.amount > COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.invoice_id = i.id), 0)
       ORDER BY i.due_date, i.id FOR UPDATE OF i`,
      [d.studentId],
    )

    const totalDue = invoices.rows.reduce((s, r) => s + r.due, 0)

    if (invoices.rows.length === 0) {
      await client.query('ROLLBACK')
      return res.status(409).json({ success: false, message: 'This student has no unpaid invoices.' })
    }

    if (d.amount - totalDue > 0.005) {
      await client.query('ROLLBACK')
      return res.status(409).json({
        success: false,
        message: `The payment is more than the student owes (ETB ${totalDue.toFixed(2)}).`,
      })
    }

    let left = Math.round(d.amount * 100)
    const receipts: Array<{ receiptNo: string; invoiceNo: string; amount: number }> = []
    let n = 0

    for (const inv of invoices.rows) {
      if (left <= 0) break

      const apply = Math.min(left, Math.round(inv.due * 100))

      n += 1

      const reference = d.reference ? (n === 1 ? d.reference : `${d.reference}-${n}`) : ''
      const inserted = await client.query(
        `INSERT INTO payments (invoice_id, amount, method, payment_date, reference, created_by)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING receipt_no`,
        [inv.id, apply / 100, d.method, d.paymentDate, reference, res.locals.authUser.id],
      )

      receipts.push({ receiptNo: inserted.rows[0].receipt_no, invoiceNo: inv.invoice_no, amount: apply / 100 })
      left -= apply
    }

    await client.query('COMMIT')
    audit(res, 'create', 'payment-allocation', d.studentId, { amount: d.amount, receipts: receipts.length })

    return res.status(201).json({ success: true, receipts })
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    return fail(res, error, 'Unable to record the payment.')
  } finally {
    client.release()
  }
})

// ------------------------------------------------ reversals and refunds ---
async function executeReversal(client: PoolClient, reversalId: string, adminId: unknown) {
  const row = await client.query(
    `SELECT payment_id FROM payment_reversals WHERE id = $1::bigint AND status = 'Pending' FOR UPDATE`,
    [reversalId],
  )

  if (row.rows.length === 0) return false

  const removed = await client.query(`DELETE FROM payments WHERE id = $1 RETURNING id`, [row.rows[0].payment_id])

  if (removed.rows.length === 0) {
    throw Object.assign(new Error('The payment no longer exists.'), { code: 'GONE' })
  }

  await client.query(
    `UPDATE payment_reversals SET status = 'Approved', decided_by = $2, decided_at = CURRENT_TIMESTAMP
     WHERE id = $1::bigint`,
    [reversalId, adminId],
  )

  return true
}

router.get('/reversals', async (req, res) => {
  const status = typeof req.query.status === 'string' ? req.query.status : ''

  try {
    const result = await pool.query(
      `SELECT r.id::text AS id, r.kind, r.status, r.receipt_no AS "receiptNo", r.invoice_no AS "invoiceNo",
              r.student_id AS "studentId", r.student_name AS "studentName", r.amount::float8 AS amount,
              r.method, TO_CHAR(r.payment_date, 'YYYY-MM-DD') AS "paymentDate", r.reason,
              TO_CHAR(r.created_at, 'YYYY-MM-DD') AS "requestedOn",
              (SELECT full_name FROM users WHERE id = r.requested_by) AS "requestedBy"
       FROM payment_reversals r WHERE ($1 = '' OR r.status = $1)
       ORDER BY r.id DESC LIMIT 300`,
      [status],
    )

    return res.status(200).json({ success: true, reversals: result.rows })
  } catch (error) {
    return fail(res, error, 'Unable to load reversals.')
  }
})

const reversalSchema = z.object({
  paymentId: z.string().regex(/^\d+$/),
  kind: z.enum(['Reversal', 'Refund']),
  reason: z.string().trim().min(3).max(255),
})

// The administrator reverses at once; anyone else asks and waits for approval.
router.post('/reversals', async (req, res) => {
  const parsed = reversalSchema.safeParse(req.body)

  if (!parsed.success) {
    return res.status(400).json({ success: false, message: 'Choose the payment and give a reason.' })
  }

  const d = parsed.data
  const isAdmin = res.locals.authUser.role === 'school_admin'
  const client = await pool.connect()

  try {
    await client.query('BEGIN')

    const payment = await client.query(
      `SELECT p.id, p.receipt_no, p.invoice_id, p.amount, p.method, p.reference,
              TO_CHAR(p.payment_date, 'YYYY-MM-DD') AS d, i.invoice_no, i.student_id, i.student_name
       FROM payments p JOIN invoices i ON i.id = p.invoice_id
       WHERE p.id = $1::bigint FOR UPDATE OF p`,
      [d.paymentId],
    )

    if (payment.rows.length === 0) {
      await client.query('ROLLBACK')
      return res.status(404).json({ success: false, message: 'Payment not found.' })
    }

    const p = payment.rows[0]

    if (isAdmin) await assertPeriodOpen(p.d, client)

    const created = await client.query(
      `INSERT INTO payment_reversals (kind, status, payment_id, receipt_no, invoice_id, invoice_no, student_id,
                                      student_name, amount, method, payment_date, reference, reason, requested_by)
       VALUES ($1, 'Pending', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING id::text AS id`,
      [d.kind, p.id, p.receipt_no, p.invoice_id, p.invoice_no, p.student_id, p.student_name, p.amount,
       p.method, p.d, p.reference, d.reason, res.locals.authUser.id],
    )

    let done = false

    if (isAdmin) done = await executeReversal(client, created.rows[0].id, res.locals.authUser.id)

    await client.query('COMMIT')
    audit(res, 'action', 'payment-reversal', created.rows[0].id, { kind: d.kind, receipt: p.receipt_no, done })

    return res.status(201).json({ success: true, status: done ? 'Approved' : 'Pending' })
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)

    if ((error as { code?: string }).code === '23505') {
      return res.status(409).json({ success: false, message: 'A request for this payment is already waiting for approval.' })
    }

    return fail(res, error, 'Unable to save the request.')
  } finally {
    client.release()
  }
})

router.post('/reversals/:id/decision', adminOnly, async (req, res) => {
  const parsed = z.object({ decision: z.enum(['Approved', 'Rejected']) }).safeParse(req.body)
  const id = String(req.params.id)

  if (!parsed.success || !idOk(id)) return res.status(400).json({ success: false, message: 'Invalid decision.' })

  const client = await pool.connect()

  try {
    await client.query('BEGIN')

    const found = await client.query(
      `SELECT TO_CHAR(payment_date, 'YYYY-MM-DD') AS d FROM payment_reversals WHERE id = $1::bigint AND status = 'Pending'`,
      [id],
    )

    if (found.rows.length === 0) {
      await client.query('ROLLBACK')
      return res.status(404).json({ success: false, message: 'This request is no longer waiting for approval.' })
    }

    if (parsed.data.decision === 'Approved') {
      await assertPeriodOpen(found.rows[0].d, client)
      await executeReversal(client, id, res.locals.authUser.id)
    } else {
      await client.query(
        `UPDATE payment_reversals SET status = 'Rejected', decided_by = $2, decided_at = CURRENT_TIMESTAMP WHERE id = $1::bigint`,
        [id, res.locals.authUser.id],
      )
    }

    await client.query('COMMIT')
    audit(res, 'action', 'payment-reversal', id, { decision: parsed.data.decision })

    return res.status(200).json({ success: true })
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)

    if ((error as { code?: string }).code === 'GONE') {
      return res.status(409).json({ success: false, message: 'The payment no longer exists.' })
    }

    return fail(res, error, 'Unable to save the decision.')
  } finally {
    client.release()
  }
})

// ------------------------------------------- invoice cancel and adjust ---
router.post('/invoices/:id/cancel', adminOnly, async (req, res) => {
  const parsed = z.object({ reason: z.string().trim().min(3).max(255) }).safeParse(req.body)
  const id = String(req.params.id)

  if (!parsed.success || !idOk(id)) {
    return res.status(400).json({ success: false, message: 'Please give a reason for cancelling.' })
  }

  const client = await pool.connect()

  try {
    await client.query('BEGIN')

    const inv = await client.query(
      `SELECT i.*, (SELECT COUNT(*) FROM payments p WHERE p.invoice_id = i.id)::int AS paid_count
       FROM invoices i WHERE i.id = $1::bigint FOR UPDATE`,
      [id],
    )

    if (inv.rows.length === 0) {
      await client.query('ROLLBACK')
      return res.status(404).json({ success: false, message: 'Invoice not found.' })
    }

    const i = inv.rows[0]

    if (i.paid_count > 0) {
      await client.query('ROLLBACK')
      return res.status(409).json({
        success: false,
        message: 'This invoice has payments. Reverse or refund the payments first.',
      })
    }

    await assertPeriodOpen(new Date(i.created_at).toLocaleDateString('en-CA'), client)

    await client.query(
      `INSERT INTO invoice_cancellations (invoice_no, student_id, student_name, fee_name, amount, discount_amount, reason, cancelled_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [i.invoice_no, i.student_id, i.student_name, i.fee_name, i.amount, i.discount_amount, parsed.data.reason, res.locals.authUser.id],
    )

    await client.query(`DELETE FROM invoices WHERE id = $1::bigint`, [id])
    await client.query('COMMIT')
    audit(res, 'action', 'invoice-cancel', i.invoice_no, { reason: parsed.data.reason })

    return res.status(200).json({ success: true })
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    return fail(res, error, 'Unable to cancel the invoice.')
  } finally {
    client.release()
  }
})

router.post('/invoices/:id/adjust', adminOnly, async (req, res) => {
  const parsed = z
    .object({ newAmount: z.number().positive().max(99999999), reason: z.string().trim().min(3).max(255) })
    .safeParse(req.body)
  const id = String(req.params.id)

  if (!parsed.success || !idOk(id)) {
    return res.status(400).json({ success: false, message: 'Please give the corrected amount and a reason.' })
  }

  const client = await pool.connect()

  try {
    await client.query('BEGIN')

    const inv = await client.query(
      `SELECT i.id, i.invoice_no, i.student_id, i.amount::float8 AS amount, i.created_at,
              COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.invoice_id = i.id), 0)::float8 AS paid
       FROM invoices i WHERE i.id = $1::bigint FOR UPDATE`,
      [id],
    )

    if (inv.rows.length === 0) {
      await client.query('ROLLBACK')
      return res.status(404).json({ success: false, message: 'Invoice not found.' })
    }

    const i = inv.rows[0]

    if (parsed.data.newAmount < i.paid - 0.000001) {
      await client.query('ROLLBACK')
      return res.status(409).json({
        success: false,
        message: `The new amount cannot be below what was already paid (ETB ${i.paid.toFixed(2)}).`,
      })
    }

    await assertPeriodOpen(new Date(i.created_at).toLocaleDateString('en-CA'), client)

    await client.query(`UPDATE invoices SET amount = $2, updated_at = CURRENT_TIMESTAMP WHERE id = $1::bigint`, [id, parsed.data.newAmount])
    await client.query(
      `INSERT INTO invoice_adjustments (invoice_no, student_id, old_amount, new_amount, reason, adjusted_by)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [i.invoice_no, i.student_id, i.amount, parsed.data.newAmount, parsed.data.reason, res.locals.authUser.id],
    )

    await client.query('COMMIT')
    audit(res, 'update', 'invoice-adjust', i.invoice_no, { from: i.amount, to: parsed.data.newAmount })

    return res.status(200).json({ success: true })
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    return fail(res, error, 'Unable to adjust the invoice.')
  } finally {
    client.release()
  }
})

router.get('/invoice-history', async (_req, res) => {
  try {
    const [cancelled, adjusted] = await Promise.all([
      pool.query(
        `SELECT invoice_no AS "invoiceNo", student_name AS "studentName", fee_name AS "feeName", amount::float8 AS amount,
                reason, TO_CHAR(cancelled_at, 'YYYY-MM-DD') AS date,
                (SELECT full_name FROM users WHERE id = cancelled_by) AS by
         FROM invoice_cancellations ORDER BY id DESC LIMIT 100`,
      ),
      pool.query(
        `SELECT invoice_no AS "invoiceNo", old_amount::float8 AS "oldAmount", new_amount::float8 AS "newAmount",
                reason, TO_CHAR(adjusted_at, 'YYYY-MM-DD') AS date,
                (SELECT full_name FROM users WHERE id = adjusted_by) AS by
         FROM invoice_adjustments ORDER BY id DESC LIMIT 100`,
      ),
    ])

    return res.status(200).json({ success: true, cancelled: cancelled.rows, adjusted: adjusted.rows })
  } catch (error) {
    return fail(res, error, 'Unable to load invoice history.')
  }
})

// ------------------------------------------- discounts and fee waivers ---
async function approveDiscount(client: PoolClient, id: string, adminId: unknown): Promise<string | null> {
  const found = await client.query(
    `SELECT * FROM discount_requests WHERE id = $1::bigint AND status = 'Pending' FOR UPDATE`,
    [id],
  )

  if (found.rows.length === 0) return 'This request is no longer waiting for approval.'

  const r = found.rows[0]

  if (r.invoice_id) {
    const inv = await client.query(
      `SELECT i.id, i.invoice_no, i.student_id, i.amount::float8 AS amount, i.created_at,
              COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.invoice_id = i.id), 0)::float8 AS paid
       FROM invoices i WHERE i.id = $1 FOR UPDATE`,
      [r.invoice_id],
    )

    if (inv.rows.length === 0) return 'The invoice no longer exists.'

    const i = inv.rows[0]
    const wanted = r.discount_type === 'Percent' ? (i.amount * Number(r.discount_value)) / 100 : Number(r.discount_value)
    const reduction = Math.round(Math.min(wanted, i.amount - i.paid) * 100) / 100

    if (reduction <= 0) return 'There is no unpaid balance left on this invoice to waive.'

    await assertPeriodOpen(new Date(i.created_at).toLocaleDateString('en-CA'), client)

    await client.query(
      `UPDATE invoices SET amount = amount - $2, discount_amount = discount_amount + $2,
              discount_reason = CASE WHEN discount_reason = '' THEN $3 ELSE discount_reason || ', ' || $3 END,
              updated_at = CURRENT_TIMESTAMP
       WHERE id = $1`,
      [r.invoice_id, reduction, r.kind],
    )
    await client.query(
      `INSERT INTO invoice_adjustments (invoice_no, student_id, old_amount, new_amount, reason, adjusted_by)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [i.invoice_no, i.student_id, i.amount, i.amount - reduction, `${r.kind}: ${r.reason}`, adminId],
    )
  } else {
    await client.query(
      `INSERT INTO scholarships (student_id, kind, discount_type, discount_value, reason, approved_by)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [r.student_id, r.kind, r.discount_type, r.discount_value, r.reason, adminId],
    )
  }

  await client.query(
    `UPDATE discount_requests SET status = 'Approved', decided_by = $2, decided_at = CURRENT_TIMESTAMP WHERE id = $1::bigint`,
    [id, adminId],
  )

  return null
}

router.get('/discounts', async (req, res) => {
  const status = typeof req.query.status === 'string' ? req.query.status : ''

  try {
    const result = await pool.query(
      `SELECT d.id::text AS id, d.student_id AS "studentId", s.full_name AS "studentName", d.kind,
              d.discount_type AS "discountType", d.discount_value::float8 AS "discountValue",
              (SELECT invoice_no FROM invoices WHERE id = d.invoice_id) AS "invoiceNo",
              d.reason, d.document_note AS "documentNote", d.status,
              TO_CHAR(d.created_at, 'YYYY-MM-DD') AS "requestedOn",
              (SELECT full_name FROM users WHERE id = d.requested_by) AS "requestedBy"
       FROM discount_requests d JOIN students s ON s.student_id = d.student_id
       WHERE ($1 = '' OR d.status = $1) ORDER BY d.id DESC LIMIT 300`,
      [status],
    )

    return res.status(200).json({ success: true, discounts: result.rows })
  } catch (error) {
    return fail(res, error, 'Unable to load discount requests.')
  }
})

const discountSchema = z
  .object({
    studentId: z.string().trim().min(1).max(30),
    kind: z.enum(['Sibling', 'Staff Child', 'Sponsored', 'Merit', 'Other', 'Fee Waiver']),
    discountType: z.enum(['Percent', 'Fixed']),
    discountValue: z.number().positive().max(99999999),
    invoiceId: z.string().regex(/^\d+$/).optional(),
    reason: z.string().trim().min(3).max(255),
    documentNote: z.string().trim().max(255).default(''),
  })
  .refine((v) => v.discountType !== 'Percent' || v.discountValue <= 100, 'A percentage cannot be above 100.')
  .refine((v) => v.kind !== 'Fee Waiver' || v.invoiceId, 'A fee waiver is for one invoice.')

// Anyone in finance can ask; only the administrator approves (a request by the
// administrator is approved at once).
router.post('/discounts', accountantUp, async (req, res) => {
  const parsed = discountSchema.safeParse(req.body)

  if (!parsed.success) {
    return res.status(400).json({ success: false, message: 'Please check the student, discount and reason.' })
  }

  const d = parsed.data
  const isAdmin = res.locals.authUser.role === 'school_admin'
  const client = await pool.connect()

  try {
    await client.query('BEGIN')

    const created = await client.query(
      `INSERT INTO discount_requests (student_id, kind, discount_type, discount_value, invoice_id, reason, document_note, requested_by)
       VALUES ($1, $2, $3, $4, $5::bigint, $6, $7, $8) RETURNING id::text AS id`,
      [d.studentId, d.kind, d.discountType, d.discountValue, d.invoiceId ?? null, d.reason, d.documentNote, res.locals.authUser.id],
    )

    if (isAdmin) {
      const problem = await approveDiscount(client, created.rows[0].id, res.locals.authUser.id)

      if (problem) {
        await client.query('ROLLBACK')
        return res.status(409).json({ success: false, message: problem })
      }
    }

    await client.query('COMMIT')
    audit(res, 'create', 'discount-request', created.rows[0].id, { kind: d.kind, student: d.studentId })

    return res.status(201).json({ success: true, status: isAdmin ? 'Approved' : 'Pending' })
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)

    if ((error as { code?: string }).code === '23503') {
      return res.status(400).json({ success: false, message: 'The student or invoice does not exist.' })
    }

    return fail(res, error, 'Unable to save the request.')
  } finally {
    client.release()
  }
})

router.post('/discounts/:id/decision', adminOnly, async (req, res) => {
  const parsed = z.object({ decision: z.enum(['Approved', 'Rejected']) }).safeParse(req.body)
  const id = String(req.params.id)

  if (!parsed.success || !idOk(id)) return res.status(400).json({ success: false, message: 'Invalid decision.' })

  const client = await pool.connect()

  try {
    await client.query('BEGIN')

    if (parsed.data.decision === 'Approved') {
      const problem = await approveDiscount(client, id, res.locals.authUser.id)

      if (problem) {
        await client.query('ROLLBACK')
        return res.status(409).json({ success: false, message: problem })
      }
    } else {
      const result = await client.query(
        `UPDATE discount_requests SET status = 'Rejected', decided_by = $2, decided_at = CURRENT_TIMESTAMP
         WHERE id = $1::bigint AND status = 'Pending' RETURNING id`,
        [id, res.locals.authUser.id],
      )

      if (result.rows.length === 0) {
        await client.query('ROLLBACK')
        return res.status(404).json({ success: false, message: 'This request is no longer waiting for approval.' })
      }
    }

    await client.query('COMMIT')
    audit(res, 'action', 'discount-request', id, { decision: parsed.data.decision })

    return res.status(200).json({ success: true })
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    return fail(res, error, 'Unable to save the decision.')
  } finally {
    client.release()
  }
})

export default router
