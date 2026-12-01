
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
const opt = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : null))

const optDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .optional()
  .or(z.literal(''))
  .transform((v) => (v ? v : null))

// Photo is a small JPEG/PNG data URL resized by the browser (about 250 KB max).
const optPhoto = z
  .string()
  .max(350_000)
  .regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/)
  .optional()
  .or(z.literal(''))
  .transform((v) => (v ? v : null))

// Older clients send one `fullName`; split it so first/father names are always set.
const withNames = (input: unknown) => {
  if (!input || typeof input !== 'object') return input

  const body = { ...(input as Record<string, unknown>) }

  if (!body.firstName && typeof body.fullName === 'string' && body.fullName.trim()) {
    const [first, father, ...rest] = body.fullName.trim().split(/\s+/)

    body.firstName = first
    body.fatherName = body.fatherName || father || first
    body.grandfatherName = body.grandfatherName || rest.join(' ')
  }

  return body
}

const studentObject = z.object({
  studentId: z.string().trim().min(1).max(30),
  firstName: z.string().trim().min(1).max(80),
  fatherName: z.string().trim().min(1).max(80),
  grandfatherName: opt(80),
  schoolYear: opt(20),
  dateOfBirth: optDate,
  placeOfBirth: opt(120),
  enrollmentType: z.enum(['New', 'Transfer']).optional(),
  previousSchool: opt(150),
  guardianRelationship: opt(60),
  guardianAltPhone: opt(30),
  guardianEmail: z.string().trim().email().max(150).optional().or(z.literal('')).transform((v) => (v ? v : null)),
  guardianOccupation: opt(100),
  guardianFaydaNo: opt(40),
  region: opt(80),
  city: opt(80),
  subCity: opt(80),
  woreda: opt(40),
  houseNo: opt(40),
  fullAddress: opt(250),
  emergencyName: opt(150),
  emergencyRelationship: opt(60),
  emergencyPhone: opt(30),
  emergencyAltPhone: opt(30),
  medicalNotes: opt(2000),
  specialNeeds: opt(2000),
  transportRequired: z.boolean().optional().default(false),
  otherNotes: opt(2000),
  photo: optPhoto,
  receivedBy: opt(120),
  verifiedBy: opt(120),
  remarks: opt(2000),
  formDate: optDate,
  gender: z.enum(['Male', 'Female']),
  grade: z.string().trim().min(1).max(30),
  section: z.string().trim().min(1).max(30),
  admissionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  guardianName: z.string().trim().min(1).max(150),
  guardianPhone: z.string().trim().min(1).max(30),
  status: z.enum(['Active', 'Transferred', 'Withdrawn']),
})

const studentSchema = z.preprocess(withNames, studentObject)

const updateStudentSchema = z.preprocess(withNames, studentObject.omit({ studentId: true }))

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

// Extra (registration form) columns: [json key, column].
const extra: Array<[string, string]> = [
  ['firstName', 'first_name'], ['fatherName', 'father_name'], ['grandfatherName', 'grandfather_name'],
  ['schoolYear', 'school_year'], ['dateOfBirth', 'date_of_birth'], ['placeOfBirth', 'place_of_birth'],
  ['enrollmentType', 'enrollment_type'], ['previousSchool', 'previous_school'],
  ['guardianRelationship', 'guardian_relationship'], ['guardianAltPhone', 'guardian_alt_phone'],
  ['guardianEmail', 'guardian_email'], ['guardianOccupation', 'guardian_occupation'],
  ['guardianFaydaNo', 'guardian_fayda_no'], ['region', 'region'], ['city', 'city'],
  ['subCity', 'sub_city'], ['woreda', 'woreda'], ['houseNo', 'house_no'], ['fullAddress', 'full_address'],
  ['emergencyName', 'emergency_name'], ['emergencyRelationship', 'emergency_relationship'],
  ['emergencyPhone', 'emergency_phone'], ['emergencyAltPhone', 'emergency_alt_phone'],
  ['medicalNotes', 'medical_notes'], ['specialNeeds', 'special_needs'],
  ['transportRequired', 'transport_required'], ['otherNotes', 'other_notes'], ['photo', 'photo'],
  ['receivedBy', 'received_by'], ['verifiedBy', 'verified_by'], ['remarks', 'remarks'],
  ['formDate', 'form_date'],
]

const detailColumns = `${returningColumns},
  guardian_name AS "guardianName",
  guardian_phone AS "guardianPhone",
  ${extra
    .map(([key, col]) =>
      col === 'date_of_birth' || col === 'form_date'
        ? `TO_CHAR(${col}, 'YYYY-MM-DD') AS "${key}"`
        : `${col} AS "${key}"`,
    )
    .join(',\n  ')}`

const fullNameOf = (s: { firstName: string; fatherName: string; grandfatherName: string | null }) =>
  [s.firstName, s.fatherName, s.grandfatherName].filter(Boolean).join(' ')

// GET /api/students/:id
// One student with every registration-form field.
router.get('/:id', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT ${detailColumns} FROM students WHERE LOWER(student_id) = LOWER($1)`,
      [String(req.params.id)],
    )

    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Student not found.' })
    }

    return res.status(200).json({ success: true, student: result.rows[0] })
  } catch (error) {
    console.error('Get student error:', error)
    return res.status(500).json({ success: false, message: 'Unable to retrieve the student.' })
  }
})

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
           OR guardian_phone ILIKE '%' || $1 || '%'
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
    const record = student as unknown as Record<string, unknown>
    const extraValues = extra.map(([key]) => record[key] ?? null)
    const baseCols = ['student_id', 'full_name', 'gender', 'grade', 'section', 'admission_date',
      'guardian_name', 'guardian_phone', 'status', 'created_by']
    const cols = [...baseCols, ...extra.map(([, col]) => col)]
    const values = [
      student.studentId, fullNameOf(student), student.gender, student.grade, student.section,
      student.admissionDate, student.guardianName, student.guardianPhone, student.status,
      res.locals.authUser.id, ...extraValues,
    ]

    const result = await pool.query(
      `INSERT INTO students (${cols.join(', ')})
       VALUES (${values.map((_, i) => `$${i + 1}`).join(', ')})
       RETURNING ${returningColumns}`,
      values,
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
    const record = student as unknown as Record<string, unknown>
    // Only form fields present in the request are changed, so partial updates keep the rest.
    const sent = req.body as Record<string, unknown>
    const present = extra.filter(([k]) => k in sent)
    const sets = ['full_name', 'gender', 'grade', 'section', 'admission_date', 'guardian_name',
      'guardian_phone', 'status', ...present.map(([, col]) => col)]
    const values = [
      fullNameOf(student), student.gender, student.grade, student.section, student.admissionDate,
      student.guardianName, student.guardianPhone, student.status,
      ...present.map(([key]) => record[key] ?? null),
    ]

    const result = await pool.query(
      `UPDATE students
       SET ${sets.map((c, i) => `${c} = $${i + 1}`).join(', ')}, updated_at = CURRENT_TIMESTAMP
       WHERE LOWER(student_id) = LOWER($${values.length + 1})
       RETURNING ${returningColumns}`,
      [...values, String(req.params.id)],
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

    // 23503: NO ACTION foreign key. 23001: RESTRICT foreign key. Both mean linked records exist.
    if (dbError.code === '23503' || dbError.code === '23001') {
      return res.status(409).json({
        success: false,
        message: 'This student has dependent records and cannot be deleted.',
      })
    }

    console.error('Delete student error:', error)

    // Report the database reason so the cause is visible on screen, not only in the log.
    const code = dbError.code ? ` (code ${dbError.code})` : ''
    const detail = error instanceof Error ? `: ${error.message}` : ''

    return res.status(500).json({
      success: false,
      message: `Unable to delete student${code}${detail}`,
    })
  }
})

export default router
