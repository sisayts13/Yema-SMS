import type { PoolClient } from 'pg'
import { pool } from '../config/database'

/**
 * Double-entry ledger engine.
 *
 * Every financial record (invoice, payment, other income, approved expense,
 * supplier bill and bill payment, cash account movement) is turned into a
 * balanced journal entry. Nobody keys the same transaction twice.
 *
 * syncLedger() compares what the books SHOULD contain with what is posted:
 *  - a record that has no entry yet is posted;
 *  - an entry whose record was removed (payment reversed, invoice cancelled,
 *    expense rejected) or changed (invoice adjusted) is reversed, and the
 *    corrected entry is posted.
 * It is idempotent, so it also back-fills history. It runs after every
 * successful write and before every report.
 */

const CASH_BY_METHOD = (col: string) => `CASE ${col}
    WHEN 'Cash' THEN '1000'
    WHEN 'Mobile Banking' THEN '1110'
    ELSE '1100' END`

const CASH_BY_TYPE = (col: string) => `CASE ${col}
    WHEN 'Cash' THEN '1000'
    WHEN 'Petty Cash' THEN '1010'
    ELSE '1100' END`

const FEE_ACCOUNT = (col: string) => `CASE ${col}
    WHEN 'Tuition' THEN '4100'
    WHEN 'Transport' THEN '4110'
    WHEN 'Books' THEN '4120'
    WHEN 'Registration' THEN '4130'
    WHEN 'Examination' THEN '4140'
    WHEN 'Uniform' THEN '4150'
    WHEN 'Meals' THEN '4160'
    WHEN 'Penalty' THEN '4170'
    ELSE '4190' END`

const INCOME_ACCOUNT = (col: string) => `CASE ${col}
    WHEN 'Registration' THEN '4130'
    WHEN 'Uniform Sales' THEN '4150'
    WHEN 'Book Sales' THEN '4120'
    WHEN 'Donation' THEN '4210'
    WHEN 'Canteen' THEN '4160'
    WHEN 'Facility Rental' THEN '4220'
    WHEN 'Event' THEN '4230'
    ELSE '4290' END`

const EXPENSE_ACCOUNT = (col: string) => `CASE ${col}
    WHEN 'Salaries' THEN '5100'
    WHEN 'Utilities' THEN '5200'
    WHEN 'Supplies' THEN '5300'
    WHEN 'Maintenance' THEN '5400'
    WHEN 'Transport' THEN '5500'
    WHEN 'Rent' THEN '5600'
    WHEN 'Marketing' THEN '5700'
    WHEN 'Equipment' THEN '5800'
    ELSE '5900' END`

// (source_key, entry_date, description, account_code, debit, credit)
const EXPECTED_LINES = `
  -- Invoice: receivable for the net amount, discount, income for the gross fee.
  SELECT 'inv:' || i.id, i.created_at::date,
         'Invoice ' || i.invoice_no || ' - ' || i.student_name,
         '1200', i.amount, 0::numeric
  FROM invoices i
  UNION ALL
  SELECT 'inv:' || i.id, i.created_at::date,
         'Invoice ' || i.invoice_no || ' - ' || i.student_name,
         '4900', i.discount_amount, 0::numeric
  FROM invoices i WHERE i.discount_amount > 0
  UNION ALL
  SELECT 'inv:' || i.id, i.created_at::date,
         'Invoice ' || i.invoice_no || ' - ' || i.student_name,
         ${FEE_ACCOUNT('i.fee_name')}, 0::numeric, i.amount + i.discount_amount
  FROM invoices i

  -- Student payment: cash/bank up, receivable down.
  UNION ALL
  SELECT 'pay:' || p.id, p.payment_date,
         'Receipt ' || p.receipt_no || ' - ' || i.student_name,
         ${CASH_BY_METHOD('p.method')}, p.amount, 0::numeric
  FROM payments p JOIN invoices i ON i.id = p.invoice_id
  UNION ALL
  SELECT 'pay:' || p.id, p.payment_date,
         'Receipt ' || p.receipt_no || ' - ' || i.student_name,
         '1200', 0::numeric, p.amount
  FROM payments p JOIN invoices i ON i.id = p.invoice_id

  -- Other income (no approval step, as the school asked).
  UNION ALL
  SELECT 'inc:' || r.id, r.income_date, 'Income ' || r.receipt_no || ' - ' || r.description,
         ${CASH_BY_METHOD('r.payment_method')}, r.amount, 0::numeric
  FROM income_records r
  UNION ALL
  SELECT 'inc:' || r.id, r.income_date, 'Income ' || r.receipt_no || ' - ' || r.description,
         ${INCOME_ACCOUNT('r.source')}, 0::numeric, r.amount
  FROM income_records r

  -- Approved expenses that were not created by paying a supplier bill.
  UNION ALL
  SELECT 'exp:' || e.id, e.expense_date, 'Voucher ' || e.voucher_no || ' - ' || e.description,
         ${EXPENSE_ACCOUNT('e.category')}, e.amount, 0::numeric
  FROM expenses e
  WHERE e.status = 'Approved'
    AND NOT EXISTS (SELECT 1 FROM bill_payments bp WHERE bp.expense_id = e.id)
  UNION ALL
  SELECT 'exp:' || e.id, e.expense_date, 'Voucher ' || e.voucher_no || ' - ' || e.description,
         ${CASH_BY_METHOD('e.payment_method')}, 0::numeric, e.amount
  FROM expenses e
  WHERE e.status = 'Approved'
    AND NOT EXISTS (SELECT 1 FROM bill_payments bp WHERE bp.expense_id = e.id)

  -- Supplier bill: expense now, owed to the supplier.
  UNION ALL
  SELECT 'bill:' || b.id, b.bill_date, 'Bill ' || b.bill_no || ' - ' || b.description,
         ${EXPENSE_ACCOUNT('b.category')}, b.amount, 0::numeric
  FROM supplier_bills b
  UNION ALL
  SELECT 'bill:' || b.id, b.bill_date, 'Bill ' || b.bill_no || ' - ' || b.description,
         '2100', 0::numeric, b.amount
  FROM supplier_bills b

  -- Paying a supplier bill: payable down, cash/bank down.
  UNION ALL
  SELECT 'bpay:' || bp.id, bp.payment_date, 'Payment of bill ' || b.bill_no,
         '2100', bp.amount, 0::numeric
  FROM bill_payments bp JOIN supplier_bills b ON b.id = bp.bill_id
  UNION ALL
  SELECT 'bpay:' || bp.id, bp.payment_date, 'Payment of bill ' || b.bill_no,
         ${CASH_BY_METHOD('bp.method')}, 0::numeric, bp.amount
  FROM bill_payments bp JOIN supplier_bills b ON b.id = bp.bill_id

  -- Opening balance of a cash or bank account.
  UNION ALL
  SELECT 'cao:' || a.id, a.created_at::date, 'Opening balance - ' || a.name,
         ${CASH_BY_TYPE('a.account_type')}, a.opening_balance, 0::numeric
  FROM cash_accounts a WHERE a.opening_balance > 0
  UNION ALL
  SELECT 'cao:' || a.id, a.created_at::date, 'Opening balance - ' || a.name,
         '3000', 0::numeric, a.opening_balance
  FROM cash_accounts a WHERE a.opening_balance > 0

  -- Deposit / withdrawal on a cash account (counter side is cash on hand, or
  -- other funding when the account itself is cash on hand).
  UNION ALL
  SELECT 'ct:' || t.id, t.txn_date, t.description,
         CASE WHEN t.txn_type = 'Deposit' THEN ${CASH_BY_TYPE('a.account_type')}
              WHEN a.account_type = 'Cash' THEN '3100' ELSE '1000' END,
         t.amount, 0::numeric
  FROM cash_transactions t JOIN cash_accounts a ON a.id = t.account_id
  UNION ALL
  SELECT 'ct:' || t.id, t.txn_date, t.description,
         CASE WHEN t.txn_type = 'Withdrawal' THEN ${CASH_BY_TYPE('a.account_type')}
              WHEN a.account_type = 'Cash' THEN '3100' ELSE '1000' END,
         0::numeric, t.amount
  FROM cash_transactions t JOIN cash_accounts a ON a.id = t.account_id
`

export async function syncLedger(): Promise<void> {
  const client = await pool.connect()

  try {
    await client.query('BEGIN')
    await client.query('SELECT pg_advisory_xact_lock(7340211)')

    await client.query(
      `CREATE TEMP TABLE _exp_lines ON COMMIT DROP AS
       SELECT * FROM (${EXPECTED_LINES}) AS x(source_key, entry_date, description, account_code, debit, credit)`,
    )

    await client.query(
      `CREATE TEMP TABLE _exp ON COMMIT DROP AS
       SELECT source_key,
              MIN(entry_date) AS entry_date,
              MIN(description) AS description,
              MD5(STRING_AGG(account_code || ':' || debit || ':' || credit || ':' || entry_date,
                             ',' ORDER BY account_code, debit, credit)) AS hash
       FROM _exp_lines GROUP BY source_key`,
    )

    // 1. Reverse entries whose record disappeared or changed.
    await client.query(
      `CREATE TEMP TABLE _rev ON COMMIT DROP AS
       SELECT je.id FROM journal_entries je
       LEFT JOIN _exp e ON e.source_key = je.source_key
       WHERE je.status = 'Posted' AND je.kind = 'Auto'
         AND (e.source_key IS NULL OR e.hash <> je.source_hash)`,
    )

    await client.query(
      `WITH new_rev AS (
         INSERT INTO journal_entries (entry_date, description, kind, status, reverses_id)
         SELECT je.entry_date, 'Reversal of ' || je.entry_no, 'Reversal', 'Posted', je.id
         FROM journal_entries je JOIN _rev r ON r.id = je.id
         RETURNING id, reverses_id
       )
       INSERT INTO journal_lines (entry_id, account_id, debit, credit, memo)
       SELECT nr.id, l.account_id, l.credit, l.debit, l.memo
       FROM new_rev nr JOIN journal_lines l ON l.entry_id = nr.reverses_id`,
    )

    await client.query(
      `UPDATE journal_entries SET status = 'Reversed' WHERE id IN (SELECT id FROM _rev)`,
    )

    // 2. Post whatever is not in the books yet.
    await client.query(
      `WITH keys AS (
         SELECT e.* FROM _exp e
         WHERE NOT EXISTS (
           SELECT 1 FROM journal_entries je
           WHERE je.source_key = e.source_key AND je.status = 'Posted')
       ),
       ins AS (
         INSERT INTO journal_entries (entry_date, description, kind, status, source_key, source_hash)
         SELECT entry_date, LEFT(description, 255), 'Auto', 'Posted', source_key, hash
         FROM keys ORDER BY entry_date, source_key
         RETURNING id, source_key
       )
       INSERT INTO journal_lines (entry_id, account_id, debit, credit, memo)
       SELECT ins.id, a.id, l.debit, l.credit, LEFT(l.description, 255)
       FROM ins
       JOIN _exp_lines l ON l.source_key = ins.source_key
       JOIN accounts a ON a.code = l.account_code
       WHERE l.debit > 0 OR l.credit > 0`,
    )

    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    throw error
  } finally {
    client.release()
  }
}

/** Throws a 409-style error when the date falls in a closed fiscal period. */
export class PeriodClosedError extends Error {
  constructor(public periodName: string) {
    super(`The accounting period "${periodName}" is closed. Ask the administrator to reopen it.`)
  }
}

export async function assertPeriodOpen(
  date: string,
  client: Pick<PoolClient, 'query'> = pool,
): Promise<void> {
  const result = await client.query(
    `SELECT name FROM fiscal_periods
     WHERE status = 'Closed' AND $1::date BETWEEN start_date AND end_date
     LIMIT 1`,
    [date],
  )

  if (result.rows.length > 0) {
    throw new PeriodClosedError(String(result.rows[0].name))
  }
}
