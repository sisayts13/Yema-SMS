
import { Router } from 'express'
import { z } from 'zod'
import { pool } from '../config/database'
import { authenticate } from '../middleware/auth.middleware'
import { requireRoleForWrites } from '../middleware/authorize.middleware'

const router = Router()

// Require authentication for every student endpoint.
router.use(authenticate, requireRoleForWrites('school_admin', 'registrar'))

// Payment status is deliberately excluded.
// Finance and PostgreSQL triggers are its source of truth.
const studentSchema = z.object({
  studentId: z.string().trim().min(1).max(30),
  fullName: z.string().trim().min(1).max(150),
  gender: z.enum(['Male', 'Female']),
  grade: z.string().trim().min(1).max(30),
  section: z.string().trim().min(1).max(30),
  admissionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  guardianName: z.string().trim().min(1).max(150),
  guardianPhone: z.string().trim().min(1).max(30),
  status: z.enum(['Active', 'Transferred', 'Withdrawn']),
})

const updateStudentSchema = studentSchema.omit({
  studentId: true,
})

const returningColumns = `
  student_id AS id,
  full_name AS name,
  gender,
  grade,
  section,
  guardian_name AS guardian,
  guardian_phone AS phone,
  TO_CHAR(admission_date, 'YYYY-MM-DD') AS "admissionDate",
  status,
  payment_status AS "paymentStatus"
`

// GET /api/students
// List students with optional search and filters.
router.get('/', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT ${returningColumns}
       FROM students
       WHERE
         (
           $1::text IS NULL
           OR student_id ILIKE '%' || $1 || '%'
           OR full_name ILIKE '%' || $1 || '%'
           OR guardian_name ILIKE '%' || $1 || '%'
         )
         AND ($2::text IS NULL OR grade = $2)
         AND ($3::text IS NULL OR status = $3)
         AND ($4::text IS NULL OR payment_status = $4)
       ORDER BY created_at DESC`,
      [
        typeof req.query.search === 'string'
          ? req.query.search.trim() || null
          : null,
        typeof req.query.grade === 'string' && req.query.grade !== 'All'
          ? req.query.grade
          : null,
        typeof req.query.status === 'string' && req.query.status !== 'All'
          ? req.query.status
          : null,
        typeof req.query.paymentStatus === 'string' &&
        req.query.paymentStatus !== 'All'
          ? req.query.paymentStatus
          : null,
      ],
    )

    return res.status(200).json({
      success: true,
      count: result.rows.length,
      students: result.rows,
    })
  } catch (error) {
    console.error('Get students error:', error)

    return res.status(500).json({
      success: false,
      message: 'Unable to retrieve students.',
    })
  }
})

// POST /api/students
// Register a new student.
// Payment status uses the database default and is not manually supplied.
router.post('/', async (req, res) => {
  try {
    const validation = studentSchema.safeParse(req.body)

    if (!validation.success) {
      return res.status(400).json({
        success: false,
        message: 'Please provide valid student information.',
        errors: validation.error.flatten().fieldErrors,
      })
    }

    const student = validation.data

    const result = await pool.query(
      `INSERT INTO students (
         student_id,
         full_name,
         gender,
         grade,
         section,
         admission_date,
         guardian_name,
         guardian_phone,
         status,
         created_by
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING ${returningColumns}`,
      [
        student.studentId,
        student.fullName,
        student.gender,
        student.grade,
        student.section,
        student.admissionDate,
        student.guardianName,
        student.guardianPhone,
        student.status,
        res.locals.authUser.id,
      ],
    )

    return res.status(201).json({
      success: true,
      message: 'Student registered successfully.',
      student: result.rows[0],
    })
  } catch (error) {
    const dbError = error as { code?: string }

    if (dbError.code === '23505') {
      return res.status(409).json({
        success: false,
        message: 'This Student ID already exists.',
      })
    }

    console.error('Create student error:', error)

    return res.status(500).json({
      success: false,
      message: 'Unable to register student.',
    })
  }
})

// PUT /api/students/:id
// Update student information without changing payment status.
router.put('/:id', async (req, res) => {
  try {
    const validation = updateStudentSchema.safeParse(req.body)

    if (!validation.success) {
      return res.status(400).json({
        success: false,
        message: 'Please provide valid student information.',
        errors: validation.error.flatten().fieldErrors,
      })
    }

    const student = validation.data

    const result = await pool.query(
      `UPDATE students
       SET
         full_name = $1,
         gender = $2,
         grade = $3,
         section = $4,
         admission_date = $5,
         guardian_name = $6,
         guardian_phone = $7,
         status = $8,
         updated_at = CURRENT_TIMESTAMP
       WHERE LOWER(student_id) = LOWER($9)
       RETURNING ${returningColumns}`,
      [
        student.fullName,
        student.gender,
        student.grade,
        student.section,
        student.admissionDate,
        student.guardianName,
        student.guardianPhone,
        student.status,
        req.params.id,
      ],
    )

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Student not found.',
      })
    }

    return res.status(200).json({
      success: true,
      message: 'Student updated successfully.',
      student: result.rows[0],
    })
  } catch (error) {
    console.error('Update student error:', error)

    return res.status(500).json({
      success: false,
      message: 'Unable to update student.',
    })
  }
})

// DELETE /api/students/:id
// Permanently delete a student when no dependent records prevent deletion.
router.delete('/:id', async (req, res) => {
  try {
    const result = await pool.query(
      `DELETE FROM students
       WHERE LOWER(student_id) = LOWER($1)
       RETURNING student_id`,
      [req.params.id],
    )

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Student not found.',
      })
    }

    return res.status(200).json({
      success: true,
      message: 'Student deleted successfully.',
    })
  } catch (error) {
    const dbError = error as { code?: string }

    if (dbError.code === '23503') {
      return res.status(409).json({
        success: false,
        message: 'This student has dependent records and cannot be deleted.',
      })
    }

    console.error('Delete student error:', error)

    return res.status(500).json({
      success: false,
      message: 'Unable to delete student.',
    })
  }
})

export default router
