import { Router } from 'express'
import { z } from 'zod'
import { pool } from '../config/database'
import { authenticate } from '../middleware/auth.middleware'
import { requireAccess, requireRole } from '../middleware/authorize.middleware'
import { crudRouter, f, validId } from '../lib/crud'
import { audit } from '../lib/audit'

const router = Router()

router.use(
  authenticate,
  requireAccess(['school_admin', 'accountant', 'auditor'], ['school_admin', 'accountant']),
)

const CATEGORIES = [
  'Salaries', 'Utilities', 'Supplies', 'Maintenance', 'Transport',
  'Rent', 'Marketing', 'Equipment', 'Other',
] as [string, ...string[]]

const METHODS = ['Cash', 'Bank Transfer', 'Mobile Banking', 'POS', 'Other'] as [string, ...string[]]

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)

// School name and currency for printed documents.
router.get('/school', async (_req, res) => {
  try {
    const result = await pool.query(
      `SELECT category, settings FROM app_settings WHERE category IN ('school', 'finance')`,
    )
    const by: Record<string, Record<string, string>> = {}

    for (const row of result.rows) by[row.category] = row.settings

    return res.status(200).json({
      success: true,
      name: by.school?.schoolName || 'Yema School',
      address: by.school?.address || '',
      phone: by.school?.phone || '',
      currency: by.finance?.currency || 'ETB',
    })
  } catch (error) {
    console.error('School info error:', error)

    return res.status(500).json({ success: false, message: 'Unable to load school details.' })
  }
})

// ---------------------------------------------------------------------------
// Income: other income. Fee payments are recorded in Finance. No approval.
// ---------------------------------------------------------------------------
router.use(
  '/income',
  crudRouter({
    table: 'income_records',
    entity: 'income record',
    orderBy: 't.income_date DESC, t.id DESC',
    searchColumns: ['description', 'received_from', 'source', 'receipt_no'],
    writeRoles: ['school_admin', 'accountant'],
    hasCreatedBy: true,
    fields: [
      f.date('incomeDate', 'income_date'),
      f.choice('source', 'source', [
        'Registration', 'Uniform Sales', 'Book Sales', 'Donation',
        'Canteen', 'Facility Rental', 'Event', 'Other',
      ]),
      f.text('description', 'description', 255),
      f.text('receivedFrom', 'received_from', 150, true),
      f.num('amount', 'amount', { min: 0.01 }),
      f.choice('paymentMethod', 'payment_method', METHODS, 'Cash'),
    ],
    extraSelect: [`t.receipt_no AS "receiptNo"`],
  }),
)

// ---------------------------------------------------------------------------
// Expenses and payment vouchers. An accountant's entry waits for approval.
// ---------------------------------------------------------------------------
router.use(
  '/expenses',
  crudRouter({
    table: 'expenses',
    entity: 'expense',
    orderBy: 't.expense_date DESC, t.id DESC',
    searchColumns: ['description', 'vendor', 'category', 'voucher_no'],
    writeRoles: ['school_admin', 'accountant'],
    hasCreatedBy: true,
    fields: [
      f.date('expenseDate', 'expense_date'),
      f.choice('category', 'category', CATEGORIES),
      f.text('description', 'description', 255),
      f.text('vendor', 'vendor', 150, true),
      f.num('amount', 'amount', { min: 0.01 }),
      f.choice('paymentMethod', 'payment_method', METHODS, 'Cash'),
    ],
    extraSelect: [`t.voucher_no AS "voucherNo"`, `t.status AS "status"`],
    extraInsert: (res) => ({
      status: res.locals.authUser.role === 'school_admin' ? 'Approved' : 'Pending',
    }),
    rowGuard: (res, row) =>
      res.locals.authUser.role !== 'school_admin' && row.status !== 'Pending'
        ? 'Only a school administrator can change an approved or rejected expense.'
        : null,
  }),
)

// ---------------------------------------------------------------------------
// Budgets
// ---------------------------------------------------------------------------
router.use(
  '/budgets',
  crudRouter({
    table: 'budgets',
    entity: 'budget',
    orderBy: 't.academic_year DESC, t.category',
    searchColumns: ['academic_year', 'category'],
    writeRoles: ['school_admin'],
    fields: [
      f.text('academicYear', 'academic_year', 20),
      f.choice('category', 'category', CATEGORIES),
      f.num('amount', 'amount', { min: 0 }),
    ],
  }),
)

// ---------------------------------------------------------------------------
// Cash book: cash box, petty cash and bank accounts
// ---------------------------------------------------------------------------
router.use(
  '/cash-accounts',
  crudRouter({
    table: 'cash_accounts',
    entity: 'account',
    orderBy: 't.account_type, t.name',
    searchColumns: ['name', 'bank_name'],
    writeRoles: ['school_admin', 'accountant'],
    fields: [
      f.text('name', 'name', 100),
      f.choice('accountType', 'account_type', ['Cash', 'Petty Cash', 'Bank']),
      f.text('bankName', 'bank_name', 100, true),
      f.text('accountNumber', 'account_number', 50, true),
      { ...f.num('openingBalance', 'opening_balance', { min: -999999999 }) },
    ],
    extraSelect: [
      `(t.opening_balance + COALESCE((SELECT SUM(CASE WHEN c.txn_type = 'Deposit'
                                                      THEN c.amount ELSE -c.amount END)
                                      FROM cash_transactions c
                                      WHERE c.account_id = t.id), 0))::float8 AS "balance"`,
    ],
  }),
)

router.use(
  '/cash-transactions',
  crudRouter({
    table: 'cash_transactions',
    entity: 'transaction',
    orderBy: 't.txn_date DESC, t.id DESC',
    searchColumns: ['description', 'reference'],
    writeRoles: ['school_admin', 'accountant'],
    hasCreatedBy: true,
    fields: [
      f.ref('accountId', 'account_id', false),
      f.date('txnDate', 'txn_date'),
      f.choice('txnType', 'txn_type', ['Deposit', 'Withdrawal']),
      f.num('amount', 'amount', { min: 0.01 }),
      f.text('description', 'description', 255),
      f.text('reference', 'reference', 100, true),
    ],
    extraSelect: [
      `(SELECT name FROM cash_accounts WHERE id = t.account_id) AS "accountName"`,
    ],
  }),
)

// ---------------------------------------------------------------------------
// Ledger: every money movement in date order with a running balance.
// ---------------------------------------------------------------------------
const ledgerQuery = z.object({ from: day, to: day })

router.get('/ledger', async (req, res) => {
  const query = ledgerQuery.safeParse(req.query)

  if (!query.success) {
    return res.status(400).json({ success: false, message: 'from and to dates are required.' })
  }

  try {
    const result = await pool.query(
      `SELECT * FROM (
         SELECT p.payment_date AS date, 'Fee payment' AS type, p.receipt_no AS ref,
                i.fee_name || ' - ' || i.student_name AS description,
                p.amount::float8 AS money_in, 0::float8 AS money_out, p.id AS sort_id
         FROM payments p JOIN invoices i ON i.id = p.invoice_id
         UNION ALL
         SELECT income_date, 'Other income', receipt_no,
                source || ' - ' || description, amount::float8, 0::float8, id
         FROM income_records
         UNION ALL
         SELECT expense_date, 'Expense', voucher_no,
                category || ' - ' || description, 0::float8, amount::float8, id
         FROM expenses WHERE status = 'Approved'
       ) entries
       WHERE date BETWEEN $1::date AND $2::date
       ORDER BY date, type, sort_id
       LIMIT 5000`,
      [query.data.from, query.data.to],
    )

    let balance = 0

    const entries = result.rows.map((row) => {
      balance += row.money_in - row.money_out

      return {
        date: TO_DAY(row.date),
        type: row.type as string,
        ref: row.ref as string,
        description: row.description as string,
        moneyIn: row.money_in as number,
        moneyOut: row.money_out as number,
        balance: Math.round(balance * 100) / 100,
      }
    })

    return res.status(200).json({ success: true, entries })
  } catch (error) {
    console.error('Ledger error:', error)

    return res.status(500).json({ success: false, message: 'Unable to load the ledger.' })
  }
})

function TO_DAY(value: unknown) {
  if (value instanceof Date) {
    const m = String(value.getMonth() + 1).padStart(2, '0')
    const d = String(value.getDate()).padStart(2, '0')

    return `${value.getFullYear()}-${m}-${d}`
  }

  return String(value)
}

// ---------------------------------------------------------------------------
// Statements: income statement, fee collection and aging
// ---------------------------------------------------------------------------
const summaryQuery = z.object({
  from: day,
  to: day,
  academicYear: z.string().trim().max(20).optional(),
})

// GET /api/accounting/summary
router.get('/summary', async (req, res) => {
  const query = summaryQuery.safeParse(req.query)

  if (!query.success) {
    return res.status(400).json({
      success: false,
      message: 'from and to dates (YYYY-MM-DD) are required.',
    })
  }

  const { from, to, academicYear } = query.data

  try {
    const [fees, other, otherBySource, byCategory, months, budgets] =
      await Promise.all([
        pool.query(
          `SELECT COALESCE(SUM(amount), 0)::float8 AS total FROM payments
           WHERE payment_date BETWEEN $1::date AND $2::date`,
          [from, to],
        ),
        pool.query(
          `SELECT COALESCE(SUM(amount), 0)::float8 AS total FROM income_records
           WHERE income_date BETWEEN $1::date AND $2::date`,
          [from, to],
        ),
        pool.query(
          `SELECT source, SUM(amount)::float8 AS total FROM income_records
           WHERE income_date BETWEEN $1::date AND $2::date
           GROUP BY source ORDER BY total DESC`,
          [from, to],
        ),
        pool.query(
          `SELECT category, SUM(amount)::float8 AS total FROM expenses
           WHERE status = 'Approved' AND expense_date BETWEEN $1::date AND $2::date
           GROUP BY category ORDER BY total DESC`,
          [from, to],
        ),
        pool.query(
          `SELECT m AS month,
             (COALESCE((SELECT SUM(amount) FROM payments
                        WHERE TO_CHAR(payment_date, 'YYYY-MM') = m
                          AND payment_date BETWEEN $1::date AND $2::date), 0)
              + COALESCE((SELECT SUM(amount) FROM income_records
                          WHERE TO_CHAR(income_date, 'YYYY-MM') = m
                            AND income_date BETWEEN $1::date AND $2::date), 0))::float8 AS income,
             COALESCE((SELECT SUM(amount) FROM expenses
                       WHERE status = 'Approved'
                         AND TO_CHAR(expense_date, 'YYYY-MM') = m
                         AND expense_date BETWEEN $1::date AND $2::date), 0)::float8 AS expenses
           FROM (SELECT DISTINCT TO_CHAR(d, 'YYYY-MM') AS m
                 FROM generate_series($1::date, $2::date, interval '1 day') d) months
           ORDER BY m`,
          [from, to],
        ),
        academicYear
          ? pool.query(
              `SELECT b.category, b.amount::float8 AS budget,
                      COALESCE((SELECT SUM(e.amount) FROM expenses e
                                WHERE e.category = b.category AND e.status = 'Approved'
                                  AND e.expense_date BETWEEN $2::date AND $3::date), 0)::float8 AS actual
               FROM budgets b WHERE b.academic_year = $1 ORDER BY b.category`,
              [academicYear, from, to],
            )
          : Promise.resolve({ rows: [] }),
      ])

    const feeIncome = fees.rows[0].total as number
    const otherIncome = other.rows[0].total as number
    const expenseTotal = byCategory.rows.reduce(
      (sum: number, row: { total: number }) => sum + row.total,
      0,
    )
    const r = (value: number) => Math.round(value * 100) / 100

    return res.status(200).json({
      success: true,
      from,
      to,
      feeIncome,
      otherIncome,
      otherIncomeBySource: otherBySource.rows,
      income: r(feeIncome + otherIncome),
      expenses: r(expenseTotal),
      net: r(feeIncome + otherIncome - expenseTotal),
      expensesByCategory: byCategory.rows,
      months: months.rows,
      budgets: budgets.rows,
    })
  } catch (error) {
    console.error('Accounting summary error:', error)

    return res.status(500).json({ success: false, message: 'Unable to build the summary.' })
  }
})

// GET /api/accounting/fee-collection: invoiced, collected and owing by grade.
router.get('/fee-collection', async (_req, res) => {
  try {
    const result = await pool.query(
      `SELECT i.grade,
              COUNT(*)::int AS invoices,
              SUM(i.amount)::float8 AS invoiced,
              COALESCE(SUM(pt.paid), 0)::float8 AS collected,
              SUM(GREATEST(i.amount - COALESCE(pt.paid, 0), 0))::float8 AS outstanding
       FROM invoices i
       LEFT JOIN LATERAL (
         SELECT SUM(p.amount) AS paid FROM payments p WHERE p.invoice_id = i.id
       ) pt ON TRUE
       GROUP BY i.grade ORDER BY i.grade`,
    )

    return res.status(200).json({ success: true, items: result.rows })
  } catch (error) {
    console.error('Fee collection error:', error)

    return res.status(500).json({ success: false, message: 'Unable to build the report.' })
  }
})

// GET /api/accounting/aging?today=: unpaid fees and supplier bills by age.
router.get('/aging', async (req, res) => {
  const today = day.optional().safeParse(req.query.today)

  if (!today.success) {
    return res.status(400).json({ success: false, message: 'Invalid date.' })
  }

  const bucket = (column: string) => `
    CASE WHEN ${column} >= COALESCE($1::date, CURRENT_DATE) THEN 'Not yet due'
         WHEN COALESCE($1::date, CURRENT_DATE) - ${column} <= 30 THEN '1-30 days'
         WHEN COALESCE($1::date, CURRENT_DATE) - ${column} <= 60 THEN '31-60 days'
         WHEN COALESCE($1::date, CURRENT_DATE) - ${column} <= 90 THEN '61-90 days'
         ELSE 'Over 90 days' END`

  try {
    const [fees, bills] = await Promise.all([
      pool.query(
        `SELECT ${bucket('i.due_date')} AS bucket,
                COUNT(*)::int AS count,
                SUM(i.amount - pt.paid)::float8 AS amount
         FROM invoices i
         JOIN LATERAL (SELECT COALESCE(SUM(p.amount), 0) AS paid
                       FROM payments p WHERE p.invoice_id = i.id) pt ON TRUE
         WHERE i.amount > pt.paid GROUP BY 1`,
        [today.data ?? null],
      ),
      pool.query(
        `SELECT ${bucket('b.due_date')} AS bucket,
                COUNT(*)::int AS count,
                SUM(b.amount - bp.paid)::float8 AS amount
         FROM supplier_bills b
         JOIN LATERAL (SELECT COALESCE(SUM(x.amount), 0) AS paid
                       FROM bill_payments x WHERE x.bill_id = b.id) bp ON TRUE
         WHERE b.amount > bp.paid GROUP BY 1`,
        [today.data ?? null],
      ),
    ])

    const order = ['Not yet due', '1-30 days', '31-60 days', '61-90 days', 'Over 90 days']
    const shape = (rows: Array<{ bucket: string; count: number; amount: number }>) =>
      order.map((name) => {
        const row = rows.find((item) => item.bucket === name)

        return { bucket: name, count: row?.count ?? 0, amount: row?.amount ?? 0 }
      })

    return res.status(200).json({
      success: true,
      receivables: shape(fees.rows),
      payables: shape(bills.rows),
    })
  } catch (error) {
    console.error('Aging error:', error)

    return res.status(500).json({ success: false, message: 'Unable to build the aging report.' })
  }
})

// ---------------------------------------------------------------------------
// Approvals: expenses, purchase orders and leave wait for the administrator.
// Income and fee collection never need approval.
// ---------------------------------------------------------------------------
router.get('/approvals', requireRole('school_admin'), async (_req, res) => {
  try {
    const [expenses, orders, leave, journals, reversals, discounts] = await Promise.all([
      pool.query(
        `SELECT e.id::text AS id, e.voucher_no AS ref, e.category || ' - ' || e.description AS description,
                e.amount::float8 AS amount, TO_CHAR(e.expense_date, 'YYYY-MM-DD') AS date,
                (SELECT full_name FROM users WHERE id = e.created_by) AS "requestedBy"
         FROM expenses e WHERE e.status = 'Pending' ORDER BY e.expense_date, e.id`,
      ),
      pool.query(
        `SELECT p.id::text AS id, p.po_no AS ref,
                (SELECT name FROM suppliers WHERE id = p.supplier_id) || ' - purchase order' AS description,
                p.total::float8 AS amount, TO_CHAR(p.order_date, 'YYYY-MM-DD') AS date,
                (SELECT full_name FROM users WHERE id = p.created_by) AS "requestedBy"
         FROM purchase_orders p WHERE p.status = 'Pending' ORDER BY p.order_date, p.id`,
      ),
      pool.query(
        `SELECT l.id::text AS id, s.staff_code AS ref,
                s.full_name || ' - ' || l.leave_type || ' leave' AS description,
                (l.end_date - l.start_date + 1)::float8 AS amount,
                TO_CHAR(l.start_date, 'YYYY-MM-DD') AS date, '' AS "requestedBy"
         FROM leave_requests l JOIN staff s ON s.id = l.staff_id
         WHERE l.status = 'Pending' ORDER BY l.start_date, l.id`,
      ),
      pool.query(
        `SELECT j.id::text AS id, j.entry_no AS ref, j.description,
                (SELECT COALESCE(SUM(debit), 0) FROM journal_lines WHERE entry_id = j.id)::float8 AS amount,
                TO_CHAR(j.entry_date, 'YYYY-MM-DD') AS date,
                (SELECT full_name FROM users WHERE id = j.created_by) AS "requestedBy"
         FROM journal_entries j WHERE j.status = 'Pending' ORDER BY j.entry_date, j.id`,
      ),
      pool.query(
        `SELECT r.id::text AS id, r.receipt_no AS ref,
                CASE WHEN r.kind = 'Refund' THEN 'Refund' ELSE 'Reversal' END || ' - ' || r.student_name || ' - ' || r.reason AS description,
                r.amount::float8 AS amount, TO_CHAR(r.payment_date, 'YYYY-MM-DD') AS date,
                (SELECT full_name FROM users WHERE id = r.requested_by) AS "requestedBy"
         FROM payment_reversals r WHERE r.status = 'Pending' ORDER BY r.id`,
      ),
      pool.query(
        `SELECT d.id::text AS id, s.student_id AS ref,
                d.kind || ' discount for ' || s.full_name || ' - ' || d.reason AS description,
                CASE WHEN d.discount_type = 'Percent' THEN d.discount_value ELSE d.discount_value END::float8 AS amount,
                TO_CHAR(d.created_at, 'YYYY-MM-DD') AS date,
                (SELECT full_name FROM users WHERE id = d.requested_by) AS "requestedBy"
         FROM discount_requests d JOIN students s ON s.student_id = d.student_id
         WHERE d.status = 'Pending' ORDER BY d.id`,
      ),
    ])

    return res.status(200).json({
      success: true,
      expenses: expenses.rows,
      purchaseOrders: orders.rows,
      leave: leave.rows,
      journals: journals.rows,
      reversals: reversals.rows,
      discounts: discounts.rows,
    })
  } catch (error) {
    console.error('Approvals error:', error)

    return res.status(500).json({ success: false, message: 'Unable to load approvals.' })
  }
})

const decisionSchema = z.object({
  kind: z.enum(['expense', 'purchase-order', 'leave']),
  decision: z.enum(['Approved', 'Rejected']),
})

router.post('/approvals/:id', requireRole('school_admin'), async (req, res) => {
  const parsed = decisionSchema.safeParse(req.body)
  const id = String(req.params.id)

  if (!parsed.success || !validId(id)) {
    return res.status(400).json({ success: false, message: 'Invalid decision.' })
  }

  const { kind, decision } = parsed.data
  const target = {
    expense: 'expenses',
    'purchase-order': 'purchase_orders',
    leave: 'leave_requests',
  }[kind]

  try {
    const result = await pool.query(
      `UPDATE ${target}
       SET status = $2, decided_by = $3, updated_at = CURRENT_TIMESTAMP
       WHERE id = $1::bigint AND status = 'Pending'
       RETURNING id`,
      [id, decision, res.locals.authUser.id],
    )

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'This request is no longer waiting for approval.',
      })
    }

    audit(res, 'action', kind, id, { decision })

    return res.status(200).json({ success: true })
  } catch (error) {
    console.error('Decision error:', error)

    return res.status(500).json({ success: false, message: 'Unable to save the decision.' })
  }
})

export default router
