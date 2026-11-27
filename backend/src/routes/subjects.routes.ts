
import { Router } from 'express'
import { z } from 'zod'
import { pool } from '../config/database'
import { authenticate } from '../middleware/auth.middleware'
import { requireRoleForWrites } from '../middleware/authorize.middleware'

const router = Router()

// Require authentication for every subject endpoint.
router.use(authenticate, requireRoleForWrites('school_admin', 'registrar'))

const subjectSchema = z.object({
  name: z.string().trim().min(1).max(150),

  code: z.string()
    .trim()
    .min(1)
    .max(30)
    .transform(value => value.toUpperCase()),

  category: z.enum([
    'Core',
    'Elective',
    'Practical',
    'Religious',
    'Other',
  ]),

  grades: z.array(
    z.string().trim().min(1).max(30),
  )
    .min(1)
    .max(20)
    .transform(grades => [...new Set(grades)]),

  teacher: z.string().trim().max(150).default(''),

  description: z.string().trim().max(3000).default(''),

  status: z.enum(['Active', 'Inactive']),
})

const updateSubjectSchema = subjectSchema

// Convert BIGINT IDs to strings to avoid JavaScript integer precision issues.
const returningColumns = `
  id::text AS id,
  name,
  code,
  category,
  grades,
  teacher,
  description,
  status
`

function isValidId(id: string) {
  return /^\d+$/.test(id) && BigInt(id) > 0n
}

// GET /api/subjects
// Retrieve subjects with optional search and status filtering.
router.get('/', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT ${returningColumns}
       FROM subjects
       WHERE
         (
           $1::text IS NULL
           OR name ILIKE '%' || $1 || '%'
           OR code ILIKE '%' || $1 || '%'
           OR teacher ILIKE '%' || $1 || '%'
           OR category ILIKE '%' || $1 || '%'
           OR array_to_string(grades, ', ') ILIKE '%' || $1 || '%'
         )
         AND ($2::text IS NULL OR status = $2)
       ORDER BY created_at DESC`,
      [
        typeof req.query.search === 'string'
          ? req.query.search.trim() || null
          : null,

        typeof req.query.status === 'string' &&
        req.query.status !== 'All'
          ? req.query.status
          : null,
      ],
    )

    return res.status(200).json({
      success: true,
      count: result.rows.length,
      subjects: result.rows,
    })
  } catch (error) {
    console.error('Get subjects error:', error)

    return res.status(500).json({
      success: false,
      message: 'Unable to retrieve subjects.',
    })
  }
})

// POST /api/subjects
// Register a new subject.
router.post('/', async (req, res) => {
  try {
    const validation = subjectSchema.safeParse(req.body)

    if (!validation.success) {
      return res.status(400).json({
        success: false,
        message: 'Please provide valid subject information.',
        errors: validation.error.flatten().fieldErrors,
      })
    }

    const subject = validation.data

    const result = await pool.query(
      `INSERT INTO subjects (
         name,
         code,
         category,
         grades,
         teacher,
         description,
         status,
         created_by
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING ${returningColumns}`,
      [
        subject.name,
        subject.code,
        subject.category,
        subject.grades,
        subject.teacher,
        subject.description,
        subject.status,
        res.locals.authUser.id,
      ],
    )

    return res.status(201).json({
      success: true,
      message: 'Subject registered successfully.',
      subject: result.rows[0],
    })
  } catch (error) {
    const dbError = error as { code?: string }

    if (dbError.code === '23505') {
      return res.status(409).json({
        success: false,
        message: 'A subject with this code already exists.',
      })
    }

    console.error('Create subject error:', error)

    return res.status(500).json({
      success: false,
      message: 'Unable to register subject.',
    })
  }
})

// PUT /api/subjects/:id
// Update an existing subject.
router.put('/:id', async (req, res) => {
  try {
    const id = req.params.id

    if (!isValidId(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid subject ID.',
      })
    }

    const validation = updateSubjectSchema.safeParse(req.body)

    if (!validation.success) {
      return res.status(400).json({
        success: false,
        message: 'Please provide valid subject information.',
        errors: validation.error.flatten().fieldErrors,
      })
    }

    const subject = validation.data

    const result = await pool.query(
      `UPDATE subjects
       SET
         name = $1,
         code = $2,
         category = $3,
         grades = $4,
         teacher = $5,
         description = $6,
         status = $7,
         updated_at = CURRENT_TIMESTAMP
       WHERE id = $8::bigint
       RETURNING ${returningColumns}`,
      [
        subject.name,
        subject.code,
        subject.category,
        subject.grades,
        subject.teacher,
        subject.description,
        subject.status,
        id,
      ],
    )

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Subject not found.',
      })
    }

    return res.status(200).json({
      success: true,
      message: 'Subject updated successfully.',
      subject: result.rows[0],
    })
  } catch (error) {
    const dbError = error as { code?: string }

    if (dbError.code === '23505') {
      return res.status(409).json({
        success: false,
        message: 'A subject with this code already exists.',
      })
    }

    console.error('Update subject error:', error)

    return res.status(500).json({
      success: false,
      message: 'Unable to update subject.',
    })
  }
})

// DELETE /api/subjects/:id
// Permanently delete a subject.
router.delete('/:id', async (req, res) => {
  try {
    const id = req.params.id

    if (!isValidId(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid subject ID.',
      })
    }

    const result = await pool.query(
      `DELETE FROM subjects
       WHERE id = $1::bigint
       RETURNING id::text AS id`,
      [id],
    )

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Subject not found.',
      })
    }

    return res.status(200).json({
      success: true,
      message: 'Subject deleted successfully.',
    })
  } catch (error) {
    const dbError = error as { code?: string }

    if (dbError.code === '23503') {
      return res.status(409).json({
        success: false,
        message: 'This subject is used by assessments and cannot be deleted.',
      })
    }

    console.error('Delete subject error:', error)

    return res.status(500).json({
      success: false,
      message: 'Unable to delete subject.',
    })
  }
})

export default router
