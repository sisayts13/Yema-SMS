
import { Router } from 'express'
import { z } from 'zod'
import { pool } from '../config/database'
import { authenticate } from '../middleware/auth.middleware'
import { requireRoleForWrites } from '../middleware/authorize.middleware'

const router = Router()

// Authentication required for every assessment endpoint.
router.use(authenticate, requireRoleForWrites('school_admin', 'teacher'))

const validDate = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(value => {
    const date = new Date(`${value}T00:00:00.000Z`)
    return !Number.isNaN(date.getTime()) &&
      date.toISOString().slice(0, 10) === value
  }, 'Please provide a valid assessment date.')

const assessmentSchema = z.object({
  title: z.string().trim().min(1).max(150),
  type: z.enum([
    'Quiz',
    'Test',
    'Assignment',
    'Midterm',
    'Final Exam',
    'Project',
    'Practical',
  ]),
  academicYear: z.string().trim().min(1).max(20),
  term: z.enum([
    'Term 1',
    'Term 2',
    'Term 3',
    'Semester 1',
    'Semester 2',
  ]),
  grade: z.string().trim().min(1).max(30),
  subjectId: z.string().regex(/^\d+$/),
  date: validDate,
  maxMarks: z.number().positive().max(999999.99),
  passMark: z.number().min(0).max(999999.99),
}).refine(data => data.passMark <= data.maxMarks, {
  message: 'Pass mark cannot exceed maximum marks.',
  path: ['passMark'],
})

const resultSchema = z.object({
  assessmentId: z.string().regex(/^\d+$/),
  studentId: z.string().trim().min(1).max(30),
  marks: z.number().min(0).max(999999.99),
})

function isValidId(id: string) {
  return /^\d+$/.test(id) &&
    BigInt(id) > 0n &&
    BigInt(id) <= 9223372036854775807n
}

// Standard assessment output fields.
const assessmentColumns = `
  a.id::text AS id,
  a.title,
  a.assessment_type AS type,
  a.academic_year AS "academicYear",
  a.term,
  a.grade,
  s.id::text AS "subjectId",
  s.name AS subject,
  TO_CHAR(a.assessment_date, 'YYYY-MM-DD') AS date,
  a.max_marks::float8 AS "maxMarks",
  a.pass_mark::float8 AS "passMark"
`

// Standard result output fields.
const resultColumns = `
  id::text AS id,
  assessment_id::text AS "assessmentId",
  student_id AS "studentId",
  student_name AS "studentName",
  marks::float8 AS marks
`

// GET /api/assessments/students
// Retrieve registered students for the selected assessment grade.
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
         ($1::text IS NULL OR grade = $1)
         AND (
           $2::text IS NULL
           OR student_id ILIKE '%' || $2 || '%'
           OR full_name ILIKE '%' || $2 || '%'
         )
       ORDER BY full_name`,
      [
        typeof req.query.grade === 'string' &&
        req.query.grade !== 'All'
          ? req.query.grade
          : null,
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
    console.error('Get assessment students error:', error)

    return res.status(500).json({
      success: false,
      message: 'Unable to retrieve students.',
    })
  }
})

// GET /api/assessments/results
// Retrieve student results.
router.get('/results', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT
         ${resultColumns}
       FROM assessment_results
       WHERE
         ($1::bigint IS NULL OR assessment_id = $1::bigint)
         AND (
           $2::text IS NULL
           OR student_id ILIKE '%' || $2 || '%'
           OR student_name ILIKE '%' || $2 || '%'
         )
       ORDER BY created_at DESC`,
      [
        typeof req.query.assessmentId === 'string' &&
        /^\d+$/.test(req.query.assessmentId)
          ? req.query.assessmentId
          : null,
        typeof req.query.search === 'string'
          ? req.query.search.trim() || null
          : null,
      ],
    )

    return res.status(200).json({
      success: true,
      count: result.rows.length,
      results: result.rows,
    })
  } catch (error) {
    console.error('Get assessment results error:', error)

    return res.status(500).json({
      success: false,
      message: 'Unable to retrieve assessment results.',
    })
  }
})

// POST /api/assessments/results
// Record marks for an existing assessment and registered student.
router.post('/results', async (req, res) => {
  try {
    const validation = resultSchema.safeParse(req.body)

    if (!validation.success) {
      return res.status(400).json({
        success: false,
        message: 'Please provide valid student result information.',
        errors: validation.error.flatten().fieldErrors,
      })
    }

    const resultData = validation.data

    if (!isValidId(resultData.assessmentId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid assessment ID.',
      })
    }

    // Verify assessment and student, and obtain authoritative student details.
    const context = await pool.query(
      `SELECT
         a.id,
         a.grade AS "assessmentGrade",
         a.max_marks::float8 AS "maxMarks",
         s.student_id AS "studentId",
         s.full_name AS "studentName",
         s.grade AS "studentGrade"
       FROM assessments a
       JOIN students s
         ON LOWER(s.student_id) = LOWER($2)
       WHERE a.id = $1::bigint`,
      [resultData.assessmentId, resultData.studentId],
    )

    if (context.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Assessment or student not found.',
      })
    }

    const selected = context.rows[0]

    if (selected.assessmentGrade !== selected.studentGrade) {
      return res.status(400).json({
        success: false,
        message: 'The selected student does not belong to the assessment grade.',
      })
    }

    if (resultData.marks > selected.maxMarks) {
      return res.status(400).json({
        success: false,
        message: `Marks cannot exceed ${selected.maxMarks}.`,
      })
    }

    const inserted = await pool.query(
      `INSERT INTO assessment_results (
         assessment_id,
         student_id,
         student_name,
         marks,
         created_by
       )
       VALUES ($1, $2, $3, $4, $5)
       RETURNING ${resultColumns}`,
      [
        resultData.assessmentId,
        selected.studentId,
        selected.studentName,
        resultData.marks,
        res.locals.authUser.id,
      ],
    )

    return res.status(201).json({
      success: true,
      message: 'Student result recorded successfully.',
      result: inserted.rows[0],
    })
  } catch (error) {
    const dbError = error as { code?: string }

    if (dbError.code === '23505') {
      return res.status(409).json({
        success: false,
        message: 'A result for this student has already been entered for this assessment.',
      })
    }

    console.error('Create assessment result error:', error)

    return res.status(500).json({
      success: false,
      message: 'Unable to record student result.',
    })
  }
})

// PUT /api/assessments/results/:id
// Update an existing student result.
router.put('/results/:id', async (req, res) => {
  try {
    const id = req.params.id

    if (!isValidId(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid result ID.',
      })
    }

    const validation = resultSchema.safeParse(req.body)

    if (!validation.success) {
      return res.status(400).json({
        success: false,
        message: 'Please provide valid result information.',
        errors: validation.error.flatten().fieldErrors,
      })
    }

    const resultData = validation.data

    if (!isValidId(resultData.assessmentId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid assessment ID.',
      })
    }

    const context = await pool.query(
      `SELECT
         a.id,
         a.grade AS "assessmentGrade",
         a.max_marks::float8 AS "maxMarks",
         s.student_id AS "studentId",
         s.full_name AS "studentName",
         s.grade AS "studentGrade"
       FROM assessments a
       JOIN students s
         ON LOWER(s.student_id) = LOWER($2)
       WHERE a.id = $1::bigint`,
      [resultData.assessmentId, resultData.studentId],
    )

    if (context.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Assessment or student not found.',
      })
    }

    const selected = context.rows[0]

    if (selected.assessmentGrade !== selected.studentGrade) {
      return res.status(400).json({
        success: false,
        message: 'The selected student does not belong to the assessment grade.',
      })
    }

    if (resultData.marks > selected.maxMarks) {
      return res.status(400).json({
        success: false,
        message: `Marks cannot exceed ${selected.maxMarks}.`,
      })
    }

    const updated = await pool.query(
      `UPDATE assessment_results
       SET
         assessment_id = $1,
         student_id = $2,
         student_name = $3,
         marks = $4,
         updated_at = CURRENT_TIMESTAMP
       WHERE id = $5::bigint
       RETURNING ${resultColumns}`,
      [
        resultData.assessmentId,
        selected.studentId,
        selected.studentName,
        resultData.marks,
        id,
      ],
    )

    if (updated.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Student result not found.',
      })
    }

    return res.status(200).json({
      success: true,
      message: 'Student result updated successfully.',
      result: updated.rows[0],
    })
  } catch (error) {
    const dbError = error as { code?: string }

    if (dbError.code === '23505') {
      return res.status(409).json({
        success: false,
        message: 'A result for this student already exists for this assessment.',
      })
    }

    console.error('Update assessment result error:', error)

    return res.status(500).json({
      success: false,
      message: 'Unable to update student result.',
    })
  }
})

// DELETE /api/assessments/results/:id
// Delete a student result.
router.delete('/results/:id', async (req, res) => {
  try {
    const id = req.params.id

    if (!isValidId(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid result ID.',
      })
    }

    const result = await pool.query(
      `DELETE FROM assessment_results
       WHERE id = $1::bigint
       RETURNING id`,
      [id],
    )

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Student result not found.',
      })
    }

    return res.status(200).json({
      success: true,
      message: 'Student result deleted successfully.',
    })
  } catch (error) {
    console.error('Delete assessment result error:', error)

    return res.status(500).json({
      success: false,
      message: 'Unable to delete student result.',
    })
  }
})

// GET /api/assessments
// Retrieve assessment definitions with their subject names.
router.get('/', async (_req, res) => {
  try {
    const result = await pool.query(
      `SELECT ${assessmentColumns}
       FROM assessments a
       JOIN subjects s ON s.id = a.subject_id
       ORDER BY a.assessment_date DESC, a.created_at DESC`,
    )

    return res.status(200).json({
      success: true,
      count: result.rows.length,
      assessments: result.rows,
    })
  } catch (error) {
    console.error('Get assessments error:', error)

    return res.status(500).json({
      success: false,
      message: 'Unable to retrieve assessments.',
    })
  }
})

// POST /api/assessments
// Create an assessment.
router.post('/', async (req, res) => {
  try {
    const validation = assessmentSchema.safeParse(req.body)

    if (!validation.success) {
      return res.status(400).json({
        success: false,
        message: 'Please provide valid assessment information.',
        errors: validation.error.flatten().fieldErrors,
      })
    }

    const assessment = validation.data

    if (!isValidId(assessment.subjectId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid subject ID.',
      })
    }

    // Ensure the selected subject is applicable to the selected grade.
    const subjectCheck = await pool.query(
      `SELECT id
       FROM subjects
       WHERE id = $1::bigint
         AND $2 = ANY(grades)`,
      [assessment.subjectId, assessment.grade],
    )

    if (subjectCheck.rows.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'The selected subject is not registered for this grade.',
      })
    }

    const result = await pool.query(
      `WITH inserted AS (
         INSERT INTO assessments (
           title,
           assessment_type,
           academic_year,
           term,
           grade,
           subject_id,
           assessment_date,
           max_marks,
           pass_mark,
           created_by
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING *
       )
       SELECT
         inserted.id::text AS id,
         inserted.title,
         inserted.assessment_type AS type,
         inserted.academic_year AS "academicYear",
         inserted.term,
         inserted.grade,
         s.id::text AS "subjectId",
         s.name AS subject,
         TO_CHAR(inserted.assessment_date, 'YYYY-MM-DD') AS date,
         inserted.max_marks::float8 AS "maxMarks",
         inserted.pass_mark::float8 AS "passMark"
       FROM inserted
       JOIN subjects s ON s.id = inserted.subject_id`,
      [
        assessment.title,
        assessment.type,
        assessment.academicYear,
        assessment.term,
        assessment.grade,
        assessment.subjectId,
        assessment.date,
        assessment.maxMarks,
        assessment.passMark,
        res.locals.authUser.id,
      ],
    )

    return res.status(201).json({
      success: true,
      message: 'Assessment created successfully.',
      assessment: result.rows[0],
    })
  } catch (error) {
    const dbError = error as { code?: string }

    if (dbError.code === '23505') {
      return res.status(409).json({
        success: false,
        message: 'An assessment with this title already exists for this grade, subject, term, and academic year.',
      })
    }

    console.error('Create assessment error:', error)

    return res.status(500).json({
      success: false,
      message: 'Unable to create assessment.',
    })
  }
})

// PUT /api/assessments/:id
// Update an assessment definition.
router.put('/:id', async (req, res) => {
  try {
    const id = req.params.id

    if (!isValidId(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid assessment ID.',
      })
    }

    const validation = assessmentSchema.safeParse(req.body)

    if (!validation.success) {
      return res.status(400).json({
        success: false,
        message: 'Please provide valid assessment information.',
        errors: validation.error.flatten().fieldErrors,
      })
    }

    const assessment = validation.data

    if (!isValidId(assessment.subjectId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid subject ID.',
      })
    }

    const subjectCheck = await pool.query(
      `SELECT id
       FROM subjects
       WHERE id = $1::bigint
         AND $2 = ANY(grades)`,
      [assessment.subjectId, assessment.grade],
    )

    if (subjectCheck.rows.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'The selected subject is not registered for this grade.',
      })
    }

    // Do not reduce maximum marks below any already-recorded result.
    const maximumResult = await pool.query(
      `SELECT MAX(marks) AS highest_marks
       FROM assessment_results
       WHERE assessment_id = $1::bigint`,
      [id],
    )

    if (
      maximumResult.rows[0].highest_marks !== null &&
      Number(maximumResult.rows[0].highest_marks) > assessment.maxMarks
    ) {
      return res.status(400).json({
        success: false,
        message: 'Maximum marks cannot be lower than an already-recorded student mark.',
      })
    }

    const result = await pool.query(
      `UPDATE assessments
       SET
         title = $1,
         assessment_type = $2,
         academic_year = $3,
         term = $4,
         grade = $5,
         subject_id = $6,
         assessment_date = $7,
         max_marks = $8,
         pass_mark = $9,
         updated_at = CURRENT_TIMESTAMP
       WHERE id = $10::bigint
       RETURNING id`,
      [
        assessment.title,
        assessment.type,
        assessment.academicYear,
        assessment.term,
        assessment.grade,
        assessment.subjectId,
        assessment.date,
        assessment.maxMarks,
        assessment.passMark,
        id,
      ],
    )

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Assessment not found.',
      })
    }

    const updated = await pool.query(
      `SELECT ${assessmentColumns}
       FROM assessments a
       JOIN subjects s ON s.id = a.subject_id
       WHERE a.id = $1::bigint`,
      [id],
    )

    return res.status(200).json({
      success: true,
      message: 'Assessment updated successfully.',
      assessment: updated.rows[0],
    })
  } catch (error) {
    const dbError = error as { code?: string }

    if (dbError.code === '23505') {
      return res.status(409).json({
        success: false,
        message: 'An assessment with this title already exists for this grade, subject, term, and academic year.',
      })
    }

    console.error('Update assessment error:', error)

    return res.status(500).json({
      success: false,
      message: 'Unable to update assessment.',
    })
  }
})

// DELETE /api/assessments/:id
// Delete an assessment only when it has no recorded results.
router.delete('/:id', async (req, res) => {
  try {
    const id = req.params.id

    if (!isValidId(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid assessment ID.',
      })
    }

    const result = await pool.query(
      `DELETE FROM assessments
       WHERE id = $1::bigint
       RETURNING id`,
      [id],
    )

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Assessment not found.',
      })
    }

    return res.status(200).json({
      success: true,
      message: 'Assessment deleted successfully.',
    })
  } catch (error) {
    const dbError = error as { code?: string }

    if (dbError.code === '23503') {
      return res.status(409).json({
        success: false,
        message: 'This assessment has recorded student results and cannot be deleted.',
      })
    }

    console.error('Delete assessment error:', error)

    return res.status(500).json({
      success: false,
      message: 'Unable to delete assessment.',
    })
  }
})

export default router
