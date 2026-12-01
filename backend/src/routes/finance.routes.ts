
import { Router } from 'express'
import { z } from 'zod'
import { pool } from '../config/database'
import { authenticate } from '../middleware/auth.middleware'
import { requireAccess, requireRole } from '../middleware/authorize.middleware'
import { assertPeriodOpen, PeriodClosedError } from '../lib/ledger'

const router = Router()

// All Finance endpoints require authentication.
router.use(
  authenticate,
  requireAccess(
    ['school_admin', 'accountant', 'cashier', 'auditor'],
    ['school_admin', 'accountant', 'cashier'],
  ),
)

// The cashier collects payments only; invoices and fee setup are for the
// accountant and administrator.
const accountantOnly = requireRole('school_admin', 'accountant')
// GET /api/finance/students
// Retrieve registered students for invoice creation.
router.get('/students', async (_req, res) => {
  try {
    const result = await pool.query(
      `SELECT
         student_id AS id,
         full_name AS name,
         grade
       FROM students
       ORDER BY grade, full_name`,
    )

    return res.status(200).json({
      success: true,
      count: result.rows.length,
      students: result.rows,
    })
  } catch (error) {
    console.error('Get finance students error:', error)

    return res.status(500).json({
      success: false,
      message: 'Unable to retrieve students.',
    })
  }
})

const moneySchema = z.number()
  .finite()
  .positive()
  .max(9999999999.99)

const dateSchema = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(value => {
    const date = new Date(`${value}T00:00:00.000Z`)
    return !Number.isNaN(date.getTime()) &&
      date.toISOString().slice(0, 10) === value
  }, 'Please provide a valid date.')

const feeSchema = z.object({
  name: z.enum([
    'Tuition',
    'Transport',
    'Books',
    'Uniform',
    'Meals',
    'Penalty',
    'Registration',
    'Examination',
    'Other',
  ]),
  frequency: z.enum(['Monthly', 'Quarterly', 'Yearly']),
  grade: z.string().trim().min(1).max(30),
  amount: moneySchema,
  academicYear: z.string().trim().max(20).optional().default(''),
  feeType: z.enum(['Fixed', 'Variable']).optional().default('Fixed'),
})

const invoiceSchema = z.object({
  studentId: z.string().trim().min(1).max(30),
  feeStructureId: z.string().regex(/^\d+$/),
  // Optional: defaults to the fee structure amount.
  amount: moneySchema.optional(),
  dueDate: dateSchema,
})

const paymentSchema = z.object({
  invoiceNo: z.string().trim().min(1).max(30),
  amount: moneySchema,
  method: z.enum([
    'Cash',
    'Bank Transfer',
    'Mobile Banking',
    'POS',
    'Other',
  ]),
  date: dateSchema,
  reference: z.string().trim().max(100).default(''),
})

function isValidId(id: string) {
  return /^\d+$/.test(id) &&
    BigInt(id) > 0n &&
    BigInt(id) <= 9223372036854775807n
}

// Finance fee output.
const feeColumns = `
  id::text AS id,
  name,
  frequency,
  grade,
  amount::float8 AS amount,
  academic_year AS "academicYear",
  fee_type AS "feeType",
  active
`

// Invoice output with payment totals calculated from actual payments.
const invoiceColumns = `
  i.id::text AS id,
  i.invoice_no AS "invoiceNo",
  i.student_id AS "studentId",
  i.student_name AS "studentName",
  i.grade,
  i.fee_name AS "feeName",
  i.amount::float8 AS amount,
  i.discount_amount::float8 AS "discountAmount",
  i.discount_reason AS "discountReason",
  COALESCE(payment_totals.paid, 0)::float8 AS paid,
  TO_CHAR(i.due_date, 'YYYY-MM-DD') AS "dueDate"
`

// GET /api/finance/fees
// Retrieve all fee structures.
router.get('/fees', async (_req, res) => {
  try {
    const result = await pool.query(
      `SELECT ${feeColumns}
       FROM fee_structures
       ORDER BY created_at DESC`,
    )

    return res.status(200).json({
      success: true,
      count: result.rows.length,
      fees: result.rows,
    })
  } catch (error) {
    console.error('Get fee structures error:', error)

    return res.status(500).json({
      success: false,
      message: 'Unable to retrieve fee structures.',
    })
  }
})

// POST /api/finance/fees
// Create a fee structure.
router.post('/fees', accountantOnly, async (req, res) => {
  try {
    const validation = feeSchema.safeParse(req.body)

    if (!validation.success) {
      return res.status(400).json({
        success: false,
        message: 'Please provide valid fee information.',
        errors: validation.error.flatten().fieldErrors,
      })
    }

    const fee = validation.data

    const result = await pool.query(
      `INSERT INTO fee_structures (
         name,
         frequency,
         grade,
         amount,
         academic_year,
         fee_type,
         created_by
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING ${feeColumns}`,
      [
        fee.name,
        fee.frequency,
        fee.grade,
        fee.amount,
        fee.academicYear,
        fee.feeType,
        res.locals.authUser.id,
      ],
    )

    return res.status(201).json({
      success: true,
      message: 'Fee structure created successfully.',
      fee: result.rows[0],
    })
  } catch (error) {
    console.error('Create fee structure error:', error)

    return res.status(500).json({
      success: false,
      message: 'Unable to create fee structure.',
    })
  }
})

// DELETE /api/finance/fees/:id
// Delete a fee structure only when it is not used by an invoice.
router.delete('/fees/:id', accountantOnly, async (req, res) => {
  try {
    const id = String(req.params.id)

    if (!isValidId(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid fee structure ID.',
      })
    }

    const result = await pool.query(
      `DELETE FROM fee_structures
       WHERE id = $1::bigint
       RETURNING id`,
      [id],
    )

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Fee structure not found.',
      })
    }

    return res.status(200).json({
      success: true,
      message: 'Fee structure deleted successfully.',
    })
  } catch (error) {
    const dbError = error as { code?: string }

    if (dbError.code === '23503') {
      return res.status(409).json({
        success: false,
        message: 'This fee structure is already used by an invoice and cannot be deleted.',
      })
    }

    console.error('Delete fee structure error:', error)

    return res.status(500).json({
      success: false,
      message: 'Unable to delete fee structure.',
    })
  }
})

// GET /api/finance/invoices
// Retrieve invoices and calculate paid amounts from payment records.
router.get('/invoices', async (_req, res) => {
  try {
    const result = await pool.query(
      `SELECT ${invoiceColumns}
       FROM invoices i
       LEFT JOIN LATERAL (
         SELECT COALESCE(SUM(p.amount), 0) AS paid
         FROM payments p
         WHERE p.invoice_id = i.id
       ) payment_totals ON TRUE
       ORDER BY i.created_at DESC`,
    )

    return res.status(200).json({
      success: true,
      count: result.rows.length,
      invoices: result.rows,
    })
  } catch (error) {
    console.error('Get invoices error:', error)

    return res.status(500).json({
      success: false,
      message: 'Unable to retrieve invoices.',
    })
  }
})

// POST /api/finance/invoices
// Create an invoice for a registered student.
router.post('/invoices', accountantOnly, async (req, res) => {
  try {
    const validation = invoiceSchema.safeParse(req.body)

    if (!validation.success) {
      return res.status(400).json({
        success: false,
        message: 'Please provide valid invoice information.',
        errors: validation.error.flatten().fieldErrors,
      })
    }

    const invoice = validation.data

    if (!isValidId(invoice.feeStructureId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid fee structure ID.',
      })
    }

    // Obtain student information and fee details from PostgreSQL.
    const context = await pool.query(
      `SELECT
         s.student_id,
         s.full_name,
         s.grade,
         f.id AS fee_structure_id,
         f.name AS fee_name,
         f.grade AS fee_grade,
         f.amount AS fee_amount
       FROM students s
       CROSS JOIN fee_structures f
       WHERE LOWER(s.student_id) = LOWER($1)
         AND f.id = $2::bigint`,
      [invoice.studentId, invoice.feeStructureId],
    )

    if (context.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Student or fee structure not found.',
      })
    }

    const selected = context.rows[0]

    if (
      selected.fee_grade !== 'All Grades' &&
      selected.fee_grade !== selected.grade
    ) {
      return res.status(400).json({
        success: false,
        message: 'This fee structure does not apply to the selected student grade.',
      })
    }

    // The fee structure defines the amount. Only a school administrator may
    // issue an invoice for a different amount (for example a discount).
    const feeAmount = Number(selected.fee_amount)
    const invoiceAmount = invoice.amount ?? feeAmount

    if (
      Math.abs(invoiceAmount - feeAmount) > 0.000001 &&
      res.locals.authUser.role !== 'school_admin'
    ) {
      return res.status(403).json({
        success: false,
        message: `Invoices must use the fee structure amount of ETB ${feeAmount.toFixed(2)}. Only a school administrator can change the amount.`,
      })
    }

    // An active scholarship for this student lowers the invoice
    // automatically (when no explicit amount was given).
    let discountAmount = 0
    let discountReason = ''

    if (invoice.amount === undefined) {
      const scholarship = await pool.query(
        `SELECT kind, discount_type, discount_value
         FROM scholarships
         WHERE student_id = $1 AND active
         ORDER BY created_at`,
        [selected.student_id],
      )

      for (const row of scholarship.rows) {
        const value = Number(row.discount_value)
        const amount =
          row.discount_type === 'Percent' ? (feeAmount * value) / 100 : value

        discountAmount += amount
        discountReason = discountReason
          ? `${discountReason}, ${row.kind}`
          : row.kind
      }

      discountAmount = Math.min(Math.round(discountAmount * 100) / 100, feeAmount)
    }

    const netAmount = Math.round((invoiceAmount - discountAmount) * 100) / 100

    if (netAmount <= 0) {
      return res.status(400).json({
        success: false,
        message:
          'The scholarship covers the full fee, so no invoice is needed for this student.',
      })
    }

    const result = await pool.query(
      `INSERT INTO invoices (
         student_id,
         student_name,
         grade,
         fee_structure_id,
         fee_name,
         amount,
         due_date,
         created_by,
         discount_amount,
         discount_reason
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING
         id::text AS id,
         invoice_no AS "invoiceNo",
         student_id AS "studentId",
         student_name AS "studentName",
         grade,
         fee_name AS "feeName",
         amount::float8 AS amount,
         discount_amount::float8 AS "discountAmount",
         discount_reason AS "discountReason",
         0::float8 AS paid,
         TO_CHAR(due_date, 'YYYY-MM-DD') AS "dueDate"`,
      [
        selected.student_id,
        selected.full_name,
        selected.grade,
        selected.fee_structure_id,
        selected.fee_name,
        netAmount,
        invoice.dueDate,
        res.locals.authUser.id,
        discountAmount,
        discountReason,
      ],
    )

    return res.status(201).json({
      success: true,
      message: 'Invoice created successfully.',
      invoice: result.rows[0],
    })
  } catch (error) {
    console.error('Create invoice error:', error)

    return res.status(500).json({
      success: false,
      message: 'Unable to create invoice.',
    })
  }
})

// GET /api/finance/payments
// Retrieve payment history.
router.get('/payments', async (_req, res) => {
  try {
    const result = await pool.query(
      `SELECT
         p.id::text AS id,
         p.receipt_no AS "receiptNo",
         i.invoice_no AS "invoiceNo",
         i.student_name AS "studentName",
         p.amount::float8 AS amount,
         p.method,
         TO_CHAR(p.payment_date, 'YYYY-MM-DD') AS date,
         p.reference
       FROM payments p
       JOIN invoices i ON i.id = p.invoice_id
       ORDER BY p.payment_date DESC, p.created_at DESC`,
    )

    return res.status(200).json({
      success: true,
      count: result.rows.length,
      payments: result.rows,
    })
  } catch (error) {
    console.error('Get payments error:', error)

    return res.status(500).json({
      success: false,
      message: 'Unable to retrieve payments.',
    })
  }
})

// POST /api/finance/payments
// Process payment with an invoice lock and database transaction.
router.post('/payments', async (req, res) => {
  const validation = paymentSchema.safeParse(req.body)

  if (!validation.success) {
    return res.status(400).json({
      success: false,
      message: 'Please provide valid payment information.',
      errors: validation.error.flatten().fieldErrors,
    })
  }

  const payment = validation.data
  const client = await pool.connect()
  let transactionStarted = false

  try {
    await assertPeriodOpen(payment.date, client)

    await client.query('BEGIN')
    transactionStarted = true

    // Lock the invoice so simultaneous payments cannot overpay it.
    const invoiceResult = await client.query(
      `SELECT
         id,
         invoice_no,
         student_name,
         amount
       FROM invoices
       WHERE invoice_no = $1
       FOR UPDATE`,
      [payment.invoiceNo],
    )

    if (invoiceResult.rows.length === 0) {
      await client.query('ROLLBACK')
      transactionStarted = false

      return res.status(404).json({
        success: false,
        message: 'Invoice not found.',
      })
    }

    const invoice = invoiceResult.rows[0]

    const paidResult = await client.query(
      `SELECT COALESCE(SUM(amount), 0) AS total_paid
       FROM payments
       WHERE invoice_id = $1`,
      [invoice.id],
    )

    const alreadyPaid = Number(paidResult.rows[0].total_paid)
    const invoiceAmount = Number(invoice.amount)
    const balance = invoiceAmount - alreadyPaid

    // Use a small tolerance for decimal comparison.
    if (payment.amount - balance > 0.000001) {
      await client.query('ROLLBACK')
      transactionStarted = false

      return res.status(400).json({
        success: false,
        message: `Payment exceeds the outstanding balance of ETB ${Math.max(0, balance).toFixed(2)}.`,
      })
    }

    const inserted = await client.query(
      `INSERT INTO payments (
         invoice_id,
         amount,
         method,
         payment_date,
         reference,
         created_by
       )
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING
         id::text AS id,
         receipt_no AS "receiptNo",
         amount::float8 AS amount,
         method,
         TO_CHAR(payment_date, 'YYYY-MM-DD') AS date,
         reference`,
      [
        invoice.id,
        payment.amount,
        payment.method,
        payment.date,
        payment.reference,
        res.locals.authUser.id,
      ],
    )

    await client.query('COMMIT')
    transactionStarted = false

    return res.status(201).json({
      success: true,
      message: 'Payment recorded successfully.',
      payment: {
        ...inserted.rows[0],
        invoiceNo: invoice.invoice_no,
        studentName: invoice.student_name,
      },
    })
  } catch (error) {
    if (transactionStarted) {
      await client.query('ROLLBACK').catch((rollbackError: unknown) => { console.error('Payment rollback error:', rollbackError)
      })
    }

    if (error instanceof PeriodClosedError) {
      return res.status(409).json({ success: false, message: error.message })
    }

    if ((error as { code?: string }).code === '23505') {
      return res.status(409).json({
        success: false,
        message: 'A payment with this reference already exists.',
      })
    }

    console.error('Record payment error:', error)

    return res.status(500).json({
      success: false,
      message: 'Unable to record payment.',
    })
  } finally {
    client.release()
  }
})

export default router
