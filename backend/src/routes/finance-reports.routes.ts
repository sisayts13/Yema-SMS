import { Router } from 'express'
import { z } from 'zod'
import { pool } from '../config/database'
import { authenticate } from '../middleware/auth.middleware'
import { requireRole } from '../middleware/authorize.middleware'
import { syncLedger } from '../lib/ledger'

const router = Router()

router.use(authenticate)

const reader = requireRole('school_admin', 'accountant', 'auditor')
const counter = requireRole('school_admin', 'accountant', 'cashier', 'auditor')
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const dayOr = (v: unknown, fallback: string) => (day.safeParse(v).success ? String(v) : fallback)

const PAID = `COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.invoice_id = i.id), 0)`
const LIVE = `e.status IN ('Posted', 'Reversed')`

function fail(res: import('express').Response, error: unknown, message: string) {
  console.error(message, error)
  return res.status(500).json({ success: false, message })
}

router.get('/dashboard', reader, async (_req, res) => {
  try {
    await syncLedger()

    const [fees, gl, monthly, byGrade, recent, balances] = await Promise.all([
      pool.query(
        `SELECT COALESCE(SUM(i.amount + i.discount_amount), 0)::float8 AS billed,
                COALESCE(SUM(i.discount_amount), 0)::float8 AS discounts,
                COALESCE(SUM(i.amount), 0)::float8 AS net,
                COALESCE(SUM(${PAID}), 0)::float8 AS collected
         FROM invoices i`,
      ),
      pool.query(
        `SELECT a.type,
                COALESCE(SUM(l.credit - l.debit), 0)::float8 AS net_credit
         FROM accounts a
         LEFT JOIN (journal_lines l JOIN journal_entries e ON e.id = l.entry_id AND ${LIVE}) ON l.account_id = a.id
         WHERE a.type IN ('Income', 'Expense') GROUP BY a.type`,
      ),
      pool.query(
        `SELECT TO_CHAR(m, 'YYYY-MM') AS month,
                COALESCE(SUM(l.credit - l.debit) FILTER (WHERE a.type = 'Income'), 0)::float8 AS income,
                COALESCE(SUM(l.debit - l.credit) FILTER (WHERE a.type = 'Expense'), 0)::float8 AS expense
         FROM generate_series(DATE_TRUNC('month', CURRENT_DATE) - INTERVAL '11 months',
                              DATE_TRUNC('month', CURRENT_DATE), INTERVAL '1 month') AS m
         LEFT JOIN journal_entries e ON DATE_TRUNC('month', e.entry_date) = m AND ${LIVE}
         LEFT JOIN journal_lines l ON l.entry_id = e.id
         LEFT JOIN accounts a ON a.id = l.account_id AND a.type IN ('Income', 'Expense')
         GROUP BY m ORDER BY m`,
      ),
      pool.query(
        `SELECT i.grade, SUM(i.amount - ${PAID})::float8 AS outstanding, COUNT(DISTINCT i.student_id)::int AS students
         FROM invoices i WHERE i.amount > ${PAID} GROUP BY i.grade ORDER BY outstanding DESC LIMIT 5`,
      ),
      pool.query(
        `SELECT e.entry_no AS "entryNo", TO_CHAR(e.entry_date, 'YYYY-MM-DD') AS date, e.description,
                (SELECT SUM(debit) FROM journal_lines WHERE entry_id = e.id)::float8 AS amount
         FROM journal_entries e WHERE e.kind <> 'Reversal' AND e.status IN ('Posted', 'Reversed')
         ORDER BY e.id DESC LIMIT 10`,
      ),
      pool.query(
        `SELECT a.code, a.name, COALESCE(SUM(l.debit - l.credit), 0)::float8 AS balance
         FROM accounts a
         LEFT JOIN (journal_lines l JOIN journal_entries e ON e.id = l.entry_id AND ${LIVE}) ON l.account_id = a.id
         WHERE a.code IN ('1000', '1010', '1100', '1110') GROUP BY a.id ORDER BY a.code`,
      ),
    ])

    const f = fees.rows[0]
    const income = gl.rows.find((r) => r.type === 'Income')?.net_credit ?? 0
    const expense = -(gl.rows.find((r) => r.type === 'Expense')?.net_credit ?? 0)

    return res.status(200).json({
      success: true,
      billed: f.billed,
      collected: f.collected,
      outstanding: Math.round((f.net - f.collected) * 100) / 100,
      discounts: f.discounts,
      collectionRate: f.net > 0 ? Math.round((f.collected / f.net) * 1000) / 10 : 0,
      totalIncome: Math.round(income * 100) / 100,
      totalExpenditure: Math.round(expense * 100) / 100,
      balances: balances.rows,
      cashAndBank: balances.rows.reduce((s, r) => s + r.balance, 0),
      monthly: monthly.rows,
      outstandingByGrade: byGrade.rows,
      recent: recent.rows,
    })
  } catch (error) {
    return fail(res, error, 'Unable to build the finance dashboard.')
  }
})

router.get('/daily-collection', counter, async (req, res) => {
  const date = dayOr(req.query.date, new Date().toLocaleDateString('en-CA'))
  // A cashier sees only their own collections.
  const own = res.locals.authUser.role === 'cashier' ? String(res.locals.authUser.id) : ''

  try {
    const [payments, income, methods] = await Promise.all([
      pool.query(
        `SELECT p.receipt_no AS "receiptNo", i.student_name AS "studentName", i.invoice_no AS "invoiceNo",
                i.fee_name AS "feeName", p.amount::float8 AS amount, p.method, p.reference,
                COALESCE((SELECT full_name FROM users WHERE id = p.created_by), '') AS cashier
         FROM payments p JOIN invoices i ON i.id = p.invoice_id
         WHERE p.payment_date = $1::date AND ($2 = '' OR p.created_by = $2::bigint) ORDER BY p.id`,
        [date, own],
      ),
      own
        ? { rows: [] as Array<Record<string, unknown>> }
        : pool.query(
            `SELECT receipt_no AS "receiptNo", source, description, amount::float8 AS amount, payment_method AS method
             FROM income_records WHERE income_date = $1::date ORDER BY id`,
            [date],
          ),
      pool.query(
        `SELECT p.method, SUM(p.amount)::float8 AS total, COUNT(*)::int AS count
         FROM payments p WHERE p.payment_date = $1::date AND ($2 = '' OR p.created_by = $2::bigint)
         GROUP BY p.method ORDER BY p.method`,
        [date, own],
      ),
    ])

    return res.status(200).json({
      success: true,
      date,
      payments: payments.rows,
      income: income.rows,
      byMethod: methods.rows,
      feeTotal: payments.rows.reduce((s, r) => s + r.amount, 0),
      incomeTotal: income.rows.reduce((s, r) => s + Number(r.amount), 0),
    })
  } catch (error) {
    return fail(res, error, 'Unable to load the daily collection.')
  }
})

router.get('/monthly-revenue', reader, async (req, res) => {
  const year = /^\d{4}$/.test(String(req.query.year)) ? String(req.query.year) : String(new Date().getFullYear())

  try {
    const result = await pool.query(
      `SELECT TO_CHAR(m, 'YYYY-MM') AS month,
              COALESCE((SELECT SUM(p.amount) FROM payments p WHERE DATE_TRUNC('month', p.payment_date) = m), 0)::float8 AS fees,
              COALESCE((SELECT SUM(r.amount) FROM income_records r WHERE DATE_TRUNC('month', r.income_date) = m), 0)::float8 AS other
       FROM generate_series(($1 || '-01-01')::date, ($1 || '-12-01')::date, INTERVAL '1 month') AS m ORDER BY m`,
      [year],
    )

    return res.status(200).json({ success: true, year, months: result.rows })
  } catch (error) {
    return fail(res, error, 'Unable to load monthly revenue.')
  }
})

router.get('/grade-collection', reader, async (_req, res) => {
  try {
    const result = await pool.query(
      `SELECT i.grade, COUNT(DISTINCT i.student_id)::int AS students,
              SUM(i.amount + i.discount_amount)::float8 AS billed,
              SUM(i.discount_amount)::float8 AS discounts,
              SUM(${PAID})::float8 AS collected,
              SUM(i.amount - ${PAID})::float8 AS outstanding
       FROM invoices i GROUP BY i.grade ORDER BY i.grade`,
    )

    return res.status(200).json({ success: true, grades: result.rows })
  } catch (error) {
    return fail(res, error, 'Unable to load the grade-wise collection.')
  }
})

router.get('/discounts', reader, async (req, res) => {
  const from = dayOr(req.query.from, '1900-01-01')
  const to = dayOr(req.query.to, '2999-12-31')

  try {
    const result = await pool.query(
      `SELECT i.student_id AS "studentId", i.student_name AS "studentName", i.grade, i.invoice_no AS "invoiceNo",
              i.fee_name AS "feeName", i.discount_amount::float8 AS discount, i.discount_reason AS reason,
              TO_CHAR(i.created_at, 'YYYY-MM-DD') AS date
       FROM invoices i
       WHERE i.discount_amount > 0 AND i.created_at::date BETWEEN $1::date AND $2::date
       ORDER BY i.created_at DESC LIMIT 500`,
      [from, to],
    )

    return res.status(200).json({
      success: true,
      rows: result.rows,
      total: result.rows.reduce((s, r) => s + r.discount, 0),
    })
  } catch (error) {
    return fail(res, error, 'Unable to load the discount report.')
  }
})

router.get('/cashier-performance', reader, async (req, res) => {
  const from = dayOr(req.query.from, '1900-01-01')
  const to = dayOr(req.query.to, '2999-12-31')

  try {
    const result = await pool.query(
      `SELECT COALESCE(u.full_name, 'Unknown') AS cashier,
              COUNT(*)::int AS receipts, SUM(p.amount)::float8 AS total,
              SUM(p.amount) FILTER (WHERE p.method = 'Cash')::float8 AS cash
       FROM payments p LEFT JOIN users u ON u.id = p.created_by
       WHERE p.payment_date BETWEEN $1::date AND $2::date
       GROUP BY u.full_name ORDER BY total DESC`,
      [from, to],
    )

    return res.status(200).json({ success: true, rows: result.rows })
  } catch (error) {
    return fail(res, error, 'Unable to load cashier performance.')
  }
})

router.get('/student-statement/:studentId', counter, async (req, res) => {
  const id = String(req.params.studentId)

  try {
    const student = await pool.query(
      `SELECT student_id AS "studentId", full_name AS "name", grade, section FROM students WHERE student_id = $1`,
      [id],
    )

    if (student.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Student not found.' })
    }

    const invoices = await pool.query(
      `SELECT i.invoice_no AS "invoiceNo", i.fee_name AS "feeName", TO_CHAR(i.created_at, 'YYYY-MM-DD') AS date,
              TO_CHAR(i.due_date, 'YYYY-MM-DD') AS "dueDate", (i.amount + i.discount_amount)::float8 AS gross,
              i.discount_amount::float8 AS discount, i.amount::float8 AS net, ${PAID}::float8 AS paid
       FROM invoices i WHERE i.student_id = $1 ORDER BY i.created_at, i.id`,
      [id],
    )

    const payments = await pool.query(
      `SELECT p.receipt_no AS "receiptNo", TO_CHAR(p.payment_date, 'YYYY-MM-DD') AS date, i.invoice_no AS "invoiceNo",
              p.amount::float8 AS amount, p.method, p.reference
       FROM payments p JOIN invoices i ON i.id = p.invoice_id WHERE i.student_id = $1 ORDER BY p.payment_date, p.id`,
      [id],
    )

    const rows = invoices.rows.map((r) => ({ ...r, balance: Math.round((r.net - r.paid) * 100) / 100 }))

    return res.status(200).json({
      success: true,
      student: student.rows[0],
      invoices: rows,
      payments: payments.rows,
      totals: {
        billed: rows.reduce((s, r) => s + r.gross, 0),
        discounts: rows.reduce((s, r) => s + r.discount, 0),
        paid: rows.reduce((s, r) => s + r.paid, 0),
        balance: Math.round(rows.reduce((s, r) => s + r.balance, 0) * 100) / 100,
      },
    })
  } catch (error) {
    return fail(res, error, 'Unable to load the statement.')
  }
})

export default router
