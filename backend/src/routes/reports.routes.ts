import { Router } from 'express'
import { z } from 'zod'
import { pool } from '../config/database'
import { authenticate } from '../middleware/auth.middleware'


type ReportRow = {
  category: string
  title: string
  description: string
  date: string
  grade: string
  records: number
}

const router = Router()

const querySchema = z.object({
  grade: z.string().optional().default('All Grades'),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
})

router.get('/', authenticate, async (req, res) => {
  try {
    const parsed = querySchema.safeParse(req.query)

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: 'Invalid report filters.',
      })
    }

    const { grade, startDate, endDate } = parsed.data

    if (startDate && endDate && startDate > endDate) {
      return res.status(400).json({
        success: false,
        message: 'Start date cannot be after end date.',
      })
    }

    const result = await pool.query(
      `
      SELECT
        'Students' AS category,
        'Student Register' AS title,
        'Student records registered in the system' AS description,
        COALESCE(MAX(created_at)::date, CURRENT_DATE)::text AS date,
        'All Grades' AS grade,
        COUNT(*)::int AS records
      FROM students
      WHERE ($1 = 'All Grades' OR grade = $1)
        AND ($2::date IS NULL OR created_at::date >= $2::date)
        AND ($3::date IS NULL OR created_at::date <= $3::date)

      UNION ALL

      SELECT
        'Teachers',
        'Teacher Register',
        'Teacher records registered in the system',
        COALESCE(MAX(created_at)::date, CURRENT_DATE)::text,
        'All Grades',
        COUNT(*)::int
      FROM teachers
      WHERE ($2::date IS NULL OR created_at::date >= $2::date)
        AND ($3::date IS NULL OR created_at::date <= $3::date)

      UNION ALL

      SELECT
        'Academics',
        'Subject Register',
        'Academic subjects configured in the system',
        COALESCE(MAX(created_at)::date, CURRENT_DATE)::text,
        'All Grades',
        COUNT(*)::int
      FROM subjects
      WHERE ($1 = 'All Grades' OR $1 = ANY(grades))
        AND ($2::date IS NULL OR created_at::date >= $2::date)
        AND ($3::date IS NULL OR created_at::date <= $3::date)

      UNION ALL

      SELECT
        'Attendance',
        'Attendance Register',
        'Student attendance records',
        COALESCE(MAX(attendance_date)::date, CURRENT_DATE)::text,
        'All Grades',
        COUNT(*)::int
      FROM attendance_records
      WHERE ($1 = 'All Grades' OR grade = $1)
        AND ($2::date IS NULL OR attendance_date >= $2::date)
        AND ($3::date IS NULL OR attendance_date <= $3::date)

      UNION ALL

      SELECT
        'Finance',
        'Invoice Register',
        'Student fee invoices recorded in the system',
        COALESCE(MAX(created_at)::date, CURRENT_DATE)::text,
        'All Grades',
        COUNT(*)::int
      FROM invoices
      WHERE ($1 = 'All Grades' OR grade = $1)
        AND ($2::date IS NULL OR created_at::date >= $2::date)
        AND ($3::date IS NULL OR created_at::date <= $3::date)

      UNION ALL

      SELECT
        'Assessments',
        'Assessment Results',
        'Student assessment results recorded in the system',
        COALESCE(MAX(ar.created_at)::date, CURRENT_DATE)::text,
        'All Grades',
        COUNT(*)::int
      FROM assessment_results ar
      INNER JOIN assessments a ON a.id = ar.assessment_id
      WHERE ($1 = 'All Grades' OR a.grade = $1)
        AND ($2::date IS NULL OR ar.created_at::date >= $2::date)
        AND ($3::date IS NULL OR ar.created_at::date <= $3::date)

      ORDER BY category
      `,
      [grade, startDate || null, endDate || null],
    )

    return res.json({
      success: true,
      reports: (result.rows as ReportRow[]).map((report) => ({
        ...report,
        status: Number(report.records) > 0 ? 'Available' : 'Draft',
      })),
    })
  } catch (error) {
    console.error('Reports API error:', error)

    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve reports.',
    })
  }
})

export default router


