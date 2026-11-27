
import { Router } from 'express'
import { z } from 'zod'
import { pool } from '../config/database'
import { authenticate } from '../middleware/auth.middleware'
import { requireRoleForWrites } from '../middleware/authorize.middleware'

const router = Router()

// Require authentication for every attendance endpoint.
router.use(authenticate, requireRoleForWrites('school_admin', 'teacher'))

const dateSchema = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date format.')
  .refine(value => {
    const date = new Date(`${value}T00:00:00.000Z`)
    return !Number.isNaN(date.getTime()) &&
      date.toISOString().slice(0, 10) === value
  }, 'Please provide a valid calendar date.')

const attendanceSchema = z.object({
  date: dateSchema,
  studentId: z.string().trim().min(1).max(30),
  status: z.enum(['Present', 'Absent', 'Late', 'Excused']),
  remarks: z.string().trim().max(1000).default(''),
})

const returningColumns = `
  ar.id::text AS id,
  TO_CHAR(ar.attendance_date, 'YYYY-MM-DD') AS date,
  ar.student_id AS "studentId",
  ar.student_name AS "studentName",
  ar.grade,
  ar.section,
  ar.status,
  ar.remarks
`

function isValidId(id: string) {
  return /^\d+$/.test(id) &&
    BigInt(id) > 0n &&
    BigInt(id) <= 9223372036854775807n
}

// GET /api/attendance/students
// Retrieve registered students for attendance selection.
router.get('/students', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT
         student_id AS id,
         full_name AS name,
         grade,
         section
       FROM students
       WHERE
         $1::text IS NULL
         OR student_id ILIKE '%' || $1 || '%'
         OR full_name ILIKE '%' || $1 || '%'
       ORDER BY grade, section, full_name`,
      [
        typeof req.query.search === 'string'
          ? req.query.search.trim() || null
          : null,
      ],
    )

    return res.status(200).json({
      success: true,
      count: result.rows.length,
      students: result.rows,
    })
  } catch (error) {
    console.error('Get attendance students error:', error)

    return res.status(500).json({
      success: false,
      message: 'Unable to retrieve students.',
    })
  }
})

// GET /api/attendance
// Retrieve attendance records with optional filters.
router.get('/', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT ${returningColumns}
       FROM attendance_records ar
       WHERE
         ($1::date IS NULL OR ar.attendance_date = $1::date)
         AND (
           $2::text IS NULL
           OR ar.student_name ILIKE '%' || $2 || '%'
           OR ar.student_id ILIKE '%' || $2 || '%'
         )
         AND ($3::text IS NULL OR ar.grade = $3)
         AND ($4::text IS NULL OR ar.section = $4)
         AND ($5::text IS NULL OR ar.status = $5)
       ORDER BY ar.attendance_date DESC, ar.created_at DESC`,
      [
        typeof req.query.date === 'string' && req.query.date
          ? req.query.date
          : null,
        typeof req.query.search === 'string'
          ? req.query.search.trim() || null
          : null,
        typeof req.query.grade === 'string' && req.query.grade !== 'All'
          ? req.query.grade
          : null,
        typeof req.query.section === 'string' && req.query.section !== 'All'
          ? req.query.section
          : null,
        typeof req.query.status === 'string' && req.query.status !== 'All'
          ? req.query.status
          : null,
      ],
    )

    return res.status(200).json({
      success: true,
      count: result.rows.length,
      records: result.rows,
    })
  } catch (error) {
    console.error('Get attendance records error:', error)

    return res.status(500).json({
      success: false,
      message: 'Unable to retrieve attendance records.',
    })
  }
})

// POST /api/attendance
// Record attendance using an existing student.
router.post('/', async (req, res) => {
  try {
    const validation = attendanceSchema.safeParse(req.body)

    if (!validation.success) {
      return res.status(400).json({
        success: false,
        message: 'Please provide valid attendance information.',
        errors: validation.error.flatten().fieldErrors,
      })
    }

    const attendance = validation.data

    const result = await pool.query(
      `INSERT INTO attendance_records (
         attendance_date,
         student_id,
         student_name,
         grade,
         section,
         status,
         remarks,
         created_by
       )
       SELECT
         $1,
         s.student_id,
         s.full_name,
         s.grade,
         s.section,
         $3,
         $4,
         $5
       FROM students s
       WHERE LOWER(s.student_id) = LOWER($2)
       RETURNING
         id::text AS id,
         TO_CHAR(attendance_date, 'YYYY-MM-DD') AS date,
         student_id AS "studentId",
         student_name AS "studentName",
         grade,
         section,
         status,
         remarks`,
      [
        attendance.date,
        attendance.studentId,
        attendance.status,
        attendance.remarks,
        res.locals.authUser.id,
      ],
    )

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Student not found. Please select a registered student.',
      })
    }

    return res.status(201).json({
      success: true,
      message: 'Attendance recorded successfully.',
      record: result.rows[0],
    })
  } catch (error) {
    const dbError = error as { code?: string }

    if (dbError.code === '23505') {
      return res.status(409).json({
        success: false,
        message: 'Attendance has already been recorded for this student on this date.',
      })
    }

    console.error('Create attendance error:', error)

    return res.status(500).json({
      success: false,
      message: 'Unable to record attendance.',
    })
  }
})

// PUT /api/attendance/:id
// Update an existing attendance record.
router.put('/:id', async (req, res) => {
  try {
    const id = req.params.id

    if (!isValidId(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid attendance record ID.',
      })
    }

    const validation = attendanceSchema.safeParse(req.body)

    if (!validation.success) {
      return res.status(400).json({
        success: false,
        message: 'Please provide valid attendance information.',
        errors: validation.error.flatten().fieldErrors,
      })
    }

    const attendance = validation.data

    const result = await pool.query(
      `UPDATE attendance_records ar
       SET
         attendance_date = $1,
         student_id = s.student_id,
         student_name = s.full_name,
         grade = s.grade,
         section = s.section,
         status = $3,
         remarks = $4,
         updated_at = CURRENT_TIMESTAMP
       FROM students s
       WHERE
         ar.id = $5::bigint
         AND LOWER(s.student_id) = LOWER($2)
       RETURNING ${returningColumns}`,
      [
        attendance.date,
        attendance.studentId,
        attendance.status,
        attendance.remarks,
        id,
      ],
    )

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Attendance record or selected student was not found.',
      })
    }

    return res.status(200).json({
      success: true,
      message: 'Attendance updated successfully.',
      record: result.rows[0],
    })
  } catch (error) {
    const dbError = error as { code?: string }

    if (dbError.code === '23505') {
      return res.status(409).json({
        success: false,
        message: 'Attendance has already been recorded for this student on this date.',
      })
    }

    console.error('Update attendance error:', error)

    return res.status(500).json({
      success: false,
      message: 'Unable to update attendance.',
    })
  }
})

// DELETE /api/attendance/:id
// Permanently delete an attendance record.
router.delete('/:id', async (req, res) => {
  try {
    const id = req.params.id

    if (!isValidId(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid attendance record ID.',
      })
    }

    const result = await pool.query(
      `DELETE FROM attendance_records
       WHERE id = $1::bigint
       RETURNING id`,
      [id],
    )

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Attendance record not found.',
      })
    }

    return res.status(200).json({
      success: true,
      message: 'Attendance record deleted successfully.',
    })
  } catch (error) {
    console.error('Delete attendance error:', error)

    return res.status(500).json({
      success: false,
      message: 'Unable to delete attendance record.',
    })
  }
})

export default router
