import { Router } from 'express'
import { z } from 'zod'
import { pool } from '../config/database'
import { authenticate } from '../middleware/auth.middleware'
import { crudRouter, f } from '../lib/crud'
import { audit } from '../lib/audit'
import { requireRole } from '../middleware/authorize.middleware'

const router = Router()

const grades = (value: number) => {
  if (value >= 90) return 'A+'
  if (value >= 80) return 'A'
  if (value >= 75) return 'B+'
  if (value >= 70) return 'B'
  if (value >= 60) return 'C'
  if (value >= 50) return 'D'
  return 'F'
}

// Classes: a grade and section for an academic year with a homeroom teacher.
router.use(
  '/classes',
  crudRouter({
    table: 'classes',
    entity: 'class',
    orderBy: 't.academic_year DESC, t.grade, t.section',
    searchColumns: ['grade', 'section', 'academic_year', 'room'],
    writeRoles: ['school_admin', 'registrar'],
    fields: [
      f.text('academicYear', 'academic_year', 20),
      f.text('grade', 'grade', 30),
      f.text('section', 'section', 30),
      f.ref('homeroomTeacherId', 'homeroom_teacher_id'),
      f.text('room', 'room', 50, true),
      f.int('capacity', 'capacity', { min: 1, max: 200, default: 40 }),
    ],
    extraSelect: [
      `(SELECT full_name FROM teachers WHERE teacher_id = t.homeroom_teacher_id) AS "homeroomTeacher"`,
      `(SELECT COUNT(*)::int FROM students s
         WHERE s.grade = t.grade AND s.section = t.section AND s.status = 'Active') AS "students"`,
    ],
  }),
)

// Timetable: one subject and teacher per class, day and period.
router.use(
  '/timetable',
  crudRouter({
    table: 'timetable_slots',
    entity: 'timetable slot',
    orderBy: 't.class_id, t.day_of_week, t.period',
    writeRoles: ['school_admin', 'registrar'],
    fields: [
      f.ref('classId', 'class_id', false),
      f.int('dayOfWeek', 'day_of_week', { min: 1, max: 7 }),
      f.int('period', 'period', { min: 1, max: 12 }),
      f.time('startTime', 'start_time'),
      f.time('endTime', 'end_time'),
      f.ref('subjectId', 'subject_id', false),
      f.ref('teacherId', 'teacher_id'),
    ],
    extraSelect: [
      `(SELECT name FROM subjects WHERE id = t.subject_id) AS "subject"`,
      `(SELECT full_name FROM teachers WHERE teacher_id = t.teacher_id) AS "teacher"`,
      `(SELECT grade || ' ' || section FROM classes WHERE id = t.class_id) AS "className"`,
    ],
  }),
)

const reportQuery = z.object({
  studentId: z.string().trim().min(1).max(30),
  academicYear: z.string().trim().min(1).max(20),
  term: z.enum(['Term 1', 'Term 2', 'Term 3', 'Semester 1', 'Semester 2']),
})

// GET /api/academics/report-card?studentId=&academicYear=&term=
router.get('/report-card', authenticate, async (req, res) => {
  const query = reportQuery.safeParse(req.query)

  if (!query.success) {
    return res.status(400).json({
      success: false,
      message: 'studentId, academicYear and term are required.',
    })
  }

  const { studentId, academicYear, term } = query.data

  try {
    const studentResult = await pool.query(
      `SELECT student_id, full_name, gender, grade, section
       FROM students WHERE LOWER(student_id) = LOWER($1)`,
      [studentId],
    )

    if (studentResult.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Student not found.' })
    }

    const student = studentResult.rows[0]

    // Totals per subject for the term.
    const subjectsResult = await pool.query(
      `SELECT sub.name AS subject,
              SUM(r.marks)::float8 AS marks,
              SUM(a.max_marks)::float8 AS max_marks,
              COUNT(*)::int AS assessments
       FROM assessment_results r
       JOIN assessments a ON a.id = r.assessment_id
       JOIN subjects sub ON sub.id = a.subject_id
       WHERE r.student_id = $1 AND a.academic_year = $2 AND a.term = $3
       GROUP BY sub.name
       ORDER BY sub.name`,
      [student.student_id, academicYear, term],
    )

    const subjects = subjectsResult.rows.map((row) => {
      const percentage =
        row.max_marks > 0 ? Math.round((row.marks / row.max_marks) * 1000) / 10 : 0

      return {
        subject: row.subject as string,
        marks: row.marks as number,
        maxMarks: row.max_marks as number,
        assessments: row.assessments as number,
        percentage,
        grade: grades(percentage),
      }
    })

    const totalMarks = subjects.reduce((sum, item) => sum + item.marks, 0)
    const totalMax = subjects.reduce((sum, item) => sum + item.maxMarks, 0)
    const average =
      totalMax > 0 ? Math.round((totalMarks / totalMax) * 1000) / 10 : null

    // Rank among students of the same grade with results in the same term.
    const rankResult = await pool.query(
      `SELECT r.student_id,
              SUM(r.marks) / NULLIF(SUM(a.max_marks), 0) AS ratio
       FROM assessment_results r
       JOIN assessments a ON a.id = r.assessment_id
       JOIN students s ON s.student_id = r.student_id
       WHERE a.academic_year = $1 AND a.term = $2 AND s.grade = $3
       GROUP BY r.student_id`,
      [academicYear, term, student.grade],
    )

    let position: number | null = null
    const classSize = rankResult.rows.length

    if (average !== null) {
      const mine = rankResult.rows.find((row) => row.student_id === student.student_id)
      const myRatio = Number(mine?.ratio ?? 0)

      position =
        1 +
        rankResult.rows.filter((row) => Number(row.ratio) > myRatio + 1e-9).length
    }

    // Attendance across the school year: the academic year "2026/2027"
    // starts in September of the first year, so only the term's own results
    // are used above and attendance uses all recorded days for the student.
    const attendanceResult = await pool.query(
      `SELECT COUNT(*) FILTER (WHERE status = 'Present')::int AS present,
              COUNT(*) FILTER (WHERE status = 'Late')::int AS late,
              COUNT(*) FILTER (WHERE status = 'Absent')::int AS absent,
              COUNT(*) FILTER (WHERE status = 'Excused')::int AS excused,
              COUNT(*)::int AS recorded
       FROM attendance_records WHERE student_id = $1`,
      [student.student_id],
    )

    const settingsResult = await pool.query(
      `SELECT settings->>'schoolName' AS name FROM app_settings WHERE category = 'school'`,
    )

    return res.status(200).json({
      success: true,
      school: settingsResult.rows[0]?.name || 'Yema School',
      student: {
        id: student.student_id as string,
        name: student.full_name as string,
        gender: student.gender as string,
        grade: student.grade as string,
        section: student.section as string,
      },
      academicYear,
      term,
      subjects,
      average,
      overallGrade: average === null ? null : grades(average),
      position,
      classSize,
      attendance: attendanceResult.rows[0],
    })
  } catch (error) {
    console.error('Report card error:', error)

    return res.status(500).json({
      success: false,
      message: 'Unable to build the report card.',
    })
  }
})

// GET /api/academics/promotion-preview
// Active students per grade, used by the year-end promotion screen.
router.get('/promotion-preview', authenticate, async (_req, res) => {
  try {
    const result = await pool.query(
      `SELECT grade, COUNT(*)::int AS students
       FROM students WHERE status = 'Active'
       GROUP BY grade ORDER BY grade`,
    )

    return res.status(200).json({ success: true, items: result.rows })
  } catch (error) {
    console.error('Promotion preview error:', error)

    return res.status(500).json({ success: false, message: 'Unable to load grades.' })
  }
})

const promoteSchema = z.object({
  fromGrade: z.string().trim().min(1).max(30),
  toGrade: z.string().trim().min(1).max(30),
})

// POST /api/academics/promote
// Year-end promotion: moves every active student of one grade to the next.
router.post(
  '/promote',
  authenticate,
  requireRole('school_admin'),
  async (req, res) => {
    const parsed = promoteSchema.safeParse(req.body)

    if (!parsed.success || parsed.data.fromGrade === parsed.data.toGrade) {
      return res.status(400).json({
        success: false,
        message: 'Choose two different grades.',
      })
    }

    try {
      const result = await pool.query(
        `UPDATE students
         SET grade = $2, updated_at = CURRENT_TIMESTAMP
         WHERE grade = $1 AND status = 'Active'
         RETURNING student_id`,
        [parsed.data.fromGrade, parsed.data.toGrade],
      )

      audit(res, 'action', 'promotion', parsed.data.fromGrade, {
        ...parsed.data,
        students: result.rowCount,
      })

      return res.status(200).json({ success: true, promoted: result.rowCount })
    } catch (error) {
      console.error('Promotion error:', error)

      return res.status(500).json({ success: false, message: 'Unable to promote students.' })
    }
  },
)

export default router
