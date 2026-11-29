import { Router } from 'express'
import { z } from 'zod'
import { pool } from '../config/database'
import { authenticate } from '../middleware/auth.middleware'
import { requireRole } from '../middleware/authorize.middleware'
import { crudRouter, f, validId } from '../lib/crud'
import { audit } from '../lib/audit'

const router = Router()

router.use(
  '/applications',
  crudRouter({
    table: 'admissions',
    entity: 'application',
    orderBy: 't.created_at DESC',
    searchColumns: ['applicant_name', 'guardian_name', 'guardian_phone', 'grade_applied'],
    readRoles: ['school_admin', 'registrar'],
    writeRoles: ['school_admin', 'registrar'],
    fields: [
      f.text('applicantName', 'applicant_name', 150),
      f.choice('gender', 'gender', ['Male', 'Female']),
      f.date('birthDate', 'birth_date', true),
      f.text('gradeApplied', 'grade_applied', 30),
      f.text('guardianName', 'guardian_name', 150),
      f.text('guardianPhone', 'guardian_phone', 30),
      f.text('email', 'email', 255, true),
      // Enrolled is set only by the Enroll action, which creates the student.
      f.choice('status', 'status', ['Applied', 'Interview', 'Accepted', 'Rejected']),
      f.num('entranceScore', 'entrance_score', { min: 0, max: 100000, optional: true }),
      f.date('interviewDate', 'interview_date', true),
      f.text('notes', 'notes', 500, true),
    ],
    extraSelect: [`t.student_id AS "studentId"`],
    rowGuard: (_res, row) =>
      row.status === 'Enrolled'
        ? 'An enrolled applicant is now a student. Edit the student record instead.'
        : null,
  }),
)

router.use(authenticate, requireRole('school_admin', 'registrar'))

// GET /api/admissions/pipeline: applicants per stage and seats per grade.
router.get('/pipeline', async (req, res) => {
  const year = typeof req.query.academicYear === 'string' ? req.query.academicYear : null

  try {
    const [stages, seats] = await Promise.all([
      pool.query(`SELECT status, COUNT(*)::int AS count FROM admissions GROUP BY status`),
      pool.query(
        `SELECT c.grade,
                SUM(c.capacity)::int AS capacity,
                (SELECT COUNT(*)::int FROM students s
                  WHERE s.grade = c.grade AND s.status = 'Active') AS students,
                (SELECT COUNT(*)::int FROM admissions a
                  WHERE a.grade_applied = c.grade AND a.status = 'Accepted') AS accepted
         FROM classes c
         WHERE ($1::text IS NULL OR c.academic_year = $1)
         GROUP BY c.grade ORDER BY c.grade`,
        [year],
      ),
    ])

    return res.status(200).json({
      success: true,
      stages: stages.rows,
      seats: seats.rows.map((row) => ({
        grade: row.grade as string,
        capacity: row.capacity as number,
        students: row.students as number,
        accepted: row.accepted as number,
        left: Math.max(row.capacity - row.students - row.accepted, 0),
      })),
    })
  } catch (error) {
    console.error('Pipeline error:', error)

    return res.status(500).json({ success: false, message: 'Unable to load admissions.' })
  }
})

const enrollSchema = z.object({
  studentId: z.string().trim().min(1).max(30),
  section: z.string().trim().min(1).max(30),
  admissionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
})

// POST /api/admissions/applications/:id/enroll
// Turns an accepted applicant into a registered student.
router.post('/applications/:id/enroll', async (req, res) => {
  const id = String(req.params.id)
  const parsed = enrollSchema.safeParse(req.body)

  if (!validId(id) || !parsed.success) {
    return res.status(400).json({
      success: false,
      message: 'Provide the new student ID, the section and the admission date.',
    })
  }

  const client = await pool.connect()

  try {
    await client.query('BEGIN')

    const found = await client.query(
      `SELECT * FROM admissions WHERE id = $1::bigint FOR UPDATE`,
      [id],
    )

    if (found.rows.length === 0) {
      await client.query('ROLLBACK')

      return res.status(404).json({ success: false, message: 'Application not found.' })
    }

    const applicant = found.rows[0]

    if (applicant.status !== 'Accepted') {
      await client.query('ROLLBACK')

      return res.status(409).json({
        success: false,
        message: 'Only an accepted applicant can be enrolled.',
      })
    }

    await client.query(
      `INSERT INTO students (student_id, full_name, gender, grade, section, admission_date,
                             guardian_name, guardian_phone, status, created_by)
       VALUES ($1, $2, $3, $4, $5, $6::date, $7, $8, 'Active', $9)`,
      [
        parsed.data.studentId, applicant.applicant_name, applicant.gender,
        applicant.grade_applied, parsed.data.section, parsed.data.admissionDate,
        applicant.guardian_name, applicant.guardian_phone, res.locals.authUser.id,
      ],
    )

    await client.query(
      `UPDATE admissions SET status = 'Enrolled', student_id = $2, updated_at = CURRENT_TIMESTAMP
       WHERE id = $1::bigint`,
      [id, parsed.data.studentId],
    )

    await client.query('COMMIT')

    audit(res, 'action', 'admission', id, { enrolledAs: parsed.data.studentId })

    return res.status(200).json({ success: true, studentId: parsed.data.studentId })
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)

    if ((error as { code?: string }).code === '23505') {
      return res.status(409).json({
        success: false,
        message: 'A student with this ID already exists. Choose another ID.',
      })
    }

    console.error('Enroll error:', error)

    return res.status(500).json({ success: false, message: 'Unable to enroll the applicant.' })
  } finally {
    client.release()
  }
})

export default router
