import { Router } from 'express'
import { z } from 'zod'
import { pool } from '../config/database'
import { authenticate } from '../middleware/auth.middleware'

const router = Router()

router.use(authenticate)

// Only these roles may see money figures.
const FINANCE_ROLES = new Set(['school_admin', 'accountant'])

// The browser sends its own calendar date so "today" matches the school's
// local day even when the database server runs in another time zone.
const querySchema = z.object({
  today: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .refine((value) => {
      const parsed = new Date(`${value}T00:00:00Z`)

      // An impossible date such as 2026-13-45 gives an invalid Date.
      return (
        !Number.isNaN(parsed.getTime()) &&
        parsed.toISOString().slice(0, 10) === value
      )
    }, 'Invalid date.')
    .optional(),
})

const money = (value: unknown) => Number(value ?? 0)

function attendanceRate(attended: number, recorded: number) {
  return recorded > 0 ? Math.round((attended / recorded) * 1000) / 10 : null
}

// GET /api/dashboard
router.get('/', async (req, res) => {
  try {
    const query = querySchema.safeParse(req.query)

    if (!query.success) {
      return res.status(400).json({
        success: false,
        message: 'today must be a valid date in YYYY-MM-DD format.',
      })
    }

    const todayParam = query.data.today ?? null
    const includeFinance = FINANCE_ROLES.has(res.locals.authUser.role)

    const [
      todayResult,
      countsResult,
      gradesResult,
      attendanceResult,
      settingsResult,
    ] = await Promise.all([
      pool.query(`SELECT COALESCE($1::date, CURRENT_DATE)::text AS today`, [
        todayParam,
      ]),
      pool.query(
        `SELECT
           (SELECT COUNT(*) FROM students WHERE status = 'Active')::int AS students_active,
           (SELECT COUNT(*) FROM students)::int AS students_total,
           (SELECT COUNT(*) FROM students
              WHERE status = 'Active' AND gender = 'Male')::int AS students_male,
           (SELECT COUNT(*) FROM students
              WHERE status = 'Active' AND gender = 'Female')::int AS students_female,
           (SELECT COUNT(*) FROM teachers WHERE status = 'Active')::int AS teachers_active,
           (SELECT COUNT(*) FROM teachers WHERE status = 'On Leave')::int AS teachers_on_leave,
           (SELECT COUNT(*) FROM subjects WHERE status = 'Active')::int AS subjects_active,
           (SELECT COUNT(*) FROM assessments a
              WHERE a.academic_year = (
                SELECT settings->>'academicYear'
                FROM app_settings WHERE category = 'academic'
              ))::int AS assessments_this_year`,
      ),
      pool.query(
        `SELECT grade, COUNT(*)::int AS count
         FROM students
         WHERE status = 'Active'
         GROUP BY grade
         ORDER BY grade`,
      ),
      pool.query(
        `SELECT attendance_date::text AS date,
                COUNT(*)::int AS recorded,
                COUNT(*) FILTER (WHERE status = 'Present')::int AS present,
                COUNT(*) FILTER (WHERE status = 'Late')::int AS late,
                COUNT(*) FILTER (WHERE status = 'Absent')::int AS absent,
                COUNT(*) FILTER (WHERE status = 'Excused')::int AS excused
         FROM attendance_records
         WHERE attendance_date BETWEEN COALESCE($1::date, CURRENT_DATE) - 6
                                   AND COALESCE($1::date, CURRENT_DATE)
         GROUP BY attendance_date
         ORDER BY attendance_date`,
        [todayParam],
      ),
      pool.query(
        `SELECT category, settings
         FROM app_settings
         WHERE category IN ('school', 'academic', 'finance')`,
      ),
    ])

    const today: string = todayResult.rows[0].today
    const counts = countsResult.rows[0]

    const settings: Record<string, Record<string, unknown>> = {}
    for (const row of settingsResult.rows) {
      settings[row.category] = row.settings
    }

    const week = attendanceResult.rows.map((row) => {
      const attended = row.present + row.late

      return {
        date: row.date as string,
        recorded: row.recorded as number,
        present: row.present as number,
        late: row.late as number,
        absent: row.absent as number,
        excused: row.excused as number,
        rate: attendanceRate(attended, row.recorded),
      }
    })

    let finance = null

    if (includeFinance) {
      const [totalsResult, monthResult, recentResult] = await Promise.all([
        pool.query(
          `WITH inv AS (
             SELECT i.amount, i.due_date,
                    COALESCE((SELECT SUM(p.amount)
                              FROM payments p
                              WHERE p.invoice_id = i.id), 0) AS paid
             FROM invoices i
           )
           SELECT COUNT(*)::int AS invoices_total,
                  COALESCE(SUM(amount), 0) AS invoiced,
                  COALESCE(SUM(paid), 0) AS collected,
                  COALESCE(SUM(GREATEST(amount - paid, 0)), 0) AS outstanding,
                  COUNT(*) FILTER (WHERE amount > paid)::int AS open_invoices,
                  COUNT(*) FILTER (
                    WHERE amount > paid
                      AND due_date < COALESCE($1::date, CURRENT_DATE)
                  )::int AS overdue_invoices,
                  COALESCE(SUM(amount - paid) FILTER (
                    WHERE amount > paid
                      AND due_date < COALESCE($1::date, CURRENT_DATE)
                  ), 0) AS overdue_amount
           FROM inv`,
          [todayParam],
        ),
        pool.query(
          `SELECT COALESCE(SUM(amount), 0) AS collected_this_month
           FROM payments
           WHERE payment_date >= date_trunc(
                   'month', COALESCE($1::date, CURRENT_DATE)
                 )::date
             AND payment_date <= COALESCE($1::date, CURRENT_DATE)`,
          [todayParam],
        ),
        pool.query(
          `SELECT p.id, i.invoice_no, i.student_name, i.fee_name,
                  p.amount, p.method, p.payment_date::text AS payment_date
           FROM payments p
           JOIN invoices i ON i.id = p.invoice_id
           ORDER BY p.payment_date DESC, p.id DESC
           LIMIT 5`,
        ),
      ])

      const totals = totalsResult.rows[0]

      finance = {
        invoicesTotal: totals.invoices_total as number,
        invoiced: money(totals.invoiced),
        collected: money(totals.collected),
        collectedThisMonth: money(monthResult.rows[0].collected_this_month),
        outstanding: money(totals.outstanding),
        openInvoices: totals.open_invoices as number,
        overdueInvoices: totals.overdue_invoices as number,
        overdueAmount: money(totals.overdue_amount),
        recentPayments: recentResult.rows.map((row) => ({
          id: String(row.id),
          invoiceNo: row.invoice_no as string,
          studentName: row.student_name as string,
          feeName: row.fee_name as string,
          amount: money(row.amount),
          method: row.method as string,
          date: row.payment_date as string,
        })),
      }
    }

    return res.status(200).json({
      success: true,
      today,
      school: {
        name: (settings.school?.schoolName as string) || 'Yema School',
        phone: (settings.school?.schoolPhone as string) || '',
        academicYear: (settings.academic?.academicYear as string) || '',
        currentTerm: (settings.academic?.currentTerm as string) || '',
        currency: (settings.finance?.currency as string) || 'ETB',
      },
      students: {
        active: counts.students_active as number,
        total: counts.students_total as number,
        male: counts.students_male as number,
        female: counts.students_female as number,
        byGrade: gradesResult.rows.map((row) => ({
          grade: row.grade as string,
          count: row.count as number,
        })),
      },
      teachers: {
        active: counts.teachers_active as number,
        onLeave: counts.teachers_on_leave as number,
      },
      subjects: {
        active: counts.subjects_active as number,
      },
      assessments: {
        thisYear: counts.assessments_this_year as number,
      },
      attendance: {
        today: week.find((day) => day.date === today) ?? null,
        week,
      },
      finance,
    })
  } catch (error) {
    console.error('Dashboard summary error:', error)

    return res.status(500).json({
      success: false,
      message: 'Unable to load the dashboard summary.',
    })
  }
})

export default router
