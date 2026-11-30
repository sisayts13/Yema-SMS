
import { Router } from 'express'
import { z } from 'zod'
import { pool } from '../config/database'
import { authenticate } from '../middleware/auth.middleware'
import { requireRole, requireRoleForWrites } from '../middleware/authorize.middleware'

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

const opt = (max: number) =>
  z.string().trim().max(max).optional().transform((v) => (v ? v : null))

const optDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .optional()
  .or(z.literal(''))
  .transform((v) => (v ? v : null))

const optInt = (min: number, max: number) =>
  z
    .union([z.number(), z.string()])
    .optional()
    .transform((v) => (v === undefined || v === '' ? null : Number(v)))
    .refine((v) => v === null || (Number.isInteger(v) && v >= min && v <= max), `Must be a whole number from ${min} to ${max}.`)

const optMoney = z
  .union([z.number(), z.string()])
  .optional()
  .transform((v) => (v === undefined || v === '' ? null : Number(v)))
  .refine((v) => v === null || (Number.isFinite(v) && v >= 0), 'Must be zero or more.')

const optPhoto = z
  .string()
  .max(350_000)
  .regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/)
  .optional()
  .or(z.literal(''))
  .transform((v) => (v ? v : null))

const optChoice = <T extends [string, ...string[]]>(values: T) =>
  z.enum(values).optional().or(z.literal('')).transform((v) => (v ? v : null))

// Registration-form fields (everything optional so older clients keep working).
const formSchema = z.object({
  faydaNo: opt(40),
  dateOfBirth: optDate,
  address: opt(250),
  emergencyName: opt(150),
  emergencyPhone: opt(30),
  photo: optPhoto,
  fieldOfStudy: opt(150),
  institution: opt(150),
  graduationYear: optInt(1950, 2100),
  licenseNo: opt(60),
  position: opt(100),
  employmentType: optChoice(['Permanent', 'Contract', 'Part-time', 'Probation']),
  department: opt(100),
  salary: optMoney,
  yearsExperience: optInt(0, 60),
  previousSchool: opt(150),
  previousPosition: opt(100),
  docCv: z.boolean().optional().default(false),
  docCertificates: z.boolean().optional().default(false),
  docTranscript: z.boolean().optional().default(false),
  docLicense: z.boolean().optional().default(false),
  docExperience: z.boolean().optional().default(false),
  docId: z.boolean().optional().default(false),
  bankName: opt(100),
  bankAccountNo: opt(40),
  applicantName: opt(150),
  registrationDate: optDate,
  receivedBy: opt(120),
  interviewResult: optChoice(['Pending', 'Passed', 'Failed', 'Not required']),
  documentVerification: optChoice(['Pending', 'Verified', 'Incomplete']),
  approvalStatus: optChoice(['Pending', 'Approved', 'Rejected']),
  authorizedBy: opt(150),
})

const fullSchema = teacherSchema.merge(formSchema)

const updateTeacherSchema = fullSchema.omit({
  teacherId: true,
})

// [json key, column]. Salary and bank details are visible and editable by the
// school administrator only.
const extra: Array<[string, string]> = [
  ['faydaNo', 'fayda_no'], ['dateOfBirth', 'date_of_birth'], ['address', 'address'],
  ['emergencyName', 'emergency_name'], ['emergencyPhone', 'emergency_phone'], ['photo', 'photo'],
  ['fieldOfStudy', 'field_of_study'], ['institution', 'institution'],
  ['graduationYear', 'graduation_year'], ['licenseNo', 'license_no'],
  ['position', 'position'], ['employmentType', 'employment_type'], ['department', 'department'],
  ['yearsExperience', 'years_experience'], ['previousSchool', 'previous_school'],
  ['previousPosition', 'previous_position'],
  ['docCv', 'doc_cv'], ['docCertificates', 'doc_certificates'], ['docTranscript', 'doc_transcript'],
  ['docLicense', 'doc_license'], ['docExperience', 'doc_experience'], ['docId', 'doc_id'],
  ['applicantName', 'applicant_name'], ['registrationDate', 'registration_date'],
  ['receivedBy', 'received_by'], ['interviewResult', 'interview_result'],
  ['documentVerification', 'document_verification'], ['approvalStatus', 'approval_status'],
  ['authorizedBy', 'authorized_by'],
]

const adminOnly: Array<[string, string]> = [
  ['salary', 'salary'], ['bankName', 'bank_name'], ['bankAccountNo', 'bank_account_no'],
]

const dateColumns = new Set(['date_of_birth', 'registration_date'])

const selectExtra = (isAdmin: boolean) =>
  [...extra, ...adminOnly]
    .map(([key, col]) => {
      if (!isAdmin && adminOnly.some(([, c]) => c === col)) return `NULL AS "${key}"`
      return dateColumns.has(col) ? `TO_CHAR(${col}, 'YYYY-MM-DD') AS "${key}"` : `${col} AS "${key}"`
    })
    .join(',\n  ')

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

// GET /api/teachers/:id
// One teacher with every registration-form field (administrator and registrar).
router.get('/:id', requireRole('school_admin', 'registrar'), async (req, res) => {
  try {
    const isAdmin = res.locals.authUser.role === 'school_admin'

    const result = await pool.query(
      `SELECT teacher_id AS "teacherId", full_name AS "fullName", gender, phone, email,
              qualification, specialization, subjects, grades,
              TO_CHAR(employment_date, 'YYYY-MM-DD') AS "employmentDate", status,
              ${selectExtra(isAdmin)}
       FROM teachers WHERE LOWER(teacher_id) = LOWER($1)`,
      [String(req.params.id)],
    )

    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Teacher not found.' })
    }

    return res.status(200).json({ success: true, teacher: result.rows[0] })
  } catch (error) {
    console.error('Get teacher error:', error)
    return res.status(500).json({ success: false, message: 'Unable to retrieve the teacher.' })
  }
})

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
    const validation = fullSchema.safeParse(req.body)

    if (!validation.success) {
      return res.status(400).json({
        success: false,
        message: 'Please provide valid teacher information.',
        errors: validation.error.flatten().fieldErrors,
      })
    }

    const teacher = validation.data
    const record = teacher as unknown as Record<string, unknown>
    const isAdmin = res.locals.authUser.role === 'school_admin'
    const extras = [...extra, ...(isAdmin ? adminOnly : [])]
    const cols = ['teacher_id', 'full_name', 'gender', 'phone', 'email', 'qualification', 'specialization',
      'subjects', 'grades', 'employment_date', 'status', 'created_by', ...extras.map(([, c]) => c)]
    const values = [
      teacher.teacherId, teacher.fullName, teacher.gender, teacher.phone, teacher.email,
      teacher.qualification, teacher.specialization, teacher.subjects, teacher.grades,
      teacher.employmentDate, teacher.status, res.locals.authUser.id,
      ...extras.map(([k]) => record[k] ?? null),
    ]

    const result = await pool.query(
      `INSERT INTO teachers (${cols.join(', ')})
       VALUES (${values.map((_, i) => `$${i + 1}`).join(', ')})
       RETURNING ${returningColumns}`,
      values,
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
    const record = teacher as unknown as Record<string, unknown>
    const isAdmin = res.locals.authUser.role === 'school_admin'
    // Only fields present in the request are changed, so partial updates keep the rest.
    const sent = req.body as Record<string, unknown>
    const extras = [...extra, ...(isAdmin ? adminOnly : [])].filter(([k]) => k in sent)
    const sets = ['full_name', 'gender', 'phone', 'email', 'qualification', 'specialization', 'subjects',
      'grades', 'employment_date', 'status', ...extras.map(([, c]) => c)]
    const values = [
      teacher.fullName, teacher.gender, teacher.phone, teacher.email, teacher.qualification,
      teacher.specialization, teacher.subjects, teacher.grades, teacher.employmentDate, teacher.status,
      ...extras.map(([k]) => record[k] ?? null),
    ]

    const result = await pool.query(
      `UPDATE teachers
       SET ${sets.map((c, i) => `${c} = $${i + 1}`).join(', ')}, updated_at = CURRENT_TIMESTAMP
       WHERE LOWER(teacher_id) = LOWER($${values.length + 1})
       RETURNING ${returningColumns}`,
      [...values, String(req.params.id)],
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
