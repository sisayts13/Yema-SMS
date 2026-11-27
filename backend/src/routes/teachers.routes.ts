
import { Router } from 'express'
import { z } from 'zod'
import { pool } from '../config/database'
import { authenticate } from '../middleware/auth.middleware'
import { requireRoleForWrites } from '../middleware/authorize.middleware'

const router = Router()

// Require authentication for every teacher endpoint.
router.use(authenticate, requireRoleForWrites('school_admin', 'registrar'))

const teacherSchema = z.object({
  teacherId: z.string().trim().min(1).max(30),
  fullName: z.string().trim().min(1).max(150),
  gender: z.string().trim().min(1).max(30),
  phone: z.string().trim().min(1).max(30),
  email: z.string()
    .trim()
    .max(255)
    .refine(
      (value) => value === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value),
      'Please provide a valid email address.',
    ),
  qualification: z.string().trim().min(1).max(150),
  specialization: z.string().trim().min(1).max(150),
  subjects: z.string().trim().min(1).max(2000),
  grades: z.string().trim().min(1).max(1000),
  employmentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  status: z.enum(['Active', 'On Leave', 'Resigned']),
})

const updateTeacherSchema = teacherSchema.omit({
  teacherId: true,
})

const returningColumns = `
  teacher_id AS id,
  full_name AS name,
  gender,
  phone,
  email,
  qualification,
  specialization,
  subjects,
  grades,
  TO_CHAR(employment_date, 'YYYY-MM-DD') AS "employmentDate",
  status
`

// GET /api/teachers
// List teachers with optional search and status filter.
router.get('/', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT ${returningColumns}
       FROM teachers
       WHERE
         (
           $1::text IS NULL
           OR teacher_id ILIKE '%' || $1 || '%'
           OR full_name ILIKE '%' || $1 || '%'
           OR subjects ILIKE '%' || $1 || '%'
           OR specialization ILIKE '%' || $1 || '%'
           OR phone ILIKE '%' || $1 || '%'
         )
         AND ($2::text IS NULL OR status = $2)
       ORDER BY created_at DESC`,
      [
        typeof req.query.search === 'string'
          ? req.query.search.trim() || null
          : null,
        typeof req.query.status === 'string' && req.query.status !== 'All'
          ? req.query.status
          : null,
      ],
    )

    return res.status(200).json({
      success: true,
      count: result.rows.length,
      teachers: result.rows,
    })
  } catch (error) {
    console.error('Get teachers error:', error)

    return res.status(500).json({
      success: false,
      message: 'Unable to retrieve teachers.',
    })
  }
})

// POST /api/teachers
// Register a new teacher.
router.post('/', async (req, res) => {
  try {
    const validation = teacherSchema.safeParse(req.body)

    if (!validation.success) {
      return res.status(400).json({
        success: false,
        message: 'Please provide valid teacher information.',
        errors: validation.error.flatten().fieldErrors,
      })
    }

    const teacher = validation.data

    const result = await pool.query(
      `INSERT INTO teachers (
         teacher_id,
         full_name,
         gender,
         phone,
         email,
         qualification,
         specialization,
         subjects,
         grades,
         employment_date,
         status,
         created_by
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       RETURNING ${returningColumns}`,
      [
        teacher.teacherId,
        teacher.fullName,
        teacher.gender,
        teacher.phone,
        teacher.email,
        teacher.qualification,
        teacher.specialization,
        teacher.subjects,
        teacher.grades,
        teacher.employmentDate,
        teacher.status,
        res.locals.authUser.id,
      ],
    )

    return res.status(201).json({
      success: true,
      message: 'Teacher registered successfully.',
      teacher: result.rows[0],
    })
  } catch (error) {
    const dbError = error as { code?: string }

    if (dbError.code === '23505') {
      return res.status(409).json({
        success: false,
        message: 'This Teacher ID already exists.',
      })
    }

    console.error('Create teacher error:', error)

    return res.status(500).json({
      success: false,
      message: 'Unable to register teacher.',
    })
  }
})

// PUT /api/teachers/:id
// Update an existing teacher. Teacher ID remains unchanged.
router.put('/:id', async (req, res) => {
  try {
    const validation = updateTeacherSchema.safeParse(req.body)

    if (!validation.success) {
      return res.status(400).json({
        success: false,
        message: 'Please provide valid teacher information.',
        errors: validation.error.flatten().fieldErrors,
      })
    }

    const teacher = validation.data

    const result = await pool.query(
      `UPDATE teachers
       SET
         full_name = $1,
         gender = $2,
         phone = $3,
         email = $4,
         qualification = $5,
         specialization = $6,
         subjects = $7,
         grades = $8,
         employment_date = $9,
         status = $10,
         updated_at = CURRENT_TIMESTAMP
       WHERE LOWER(teacher_id) = LOWER($11)
       RETURNING ${returningColumns}`,
      [
        teacher.fullName,
        teacher.gender,
        teacher.phone,
        teacher.email,
        teacher.qualification,
        teacher.specialization,
        teacher.subjects,
        teacher.grades,
        teacher.employmentDate,
        teacher.status,
        req.params.id,
      ],
    )

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Teacher not found.',
      })
    }

    return res.status(200).json({
      success: true,
      message: 'Teacher updated successfully.',
      teacher: result.rows[0],
    })
  } catch (error) {
    console.error('Update teacher error:', error)

    return res.status(500).json({
      success: false,
      message: 'Unable to update teacher.',
    })
  }
})

// DELETE /api/teachers/:id
// Permanently delete a teacher.
router.delete('/:id', async (req, res) => {
  try {
    const result = await pool.query(
      `DELETE FROM teachers
       WHERE LOWER(teacher_id) = LOWER($1)
       RETURNING teacher_id`,
      [req.params.id],
    )

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Teacher not found.',
      })
    }

    return res.status(200).json({
      success: true,
      message: 'Teacher deleted successfully.',
    })
  } catch (error) {
    console.error('Delete teacher error:', error)

    return res.status(500).json({
      success: false,
      message: 'Unable to delete teacher.',
    })
  }
})

export default router
