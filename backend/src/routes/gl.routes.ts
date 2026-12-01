import { Router } from 'express'
import { z } from 'zod'
import { pool } from '../config/database'
import { authenticate } from '../middleware/auth.middleware'
import { requireAccess, requireRole } from '../middleware/authorize.middleware'
import { audit } from '../lib/audit'
import { assertPeriodOpen, PeriodClosedError, syncLedger } from '../lib/ledger'

const router = Router()

router.use(
  authenticate,
  requireAccess(['school_admin', 'accountant', 'auditor'], ['school_admin', 'accountant']),
)

const adminOnly = requireRole('school_admin')
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const idOk = (v: string) => /^\d{1,18}$/.test(v)

// Reports always read up-to-date books.
router.use(async (req, _res, next) => {
  if (req.method === 'GET') {
    try {
      await syncLedger()
    } catch (error) {
      console.error('Ledger sync error:', error)
    }
  }
  next()
})

// ------------------------------------------------------------------ accounts
router.get('/accounts', async (_req, res) => {
  try {
    const result = await pool.query(
      `SELECT a.id::text AS id, a.code, a.name, a.type, a.description,
              a.is_bank AS "isBank", a.is_system AS "isSystem", a.active,
              COALESCE(SUM(l.debit) - SUM(l.credit), 0)::float8 AS net
       FROM accounts a
       LEFT JOIN journal_lines l ON l.account_id = a.id
         AND EXISTS (SELECT 1 FROM journal_entries e
                     WHERE e.id = l.entry_id AND e.status IN ('Posted', 'Reversed'))
       GROUP BY a.id ORDER BY a.code`,
    )

    return res.status(200).json({ success: true, accounts: result.rows })
  } catch (error) {
    console.error('Accounts error:', error)
    return res.status(500).json({ success: false, message: 'Unable to load accounts.' })
  }
})

const accountSchema = z.object({
  code: z.string().trim().regex(/^\d{4,10}$/, 'Use 4 to 10 digits.'),
  name: z.string().trim().min(2).max(120),
  type: z.enum(['Asset', 'Liability', 'Equity', 'Income', 'Expense']),
  description: z.string().trim().max(255).default(''),
  isBank: z.boolean().default(false),
})

router.post('/accounts', async (req, res) => {
  const parsed = accountSchema.safeParse(req.body)

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: 'Please provide a code (4-10 digits), a name and a type.',
      errors: parsed.error.flatten().fieldErrors,
    })
  }

  try {
    const d = parsed.data
    const result = await pool.query(
      `INSERT INTO accounts (code, name, type, description, is_bank)
       VALUES ($1, $2, $3, $4, $5) RETURNING id::text AS id`,
      [d.code, d.name, d.type, d.description, d.isBank && d.type === 'Asset'],
    )

    audit(res, 'create', 'account', result.rows[0].id, { code: d.code, name: d.name })

    return res.status(201).json({ success: true })
  } catch (error) {
    if ((error as { code?: string }).code === '23505') {
      return res.status(409).json({ success: false, message: 'This account code already exists.' })
    }

    console.error('Create account error:', error)
    return res.status(500).json({ success: false, message: 'Unable to create the account.' })
  }
})

const accountUpdateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(255).default(''),
  active: z.boolean(),
})

router.put('/accounts/:id', async (req, res) => {
  const parsed = accountUpdateSchema.safeParse(req.body)
  const id = String(req.params.id)

  if (!parsed.success || !idOk(id)) {
    return res.status(400).json({ success: false, message: 'Invalid account.' })
  }

  try {
    const d = parsed.data
    const result = await pool.query(
      `UPDATE accounts SET name = $2, description = $3, active = $4
       WHERE id = $1::bigint AND (NOT is_system OR $4) RETURNING id`,
      [id, d.name, d.description, d.active],
    )

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Account not found, or a system account cannot be deactivated.',
      })
    }

    audit(res, 'update', 'account', id, { name: d.name, active: d.active })
    return res.status(200).json({ success: true })
  } catch (error) {
    console.error('Update account error:', error)
    return res.status(500).json({ success: false, message: 'Unable to update the account.' })
  }
})

router.delete('/accounts/:id', adminOnly, async (req, res) => {
  const id = String(req.params.id)

  if (!idOk(id)) return res.status(400).json({ success: false, message: 'Invalid account.' })

  try {
    const result = await pool.query(
      `DELETE FROM accounts a WHERE a.id = $1::bigint AND NOT a.is_system
         AND NOT EXISTS (SELECT 1 FROM journal_lines l WHERE l.account_id = a.id)
       RETURNING id`,
      [id],
    )

    if (result.rows.length === 0) {
      return res.status(409).json({
        success: false,
        message: 'Only an unused custom account can be deleted. Deactivate it instead.',
      })
    }

    audit(res, 'delete', 'account', id)
    return res.status(200).json({ success: true })
  } catch (error) {
    console.error('Delete account error:', error)
    return res.status(500).json({ success: false, message: 'Unable to delete the account.' })
  }
})

// ------------------------------------------------------------------ journals
router.get('/journals', async (req, res) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : ''
    const status = typeof req.query.status === 'string' ? req.query.status : ''
    const from = day.safeParse(req.query.from).success ? String(req.query.from) : null
    const to = day.safeParse(req.query.to).success ? String(req.query.to) : null

    const result = await pool.query(
      `SELECT e.id::text AS id, e.entry_no AS "entryNo", TO_CHAR(e.entry_date, 'YYYY-MM-DD') AS date,
              e.description, e.kind, e.status,
              COALESCE((SELECT SUM(debit) FROM journal_lines WHERE entry_id = e.id), 0)::float8 AS total,
              (SELECT full_name FROM users WHERE id = e.created_by) AS "createdBy"
       FROM journal_entries e
       WHERE ($1 = '' OR e.entry_no ILIKE '%' || $1 || '%' OR e.description ILIKE '%' || $1 || '%')
         AND ($2 = '' OR e.status = $2)
         AND ($3::date IS NULL OR e.entry_date >= $3::date)
         AND ($4::date IS NULL OR e.entry_date <= $4::date)
       ORDER BY e.entry_date DESC, e.id DESC LIMIT 300`,
      [q, status, from, to],
    )

    return res.status(200).json({ success: true, journals: result.rows })
  } catch (error) {
    console.error('Journals error:', error)
    return res.status(500).json({ success: false, message: 'Unable to load journal entries.' })
  }
})

router.get('/journals/:id', async (req, res) => {
  const id = String(req.params.id)

  if (!idOk(id)) return res.status(400).json({ success: false, message: 'Invalid entry.' })

  try {
    const entry = await pool.query(
      `SELECT e.id::text AS id, e.entry_no AS "entryNo", TO_CHAR(e.entry_date, 'YYYY-MM-DD') AS date,
              e.description, e.kind, e.status
       FROM journal_entries e WHERE e.id = $1::bigint`,
      [id],
    )

    if (entry.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Journal entry not found.' })
    }

    const lines = await pool.query(
      `SELECT a.code, a.name, l.debit::float8 AS debit, l.credit::float8 AS credit, l.memo
       FROM journal_lines l JOIN accounts a ON a.id = l.account_id
       WHERE l.entry_id = $1::bigint ORDER BY l.id`,
      [id],
    )

    return res.status(200).json({ success: true, entry: entry.rows[0], lines: lines.rows })
  } catch (error) {
    console.error('Journal error:', error)
    return res.status(500).json({ success: false, message: 'Unable to load the journal entry.' })
  }
})

const journalSchema = z.object({
  date: day,
  description: z.string().trim().min(2).max(255),
  lines: z
    .array(
      z.object({
        accountId: z.string().regex(/^\d+$/),
        debit: z.number().min(0).max(99999999999).default(0),
        credit: z.number().min(0).max(99999999999).default(0),
        memo: z.string().trim().max(255).default(''),
      }),
    )
    .min(2)
    .max(40),
})

const cents = (n: number) => Math.round(n * 100)

// Journal voucher. The administrator posts directly; an accountant's voucher
// waits for approval (maker-checker).
router.post('/journals', async (req, res) => {
  const parsed = journalSchema.safeParse(req.body)

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: 'Please provide a date, a description and at least two lines.',
      errors: parsed.error.flatten().fieldErrors,
    })
  }

  const d = parsed.data

  for (const line of d.lines) {
    if ((line.debit > 0) === (line.credit > 0)) {
      return res.status(400).json({
        success: false,
        message: 'Each line needs either a debit or a credit amount, not both and not neither.',
      })
    }
  }

  const debit = d.lines.reduce((s, l) => s + cents(l.debit), 0)
  const credit = d.lines.reduce((s, l) => s + cents(l.credit), 0)

  if (debit !== credit) {
    return res.status(400).json({
      success: false,
      message: `The entry does not balance: debit ${(debit / 100).toFixed(2)}, credit ${(credit / 100).toFixed(2)}.`,
    })
  }

  const isAdmin = res.locals.authUser.role === 'school_admin'
  const client = await pool.connect()

  try {
    if (isAdmin) await assertPeriodOpen(d.date, client)

    await client.query('BEGIN')

    const entry = await client.query(
      `INSERT INTO journal_entries (entry_date, description, kind, status, created_by, decided_by)
       VALUES ($1, $2, 'Manual', $3, $4, $5) RETURNING id::text AS id, entry_no AS "entryNo"`,
      [d.date, d.description, isAdmin ? 'Posted' : 'Pending', res.locals.authUser.id, isAdmin ? res.locals.authUser.id : null],
    )

    for (const line of d.lines) {
      await client.query(
        `INSERT INTO journal_lines (entry_id, account_id, debit, credit, memo)
         VALUES ($1::bigint, $2::bigint, $3, $4, $5)`,
        [entry.rows[0].id, line.accountId, line.debit, line.credit, line.memo],
      )
    }

    await client.query('COMMIT')
    audit(res, 'create', 'journal', entry.rows[0].id, { entryNo: entry.rows[0].entryNo })

    return res.status(201).json({
      success: true,
      entryNo: entry.rows[0].entryNo,
      status: isAdmin ? 'Posted' : 'Pending',
    })
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)

    if (error instanceof PeriodClosedError) {
      return res.status(409).json({ success: false, message: error.message })
    }

    if ((error as { code?: string }).code === '23503') {
      return res.status(400).json({ success: false, message: 'One of the accounts does not exist.' })
    }

    console.error('Create journal error:', error)
    return res.status(500).json({ success: false, message: 'Unable to save the journal entry.' })
  } finally {
    client.release()
  }
})

router.post('/journals/:id/decision', adminOnly, async (req, res) => {
  const parsed = z.object({ decision: z.enum(['Approved', 'Rejected']) }).safeParse(req.body)
  const id = String(req.params.id)

  if (!parsed.success || !idOk(id)) {
    return res.status(400).json({ success: false, message: 'Invalid decision.' })
  }

  try {
    const found = await pool.query(
      `SELECT TO_CHAR(entry_date, 'YYYY-MM-DD') AS d FROM journal_entries
       WHERE id = $1::bigint AND status = 'Pending'`,
      [id],
    )

    if (found.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'This entry is not waiting for approval.' })
    }

    if (parsed.data.decision === 'Approved') await assertPeriodOpen(found.rows[0].d)

    await pool.query(
      `UPDATE journal_entries SET status = $2, decided_by = $3 WHERE id = $1::bigint`,
      [id, parsed.data.decision === 'Approved' ? 'Posted' : 'Rejected', res.locals.authUser.id],
    )

    audit(res, 'action', 'journal', id, { decision: parsed.data.decision })
    return res.status(200).json({ success: true })
  } catch (error) {
    if (error instanceof PeriodClosedError) {
      return res.status(409).json({ success: false, message: error.message })
    }

    console.error('Journal decision error:', error)
    return res.status(500).json({ success: false, message: 'Unable to save the decision.' })
  }
})

// Reverse a posted manual voucher (automatic entries correct themselves when
// their source transaction is reversed or changed).
router.post('/journals/:id/reverse', adminOnly, async (req, res) => {
  const id = String(req.params.id)

  if (!idOk(id)) return res.status(400).json({ success: false, message: 'Invalid entry.' })

  const client = await pool.connect()

  try {
    await client.query('BEGIN')

    const found = await client.query(
      `SELECT entry_no, TO_CHAR(entry_date, 'YYYY-MM-DD') AS d FROM journal_entries
       WHERE id = $1::bigint AND kind = 'Manual' AND status = 'Posted' FOR UPDATE`,
      [id],
    )

    if (found.rows.length === 0) {
      await client.query('ROLLBACK')
      return res.status(409).json({
        success: false,
        message: 'Only a posted manual journal entry can be reversed here.',
      })
    }

    await assertPeriodOpen(found.rows[0].d, client)

    const reversal = await client.query(
      `INSERT INTO journal_entries (entry_date, description, kind, status, reverses_id, created_by, decided_by)
       VALUES ($2, $3, 'Reversal', 'Posted', $1::bigint, $4, $4) RETURNING id`,
      [id, found.rows[0].d, `Reversal of ${found.rows[0].entry_no}`, res.locals.authUser.id],
    )

    await client.query(
      `INSERT INTO journal_lines (entry_id, account_id, debit, credit, memo)
       SELECT $2::bigint, account_id, credit, debit, memo FROM journal_lines WHERE entry_id = $1::bigint`,
      [id, reversal.rows[0].id],
    )

    await client.query(`UPDATE journal_entries SET status = 'Reversed' WHERE id = $1::bigint`, [id])
    await client.query('COMMIT')

    audit(res, 'action', 'journal', id, { reversed: true })
    return res.status(200).json({ success: true })
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)

    if (error instanceof PeriodClosedError) {
      return res.status(409).json({ success: false, message: error.message })
    }

    console.error('Reverse journal error:', error)
    return res.status(500).json({ success: false, message: 'Unable to reverse the entry.' })
  } finally {
    client.release()
  }
})

// ------------------------------------------------------------------- reports
const LIVE = `e.status IN ('Posted', 'Reversed')`

router.get('/trial-balance', async (req, res) => {
  const asOf = day.safeParse(req.query.asOf).success ? String(req.query.asOf) : null

  try {
    const result = await pool.query(
      `SELECT a.code, a.name, a.type,
              COALESCE(SUM(l.debit), 0)::float8 AS debit,
              COALESCE(SUM(l.credit), 0)::float8 AS credit
       FROM accounts a
       LEFT JOIN (journal_lines l JOIN journal_entries e ON e.id = l.entry_id AND ${LIVE}
                  AND ($1::date IS NULL OR e.entry_date <= $1::date))
         ON l.account_id = a.id
       GROUP BY a.id HAVING COALESCE(SUM(l.debit), 0) + COALESCE(SUM(l.credit), 0) > 0
       ORDER BY a.code`,
      [asOf],
    )

    const rows = result.rows.map((r) => {
      const net = Math.round((r.debit - r.credit) * 100) / 100

      return { ...r, debitBalance: net > 0 ? net : 0, creditBalance: net < 0 ? -net : 0 }
    })

    const totalDebit = Math.round(rows.reduce((s, r) => s + r.debitBalance, 0) * 100) / 100
    const totalCredit = Math.round(rows.reduce((s, r) => s + r.creditBalance, 0) * 100) / 100

    return res.status(200).json({
      success: true,
      asOf,
      rows,
      totalDebit,
      totalCredit,
      balanced: Math.abs(totalDebit - totalCredit) < 0.005,
    })
  } catch (error) {
    console.error('Trial balance error:', error)
    return res.status(500).json({ success: false, message: 'Unable to build the trial balance.' })
  }
})

router.get('/balance-sheet', async (req, res) => {
  const asOf = day.safeParse(req.query.asOf).success ? String(req.query.asOf) : null

  try {
    const result = await pool.query(
      `SELECT a.code, a.name, a.type,
              COALESCE(SUM(l.debit), 0)::float8 AS debit,
              COALESCE(SUM(l.credit), 0)::float8 AS credit
       FROM accounts a
       LEFT JOIN (journal_lines l JOIN journal_entries e ON e.id = l.entry_id AND ${LIVE}
                  AND ($1::date IS NULL OR e.entry_date <= $1::date))
         ON l.account_id = a.id
       GROUP BY a.id ORDER BY a.code`,
      [asOf],
    )

    const r2 = (n: number) => Math.round(n * 100) / 100
    const assets: Array<{ code: string; name: string; amount: number }> = []
    const liabilities: typeof assets = []
    const equity: typeof assets = []
    let income = 0
    let expense = 0

    for (const row of result.rows) {
      const net = row.debit - row.credit

      if (row.type === 'Asset' && net !== 0) assets.push({ code: row.code, name: row.name, amount: r2(net) })
      else if (row.type === 'Liability' && net !== 0) liabilities.push({ code: row.code, name: row.name, amount: r2(-net) })
      else if (row.type === 'Equity' && net !== 0) equity.push({ code: row.code, name: row.name, amount: r2(-net) })
      else if (row.type === 'Income') income += -net
      else if (row.type === 'Expense') expense += net
    }

    const surplus = r2(income - expense)

    equity.push({ code: '', name: 'Accumulated surplus (income less expenses)', amount: surplus })

    const totalAssets = r2(assets.reduce((s, r) => s + r.amount, 0))
    const totalLiabilities = r2(liabilities.reduce((s, r) => s + r.amount, 0))
    const totalEquity = r2(equity.reduce((s, r) => s + r.amount, 0))

    return res.status(200).json({
      success: true,
      asOf,
      assets,
      liabilities,
      equity,
      totalAssets,
      totalLiabilities,
      totalEquity,
      balanced: Math.abs(totalAssets - (totalLiabilities + totalEquity)) < 0.005,
    })
  } catch (error) {
    console.error('Balance sheet error:', error)
    return res.status(500).json({ success: false, message: 'Unable to build the balance sheet.' })
  }
})

router.get('/accounts/:id/ledger', async (req, res) => {
  const id = String(req.params.id)

  if (!idOk(id)) return res.status(400).json({ success: false, message: 'Invalid account.' })

  const from = day.safeParse(req.query.from).success ? String(req.query.from) : null
  const to = day.safeParse(req.query.to).success ? String(req.query.to) : null

  try {
    const account = await pool.query(
      `SELECT code, name, type FROM accounts WHERE id = $1::bigint`,
      [id],
    )

    if (account.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Account not found.' })
    }

    const opening = await pool.query(
      `SELECT COALESCE(SUM(l.debit - l.credit), 0)::float8 AS net
       FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id AND ${LIVE}
       WHERE l.account_id = $1::bigint AND $2::date IS NOT NULL AND e.entry_date < $2::date`,
      [id, from],
    )

    const lines = await pool.query(
      `SELECT TO_CHAR(e.entry_date, 'YYYY-MM-DD') AS date, e.entry_no AS "entryNo", e.description,
              l.debit::float8 AS debit, l.credit::float8 AS credit
       FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id AND ${LIVE}
       WHERE l.account_id = $1::bigint
         AND ($2::date IS NULL OR e.entry_date >= $2::date)
         AND ($3::date IS NULL OR e.entry_date <= $3::date)
       ORDER BY e.entry_date, e.id, l.id`,
      [id, from, to],
    )

    let running = opening.rows[0].net as number
    const debitNormal = ['Asset', 'Expense'].includes(account.rows[0].type)
    const rows = lines.rows.map((l) => {
      running += l.debit - l.credit

      return { ...l, balance: Math.round((debitNormal ? running : -running) * 100) / 100 }
    })

    return res.status(200).json({
      success: true,
      account: account.rows[0],
      openingBalance: Math.round((debitNormal ? opening.rows[0].net : -opening.rows[0].net) * 100) / 100,
      rows,
    })
  } catch (error) {
    console.error('Account ledger error:', error)
    return res.status(500).json({ success: false, message: 'Unable to load the account ledger.' })
  }
})

// ------------------------------------------------------------ fiscal periods
router.get('/periods', async (_req, res) => {
  try {
    const result = await pool.query(
      `SELECT id::text AS id, name, TO_CHAR(start_date, 'YYYY-MM-DD') AS "startDate",
              TO_CHAR(end_date, 'YYYY-MM-DD') AS "endDate", status
       FROM fiscal_periods ORDER BY start_date`,
    )

    return res.status(200).json({ success: true, periods: result.rows })
  } catch (error) {
    console.error('Periods error:', error)
    return res.status(500).json({ success: false, message: 'Unable to load periods.' })
  }
})

// Creates a fiscal year as 12 monthly periods starting on the given date.
router.post('/periods', adminOnly, async (req, res) => {
  const parsed = z
    .object({ name: z.string().trim().min(2).max(40), startDate: day })
    .safeParse(req.body)

  if (!parsed.success) {
    return res.status(400).json({ success: false, message: 'Please give the year a name and a start date.' })
  }

  const client = await pool.connect()

  try {
    await client.query('BEGIN')

    const overlap = await client.query(
      `SELECT 1 FROM fiscal_periods
       WHERE start_date < ($1::date + INTERVAL '12 months')::date AND end_date >= $1::date LIMIT 1`,
      [parsed.data.startDate],
    )

    if (overlap.rows.length > 0) {
      await client.query('ROLLBACK')
      return res.status(409).json({ success: false, message: 'These dates overlap an existing period.' })
    }

    await client.query(
      `INSERT INTO fiscal_periods (name, start_date, end_date)
       SELECT $2 || ' - month ' || n,
              ($1::date + ((n - 1) || ' months')::interval)::date,
              ($1::date + (n || ' months')::interval - INTERVAL '1 day')::date
       FROM generate_series(1, 12) AS n`,
      [parsed.data.startDate, parsed.data.name],
    )

    await client.query('COMMIT')
    audit(res, 'create', 'fiscal-year', parsed.data.name, { start: parsed.data.startDate })

    return res.status(201).json({ success: true })
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    console.error('Create periods error:', error)
    return res.status(500).json({ success: false, message: 'Unable to create the fiscal year.' })
  } finally {
    client.release()
  }
})

router.post('/periods/:id/status', adminOnly, async (req, res) => {
  const parsed = z.object({ status: z.enum(['Open', 'Closed']) }).safeParse(req.body)
  const id = String(req.params.id)

  if (!parsed.success || !idOk(id)) {
    return res.status(400).json({ success: false, message: 'Invalid request.' })
  }

  try {
    const result = await pool.query(
      `UPDATE fiscal_periods
       SET status = $2::text,
           closed_by = CASE WHEN $2::text = 'Closed' THEN $3::bigint END,
           closed_at = CASE WHEN $2::text = 'Closed' THEN CURRENT_TIMESTAMP END
       WHERE id = $1::bigint RETURNING id`,
      [id, parsed.data.status, res.locals.authUser.id],
    )

    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Period not found.' })
    }

    audit(res, 'action', 'fiscal-period', id, { status: parsed.data.status })
    return res.status(200).json({ success: true })
  } catch (error) {
    console.error('Period status error:', error)
    return res.status(500).json({ success: false, message: 'Unable to update the period.' })
  }
})

// -------------------------------------------------------- bank reconciliation
router.get('/reconciliation/:accountId', async (req, res) => {
  const id = String(req.params.accountId)

  if (!idOk(id)) return res.status(400).json({ success: false, message: 'Invalid account.' })

  try {
    const account = await pool.query(
      `SELECT code, name FROM accounts WHERE id = $1::bigint AND is_bank`,
      [id],
    )

    if (account.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Choose a bank or mobile banking account.' })
    }

    const pending = await pool.query(
      `SELECT l.id::text AS id, TO_CHAR(e.entry_date, 'YYYY-MM-DD') AS date, e.entry_no AS "entryNo",
              COALESCE(NULLIF(l.memo, ''), e.description) AS description,
              l.debit::float8 AS debit, l.credit::float8 AS credit
       FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id AND ${LIVE}
       WHERE l.account_id = $1::bigint AND l.cleared_on IS NULL
       ORDER BY e.entry_date, l.id`,
      [id],
    )

    const cleared = await pool.query(
      `SELECT COALESCE(SUM(l.debit - l.credit), 0)::float8 AS net
       FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id AND ${LIVE}
       WHERE l.account_id = $1::bigint AND l.cleared_on IS NOT NULL`,
      [id],
    )

    const history = await pool.query(
      `SELECT r.id::text AS id, TO_CHAR(r.statement_date, 'YYYY-MM-DD') AS "statementDate",
              r.statement_balance::float8 AS "statementBalance", r.cleared_count AS "clearedCount",
              (SELECT full_name FROM users WHERE id = r.reconciled_by) AS "reconciledBy"
       FROM bank_reconciliations r WHERE r.account_id = $1::bigint ORDER BY r.id DESC LIMIT 20`,
      [id],
    )

    return res.status(200).json({
      success: true,
      account: account.rows[0],
      clearedBalance: Math.round(cleared.rows[0].net * 100) / 100,
      pending: pending.rows,
      history: history.rows,
    })
  } catch (error) {
    console.error('Reconciliation load error:', error)
    return res.status(500).json({ success: false, message: 'Unable to load the reconciliation.' })
  }
})

const reconcileSchema = z.object({
  accountId: z.string().regex(/^\d+$/),
  statementDate: day,
  statementBalance: z.number().min(-99999999999).max(99999999999),
  lineIds: z.array(z.string().regex(/^\d+$/)).max(2000),
  note: z.string().trim().max(255).default(''),
})

router.post('/reconciliation', async (req, res) => {
  const parsed = reconcileSchema.safeParse(req.body)

  if (!parsed.success) {
    return res.status(400).json({ success: false, message: 'Please provide the statement date and balance.' })
  }

  const d = parsed.data
  const client = await pool.connect()

  try {
    await client.query('BEGIN')

    const account = await client.query(`SELECT 1 FROM accounts WHERE id = $1::bigint AND is_bank`, [d.accountId])

    if (account.rows.length === 0) {
      await client.query('ROLLBACK')
      return res.status(404).json({ success: false, message: 'Choose a bank or mobile banking account.' })
    }

    const chosen = await client.query(
      `SELECT COALESCE(SUM(l.debit - l.credit), 0)::float8 AS net, COUNT(*)::int AS n
       FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id AND ${LIVE}
       WHERE l.account_id = $1::bigint AND l.cleared_on IS NULL AND l.id = ANY($2::bigint[])`,
      [d.accountId, d.lineIds],
    )

    if (chosen.rows[0].n !== d.lineIds.length) {
      await client.query('ROLLBACK')
      return res.status(400).json({ success: false, message: 'Some selected lines are not available to clear.' })
    }

    const before = await client.query(
      `SELECT COALESCE(SUM(l.debit - l.credit), 0)::float8 AS net
       FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id AND ${LIVE}
       WHERE l.account_id = $1::bigint AND l.cleared_on IS NOT NULL`,
      [d.accountId],
    )

    const clearedBalance = before.rows[0].net + chosen.rows[0].net
    const difference = Math.round((d.statementBalance - clearedBalance) * 100) / 100

    if (Math.abs(difference) >= 0.005) {
      await client.query('ROLLBACK')
      return res.status(409).json({
        success: false,
        message: `The statement does not agree with the cleared items. Difference: ${difference.toFixed(2)}.`,
        difference,
      })
    }

    const rec = await client.query(
      `INSERT INTO bank_reconciliations (account_id, statement_date, statement_balance, cleared_count, note, reconciled_by)
       VALUES ($1::bigint, $2, $3, $4, $5, $6) RETURNING id`,
      [d.accountId, d.statementDate, d.statementBalance, d.lineIds.length, d.note, res.locals.authUser.id],
    )

    await client.query(
      `UPDATE journal_lines SET cleared_on = $3::date, reconciliation_id = $2::bigint
       WHERE id = ANY($1::bigint[])`,
      [d.lineIds, rec.rows[0].id, d.statementDate],
    )

    await client.query('COMMIT')
    audit(res, 'action', 'reconciliation', rec.rows[0].id, { account: d.accountId, items: d.lineIds.length })

    return res.status(201).json({ success: true })
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    console.error('Reconciliation error:', error)
    return res.status(500).json({ success: false, message: 'Unable to save the reconciliation.' })
  } finally {
    client.release()
  }
})

export default router
