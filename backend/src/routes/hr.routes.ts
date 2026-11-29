import { Router } from 'express'
import { z } from 'zod'
import { pool } from '../config/database'
import { authenticate } from '../middleware/auth.middleware'
import { requireRole } from '../middleware/authorize.middleware'
import { crudRouter, f, validId } from '../lib/crud'
import { audit } from '../lib/audit'
import { computePayslip } from '../lib/payroll'

const router = Router()

// Salaries are private: the administrator manages staff records, the
// accountant can read them to run payroll.
router.use(
  '/staff',
  crudRouter({
    table: 'staff',
    entity: 'staff member',
    orderBy: 't.full_name',
    searchColumns: ['staff_code', 'full_name', 'position', 'department'],
    readRoles: ['school_admin', 'accountant'],
    writeRoles: ['school_admin'],
    fields: [
      f.text('staffCode', 'staff_code', 30),
      f.text('fullName', 'full_name', 150),
      f.text('position', 'position', 100),
      f.choice('department', 'department', [
        'Teaching', 'Administration', 'Finance', 'Support', 'Security', 'Transport',
      ]),
      f.text('phone', 'phone', 30, true),
      f.date('hireDate', 'hire_date'),
      f.num('baseSalary', 'base_salary', { min: 0 }),
      f.num('allowances', 'allowances', { min: 0 }),
      f.choice('status', 'status', ['Active', 'On Leave', 'Resigned'], 'Active'),
    ],
  }),
)

// Names only, so the registrar can file leave without seeing salaries.
router.get(
  '/staff-options',
  authenticate,
  requireRole('school_admin', 'registrar', 'accountant'),
  async (_req, res) => {
    try {
      const result = await pool.query(
        `SELECT id::text AS id, staff_code AS code, full_name AS name, position
         FROM staff WHERE status <> 'Resigned' ORDER BY full_name`,
      )

      return res.status(200).json({ success: true, items: result.rows })
    } catch (error) {
      console.error('Staff options error:', error)

      return res.status(500).json({ success: false, message: 'Unable to load staff.' })
    }
  },
)

// Leave requests are decided in Approvals by the school administrator.
router.use(
  '/leave',
  crudRouter({
    table: 'leave_requests',
    entity: 'leave request',
    orderBy: 't.start_date DESC, t.id DESC',
    searchColumns: ['leave_type', 'reason'],
    readRoles: ['school_admin', 'registrar', 'accountant'],
    writeRoles: ['school_admin', 'registrar'],
    fields: [
      f.ref('staffId', 'staff_id', false),
      f.choice('leaveType', 'leave_type', ['Annual', 'Sick', 'Maternity', 'Unpaid', 'Other']),
      f.date('startDate', 'start_date'),
      f.date('endDate', 'end_date'),
      f.text('reason', 'reason', 255, true),
    ],
    extraSelect: [
      't.status AS "status"',
      `(SELECT full_name FROM staff WHERE id = t.staff_id) AS "staffName"`,
      `(t.end_date - t.start_date + 1) AS "days"`,
    ],
    rowGuard: (_res, row) =>
      row.status !== 'Pending' ? 'A decided leave request cannot be changed.' : null,
  }),
)

// ---------------------------------------------------------------------------
// Payroll
// ---------------------------------------------------------------------------
const payroll = Router()

payroll.use(authenticate, requireRole('school_admin', 'accountant'))

payroll.get('/runs', async (_req, res) => {
  try {
    const result = await pool.query(
      `SELECT r.id::text AS id, r.pay_month AS "payMonth", r.status,
              TO_CHAR(r.paid_on, 'YYYY-MM-DD') AS "paidOn",
              COUNT(s.id)::int AS employees,
              COALESCE(SUM(s.gross), 0)::float8 AS gross,
              COALESCE(SUM(s.income_tax), 0)::float8 AS tax,
              COALESCE(SUM(s.pension_employee + s.pension_employer), 0)::float8 AS pension,
              COALESCE(SUM(s.net), 0)::float8 AS net
       FROM payroll_runs r LEFT JOIN payslips s ON s.run_id = r.id
       GROUP BY r.id ORDER BY r.pay_month DESC`,
    )

    return res.status(200).json({ success: true, items: result.rows })
  } catch (error) {
    console.error('List payroll error:', error)

    return res.status(500).json({ success: false, message: 'Unable to load payroll runs.' })
  }
})

payroll.get('/runs/:id', async (req, res) => {
  const id = String(req.params.id)

  if (!validId(id)) return res.status(400).json({ success: false, message: 'Invalid ID.' })

  try {
    const run = await pool.query(
      `SELECT id::text AS id, pay_month AS "payMonth", status,
              TO_CHAR(paid_on, 'YYYY-MM-DD') AS "paidOn"
       FROM payroll_runs WHERE id = $1::bigint`,
      [id],
    )

    if (run.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Payroll run not found.' })
    }

    const slips = await pool.query(
      `SELECT id::text AS id, staff_code AS "staffCode", staff_name AS "staffName", position,
              base_salary::float8 AS "baseSalary", allowances::float8 AS allowances,
              gross::float8 AS gross, income_tax::float8 AS "incomeTax",
              pension_employee::float8 AS "pensionEmployee",
              pension_employer::float8 AS "pensionEmployer", net::float8 AS net
       FROM payslips WHERE run_id = $1::bigint ORDER BY staff_name`,
      [id],
    )

    return res.status(200).json({ success: true, run: run.rows[0], payslips: slips.rows })
  } catch (error) {
    console.error('Get payroll error:', error)

    return res.status(500).json({ success: false, message: 'Unable to load the payroll run.' })
  }
})

const runSchema = z.object({
  payMonth: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
})

// Creates a draft run with one payslip for every active staff member.
payroll.post('/runs', async (req, res) => {
  const parsed = runSchema.safeParse(req.body)

  if (!parsed.success) {
    return res.status(400).json({ success: false, message: 'Choose the pay month (YYYY-MM).' })
  }

  const client = await pool.connect()

  try {
    await client.query('BEGIN')

    const staff = await client.query(
      `SELECT id, staff_code, full_name, position, base_salary, allowances
       FROM staff WHERE status IN ('Active', 'On Leave') ORDER BY full_name`,
    )

    if (staff.rows.length === 0) {
      await client.query('ROLLBACK')

      return res.status(400).json({ success: false, message: 'There are no active staff to pay.' })
    }

    const run = await client.query(
      `INSERT INTO payroll_runs (pay_month, created_by) VALUES ($1, $2) RETURNING id::text AS id`,
      [parsed.data.payMonth, res.locals.authUser.id],
    )

    for (const member of staff.rows) {
      const slip = computePayslip(Number(member.base_salary), Number(member.allowances))

      await client.query(
        `INSERT INTO payslips (run_id, staff_id, staff_code, staff_name, position, base_salary,
                               allowances, gross, income_tax, pension_employee, pension_employer, net)
         VALUES ($1::bigint, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
        [
          run.rows[0].id, member.id, member.staff_code, member.full_name, member.position,
          slip.baseSalary, slip.allowances, slip.gross, slip.incomeTax,
          slip.pensionEmployee, slip.pensionEmployer, slip.net,
        ],
      )
    }

    await client.query('COMMIT')

    audit(res, 'create', 'payroll run', run.rows[0].id, parsed.data)

    return res.status(201).json({ success: true, id: run.rows[0].id })
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)

    if ((error as { code?: string }).code === '23505') {
      return res.status(409).json({ success: false, message: 'A payroll run for this month already exists.' })
    }

    console.error('Create payroll error:', error)

    return res.status(500).json({ success: false, message: 'Unable to create the payroll run.' })
  } finally {
    client.release()
  }
})

payroll.delete('/runs/:id', async (req, res) => {
  const id = String(req.params.id)

  if (!validId(id)) return res.status(400).json({ success: false, message: 'Invalid ID.' })

  try {
    const result = await pool.query(
      `DELETE FROM payroll_runs WHERE id = $1::bigint AND status = 'Draft' RETURNING id`,
      [id],
    )

    if (result.rows.length === 0) {
      return res.status(409).json({ success: false, message: 'Only a draft payroll can be deleted.' })
    }

    audit(res, 'delete', 'payroll run', id)

    return res.status(200).json({ success: true })
  } catch (error) {
    console.error('Delete payroll error:', error)

    return res.status(500).json({ success: false, message: 'Unable to delete the payroll run.' })
  }
})

const payRunSchema = z.object({
  paidOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
})

// Marking a run as paid books the salary cost as one approved expense:
// gross pay plus the employer pension contribution.
payroll.post('/runs/:id/pay', requireRole('school_admin'), async (req, res) => {
  const id = String(req.params.id)
  const parsed = payRunSchema.safeParse(req.body)

  if (!validId(id) || !parsed.success) {
    return res.status(400).json({ success: false, message: 'Provide the payment date.' })
  }

  const client = await pool.connect()

  try {
    await client.query('BEGIN')

    const run = await client.query(
      `SELECT pay_month, status FROM payroll_runs WHERE id = $1::bigint FOR UPDATE`,
      [id],
    )

    if (run.rows.length === 0) {
      await client.query('ROLLBACK')

      return res.status(404).json({ success: false, message: 'Payroll run not found.' })
    }

    if (run.rows[0].status !== 'Draft') {
      await client.query('ROLLBACK')

      return res.status(409).json({ success: false, message: 'This payroll was already paid.' })
    }

    const totals = await client.query(
      `SELECT COALESCE(SUM(gross + pension_employer), 0) AS cost FROM payslips WHERE run_id = $1::bigint`,
      [id],
    )

    const cost = Number(totals.rows[0].cost)

    if (cost <= 0) {
      await client.query('ROLLBACK')

      return res.status(400).json({ success: false, message: 'This payroll has no amounts to pay.' })
    }

    await client.query(
      `UPDATE payroll_runs SET status = 'Paid', paid_on = $2::date WHERE id = $1::bigint`,
      [id, parsed.data.paidOn],
    )

    await client.query(
      `INSERT INTO expenses (category, description, vendor, amount, expense_date,
                             payment_method, status, created_by)
       VALUES ('Salaries', $1, 'Staff payroll', $2, $3::date, 'Bank Transfer', 'Approved', $4)`,
      [`Payroll ${run.rows[0].pay_month}`, cost, parsed.data.paidOn, res.locals.authUser.id],
    )

    await client.query('COMMIT')

    audit(res, 'action', 'payroll run', id, { paid: true, cost })

    return res.status(200).json({ success: true, cost })
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    console.error('Pay payroll error:', error)

    return res.status(500).json({ success: false, message: 'Unable to mark the payroll as paid.' })
  } finally {
    client.release()
  }
})

router.use('/payroll', payroll)

export default router
