import { Router } from 'express'
import { z } from 'zod'
import { pool } from '../config/database'
import { authenticate } from '../middleware/auth.middleware'
import { requireRoleForWrites } from '../middleware/authorize.middleware'
import { crudRouter, f, validId } from '../lib/crud'
import { audit } from '../lib/audit'

const router = Router()

const OPS_ROLES = ['school_admin', 'registrar'] as const

// Transport
router.use(
  '/transport/routes',
  crudRouter({
    table: 'transport_routes',
    entity: 'route',
    orderBy: 't.name',
    searchColumns: ['name', 'vehicle', 'driver_name'],
    writeRoles: [...OPS_ROLES],
    fields: [
      f.text('name', 'name', 100),
      f.text('vehicle', 'vehicle', 50, true),
      f.text('driverName', 'driver_name', 150, true),
      f.text('driverPhone', 'driver_phone', 30, true),
      f.int('capacity', 'capacity', { min: 1, max: 200, default: 30 }),
      f.num('monthlyFee', 'monthly_fee', { min: 0 }),
      f.bool('active', 'active', true),
    ],
    extraSelect: [
      `(SELECT COUNT(*)::int FROM transport_assignments a WHERE a.route_id = t.id) AS "assigned"`,
    ],
  }),
)

router.use(
  '/transport/assignments',
  crudRouter({
    table: 'transport_assignments',
    entity: 'transport assignment',
    orderBy: 't.route_id, t.student_id',
    searchColumns: ['student_id', 'pickup_point'],
    writeRoles: [...OPS_ROLES],
    hasUpdatedAt: false,
    fields: [
      f.ref('routeId', 'route_id', false),
      f.ref('studentId', 'student_id', false),
      f.text('pickupPoint', 'pickup_point', 150, true),
    ],
    extraSelect: [
      `(SELECT full_name FROM students WHERE student_id = t.student_id) AS "studentName"`,
      `(SELECT name FROM transport_routes WHERE id = t.route_id) AS "routeName"`,
    ],
  }),
)

// Library
router.use(
  '/library/books',
  crudRouter({
    table: 'library_books',
    entity: 'book',
    orderBy: 't.title',
    searchColumns: ['title', 'author', 'isbn', 'category'],
    writeRoles: [...OPS_ROLES],
    fields: [
      f.text('title', 'title', 200),
      f.text('author', 'author', 150, true),
      f.text('isbn', 'isbn', 30, true),
      f.text('category', 'category', 80, true),
      f.int('copies', 'copies', { min: 0, max: 100000, default: 1 }),
    ],
    extraSelect: [
      `(t.copies - (SELECT COUNT(*)::int FROM library_loans l
                    WHERE l.book_id = t.id AND l.returned_on IS NULL)) AS "available"`,
    ],
  }),
)

router.use(authenticate)

router.get('/library/loans', async (req, res) => {
  const openOnly = req.query.open === 'true'

  try {
    const result = await pool.query(
      `SELECT l.id::text AS id, l.book_id::text AS "bookId", b.title AS "bookTitle",
              l.student_id AS "studentId", s.full_name AS "studentName",
              TO_CHAR(l.borrowed_on, 'YYYY-MM-DD') AS "borrowedOn",
              TO_CHAR(l.due_on, 'YYYY-MM-DD') AS "dueOn",
              TO_CHAR(l.returned_on, 'YYYY-MM-DD') AS "returnedOn",
              l.fine::float8 AS fine
       FROM library_loans l
       JOIN library_books b ON b.id = l.book_id
       JOIN students s ON s.student_id = l.student_id
       WHERE ($1::boolean = FALSE OR l.returned_on IS NULL)
       ORDER BY l.returned_on IS NOT NULL, l.due_on, l.id DESC LIMIT 500`,
      [openOnly],
    )

    return res.status(200).json({ success: true, items: result.rows })
  } catch (error) {
    console.error('List loans error:', error)

    return res.status(500).json({ success: false, message: 'Unable to load loans.' })
  }
})

const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => !Number.isNaN(new Date(`${value}T00:00:00Z`).getTime()))

const loanSchema = z.object({
  bookId: z.string().regex(/^\d+$/),
  studentId: z.string().trim().min(1).max(30),
  borrowedOn: day,
  dueOn: day,
})

router.post('/library/loans', requireRoleForWrites(...OPS_ROLES), async (req, res) => {
  const parsed = loanSchema.safeParse(req.body)

  if (!parsed.success || !validId(parsed.data.bookId)) {
    return res.status(400).json({ success: false, message: 'Choose a book, a student and the dates.' })
  }

  const data = parsed.data
  const client = await pool.connect()

  try {
    await client.query('BEGIN')

    const book = await client.query(
      `SELECT copies,
              (SELECT COUNT(*)::int FROM library_loans l
               WHERE l.book_id = $1::bigint AND l.returned_on IS NULL) AS out
       FROM library_books WHERE id = $1::bigint FOR UPDATE`,
      [data.bookId],
    )

    if (book.rows.length === 0) {
      await client.query('ROLLBACK')

      return res.status(404).json({ success: false, message: 'Book not found.' })
    }

    if (book.rows[0].out >= book.rows[0].copies) {
      await client.query('ROLLBACK')

      return res.status(409).json({ success: false, message: 'No copy of this book is available.' })
    }

    const inserted = await client.query(
      `INSERT INTO library_loans (book_id, student_id, borrowed_on, due_on, created_by)
       VALUES ($1::bigint, $2, $3::date, $4::date, $5) RETURNING id::text AS id`,
      [data.bookId, data.studentId, data.borrowedOn, data.dueOn, res.locals.authUser.id],
    )

    await client.query('COMMIT')

    audit(res, 'create', 'library loan', inserted.rows[0].id, data)

    return res.status(201).json({ success: true, id: inserted.rows[0].id })
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)

    const code = (error as { code?: string }).code

    if (code === '23503') {
      return res.status(400).json({ success: false, message: 'The student does not exist.' })
    }

    if (code === '23514') {
      return res.status(400).json({ success: false, message: 'The due date cannot be before the borrow date.' })
    }

    console.error('Create loan error:', error)

    return res.status(500).json({ success: false, message: 'Unable to record the loan.' })
  } finally {
    client.release()
  }
})

const returnSchema = z.object({
  returnedOn: day,
  finePerDay: z.number().min(0).max(100000).default(0),
})

router.post('/library/loans/:id/return', requireRoleForWrites(...OPS_ROLES), async (req, res) => {
  const id = String(req.params.id)
  const parsed = returnSchema.safeParse(req.body)

  if (!validId(id) || !parsed.success) {
    return res.status(400).json({ success: false, message: 'Provide the return date.' })
  }

  try {
    const result = await pool.query(
      `UPDATE library_loans
       SET returned_on = $2::date,
           fine = ROUND(GREATEST($2::date - due_on, 0) * $3::numeric, 2)
       WHERE id = $1::bigint AND returned_on IS NULL
       RETURNING fine::float8 AS fine`,
      [id, parsed.data.returnedOn, parsed.data.finePerDay],
    )

    if (result.rows.length === 0) {
      return res.status(409).json({ success: false, message: 'This loan was not found or is already returned.' })
    }

    audit(res, 'action', 'library loan', id, { returned: parsed.data.returnedOn })

    return res.status(200).json({ success: true, fine: result.rows[0].fine })
  } catch (error) {
    console.error('Return loan error:', error)

    return res.status(500).json({ success: false, message: 'Unable to record the return.' })
  }
})

export default router
