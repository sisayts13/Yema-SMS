import { Router } from 'express'
import { z } from 'zod'
import type { PoolClient } from 'pg'
import { pool } from '../config/database'
import { authenticate } from '../middleware/auth.middleware'
import { requireRole } from '../middleware/authorize.middleware'
import { crudRouter, f, validId } from '../lib/crud'
import { audit } from '../lib/audit'

const router = Router()

router.use(authenticate, requireRole('school_admin', 'accountant'))

const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => !Number.isNaN(new Date(`${value}T00:00:00Z`).getTime()))

const CATEGORIES = [
  'Salaries', 'Utilities', 'Supplies', 'Maintenance', 'Transport',
  'Rent', 'Marketing', 'Equipment', 'Other',
] as [string, ...string[]]

const METHODS = ['Cash', 'Bank Transfer', 'Mobile Banking', 'POS', 'Other'] as [string, ...string[]]

const isAdmin = (role: string) => role === 'school_admin'

router.use(
  '/suppliers',
  crudRouter({
    table: 'suppliers',
    entity: 'supplier',
    orderBy: 't.name',
    searchColumns: ['name', 'contact_person', 'phone', 'tin_number'],
    writeRoles: ['school_admin', 'accountant'],
    fields: [
      f.text('name', 'name', 150),
      f.text('contactPerson', 'contact_person', 150, true),
      f.text('phone', 'phone', 30, true),
      f.text('email', 'email', 255, true),
      f.text('address', 'address', 255, true),
      f.text('tinNumber', 'tin_number', 30, true),
      f.bool('active', 'active', true),
    ],
  }),
)

// ---------------------------------------------------------------------------
// Purchase orders
// ---------------------------------------------------------------------------
const orderSchema = z.object({
  supplierId: z.string().regex(/^\d+$/),
  orderDate: day,
  expectedDate: z.union([day, z.literal('')]).nullable().default(null),
  notes: z.string().trim().max(500).default(''),
  submit: z.boolean().default(true),
  items: z
    .array(
      z.object({
        itemName: z.string().trim().min(1).max(150),
        inventoryItemId: z.string().regex(/^\d+$/).nullable().default(null),
        quantity: z.number().int().min(1).max(1000000),
        unitCost: z.number().min(0).max(999999999),
      }),
    )
    .min(1)
    .max(100),
})

const orderColumns = `
  p.id::text AS id, p.po_no AS "poNo", p.supplier_id::text AS "supplierId",
  (SELECT name FROM suppliers WHERE id = p.supplier_id) AS "supplierName",
  TO_CHAR(p.order_date, 'YYYY-MM-DD') AS "orderDate",
  TO_CHAR(p.expected_date, 'YYYY-MM-DD') AS "expectedDate",
  p.status, p.notes, p.total::float8 AS total,
  (SELECT COUNT(*)::int FROM purchase_order_items i WHERE i.po_id = p.id) AS "itemCount",
  (SELECT full_name FROM users WHERE id = p.created_by) AS "createdBy"
`

router.get('/orders', async (_req, res) => {
  try {
    const result = await pool.query(
      `SELECT ${orderColumns} FROM purchase_orders p ORDER BY p.created_at DESC LIMIT 500`,
    )

    return res.status(200).json({ success: true, items: result.rows })
  } catch (error) {
    console.error('List orders error:', error)

    return res.status(500).json({ success: false, message: 'Unable to load purchase orders.' })
  }
})

router.get('/orders/:id', async (req, res) => {
  const id = String(req.params.id)

  if (!validId(id)) {
    return res.status(400).json({ success: false, message: 'Invalid ID.' })
  }

  try {
    const order = await pool.query(
      `SELECT ${orderColumns} FROM purchase_orders p WHERE p.id = $1::bigint`,
      [id],
    )

    if (order.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Purchase order not found.' })
    }

    const items = await pool.query(
      `SELECT i.id::text AS id, i.item_name AS "itemName",
              i.inventory_item_id::text AS "inventoryItemId",
              i.quantity, i.unit_cost::float8 AS "unitCost",
              (i.quantity * i.unit_cost)::float8 AS total
       FROM purchase_order_items i WHERE i.po_id = $1::bigint ORDER BY i.id`,
      [id],
    )

    return res.status(200).json({ success: true, order: order.rows[0], items: items.rows })
  } catch (error) {
    console.error('Get order error:', error)

    return res.status(500).json({ success: false, message: 'Unable to load the purchase order.' })
  }
})

router.post('/orders', async (req, res) => {
  const parsed = orderSchema.safeParse(req.body)

  if (!parsed.success || !validId(parsed.data.supplierId)) {
    return res.status(400).json({
      success: false,
      message: 'Choose a supplier and add at least one item with a quantity.',
    })
  }

  const data = parsed.data
  const total =
    Math.round(
      data.items.reduce((sum, item) => sum + item.quantity * item.unitCost, 0) * 100,
    ) / 100

  // An administrator's order is approved at once; others wait for approval.
  const status = !data.submit ? 'Draft' : isAdmin(res.locals.authUser.role) ? 'Approved' : 'Pending'
  const client = await pool.connect()

  try {
    await client.query('BEGIN')

    const order = await client.query(
      `INSERT INTO purchase_orders (supplier_id, order_date, expected_date, status, notes, total, created_by)
       VALUES ($1::bigint, $2::date, $3::date, $4, $5, $6, $7)
       RETURNING id::text AS id, po_no`,
      [data.supplierId, data.orderDate, data.expectedDate || null, status, data.notes, total, res.locals.authUser.id],
    )

    for (const item of data.items) {
      await client.query(
        `INSERT INTO purchase_order_items (po_id, item_name, inventory_item_id, quantity, unit_cost)
         VALUES ($1::bigint, $2, $3::bigint, $4, $5)`,
        [order.rows[0].id, item.itemName, item.inventoryItemId, item.quantity, item.unitCost],
      )
    }

    await client.query('COMMIT')

    audit(res, 'create', 'purchase order', order.rows[0].id, { poNo: order.rows[0].po_no, total, status })

    return res.status(201).json({
      success: true,
      id: order.rows[0].id,
      poNo: order.rows[0].po_no,
      status,
    })
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)

    if ((error as { code?: string }).code === '23503') {
      return res.status(400).json({ success: false, message: 'The supplier does not exist.' })
    }

    console.error('Create order error:', error)

    return res.status(500).json({ success: false, message: 'Unable to create the purchase order.' })
  } finally {
    client.release()
  }
})

// Moves an order from one status to another.
async function transition(
  id: string,
  from: string[],
  to: string,
  userId: string,
) {
  const result = await pool.query(
    `UPDATE purchase_orders SET status = $2, updated_at = CURRENT_TIMESTAMP,
            decided_by = CASE WHEN $2 IN ('Approved', 'Rejected') THEN $4::bigint ELSE decided_by END
     WHERE id = $1::bigint AND status = ANY($3::text[]) RETURNING id`,
    [id, to, from, userId],
  )

  return result.rows.length > 0
}

router.post('/orders/:id/submit', async (req, res) => {
  const id = String(req.params.id)

  if (!validId(id)) return res.status(400).json({ success: false, message: 'Invalid ID.' })

  const target = isAdmin(res.locals.authUser.role) ? 'Approved' : 'Pending'

  if (!(await transition(id, ['Draft', 'Rejected'], target, res.locals.authUser.id))) {
    return res.status(409).json({ success: false, message: 'Only a draft or rejected order can be submitted.' })
  }

  audit(res, 'action', 'purchase order', id, { submitted: target })

  return res.status(200).json({ success: true, status: target })
})

router.post('/orders/:id/cancel', async (req, res) => {
  const id = String(req.params.id)

  if (!validId(id)) return res.status(400).json({ success: false, message: 'Invalid ID.' })

  if (!(await transition(id, ['Draft', 'Pending', 'Approved'], 'Cancelled', res.locals.authUser.id))) {
    return res.status(409).json({ success: false, message: 'This order can no longer be cancelled.' })
  }

  audit(res, 'action', 'purchase order', id, { cancelled: true })

  return res.status(200).json({ success: true })
})

const receiveSchema = z.object({
  receivedDate: day,
  dueDate: day,
  supplierRef: z.string().trim().max(60).default(''),
  category: z.enum(CATEGORIES).default('Supplies'),
})

async function receiveOrder(client: PoolClient, id: string, userId: string, data: z.infer<typeof receiveSchema>) {
  const order = await client.query(
    `SELECT id, po_no, supplier_id, total, status FROM purchase_orders
     WHERE id = $1::bigint FOR UPDATE`,
    [id],
  )

  if (order.rows.length === 0) return { error: 'Purchase order not found.', code: 404 }

  if (order.rows[0].status !== 'Approved') {
    return { error: 'Only an approved order can be received.', code: 409 }
  }

  const items = await client.query(
    `SELECT item_name, inventory_item_id, quantity FROM purchase_order_items WHERE po_id = $1::bigint`,
    [id],
  )

  // Stock goes up for every item that is linked to the inventory.
  for (const item of items.rows) {
    if (!item.inventory_item_id) continue

    await client.query(
      `UPDATE inventory_items SET quantity = quantity + $2, updated_at = CURRENT_TIMESTAMP WHERE id = $1`,
      [item.inventory_item_id, item.quantity],
    )
    await client.query(
      `INSERT INTO inventory_movements (item_id, change, reason, created_by)
       VALUES ($1, $2, $3, $4)`,
      [item.inventory_item_id, item.quantity, `Received on ${order.rows[0].po_no}`, userId],
    )
  }

  await client.query(
    `UPDATE purchase_orders SET status = 'Received', updated_at = CURRENT_TIMESTAMP WHERE id = $1::bigint`,
    [id],
  )

  let billNo: string | null = null

  if (Number(order.rows[0].total) > 0) {
    const bill = await client.query(
      `INSERT INTO supplier_bills (supplier_id, po_id, supplier_ref, category, description,
                                   amount, bill_date, due_date, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7::date, $8::date, $9) RETURNING bill_no`,
      [
        order.rows[0].supplier_id, id, data.supplierRef, data.category,
        `Goods received on ${order.rows[0].po_no}`, order.rows[0].total,
        data.receivedDate, data.dueDate, userId,
      ],
    )

    billNo = bill.rows[0].bill_no as string
  }

  return { billNo, poNo: order.rows[0].po_no as string }
}

// Receiving an order adds the stock and creates the supplier bill.
router.post('/orders/:id/receive', async (req, res) => {
  const id = String(req.params.id)
  const parsed = receiveSchema.safeParse(req.body)

  if (!validId(id) || !parsed.success) {
    return res.status(400).json({ success: false, message: 'Provide the received date and the bill due date.' })
  }

  const client = await pool.connect()

  try {
    await client.query('BEGIN')

    const outcome = await receiveOrder(client, id, res.locals.authUser.id, parsed.data)

    if ('error' in outcome) {
      await client.query('ROLLBACK')

      return res.status(outcome.code ?? 400).json({ success: false, message: outcome.error })
    }

    await client.query('COMMIT')

    audit(res, 'action', 'purchase order', id, { received: true, billNo: outcome.billNo })

    return res.status(200).json({ success: true, billNo: outcome.billNo })
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    console.error('Receive order error:', error)

    return res.status(500).json({ success: false, message: 'Unable to receive the order.' })
  } finally {
    client.release()
  }
})

router.delete('/orders/:id', async (req, res) => {
  const id = String(req.params.id)

  if (!validId(id)) return res.status(400).json({ success: false, message: 'Invalid ID.' })

  try {
    const result = await pool.query(
      `DELETE FROM purchase_orders WHERE id = $1::bigint
         AND status IN ('Draft', 'Rejected', 'Cancelled') RETURNING id`,
      [id],
    )

    if (result.rows.length === 0) {
      return res.status(409).json({
        success: false,
        message: 'Only a draft, rejected or cancelled order can be deleted.',
      })
    }

    audit(res, 'delete', 'purchase order', id)

    return res.status(200).json({ success: true })
  } catch (error) {
    console.error('Delete order error:', error)

    return res.status(500).json({ success: false, message: 'Unable to delete the order.' })
  }
})

// ---------------------------------------------------------------------------
// Payables: supplier bills and the payments made against them
// ---------------------------------------------------------------------------
const billColumns = `
  b.id::text AS id, b.bill_no AS "billNo", b.supplier_id::text AS "supplierId",
  (SELECT name FROM suppliers WHERE id = b.supplier_id) AS "supplierName",
  b.supplier_ref AS "supplierRef", b.category, b.description,
  b.amount::float8 AS amount, bp.paid::float8 AS paid,
  GREATEST(b.amount - bp.paid, 0)::float8 AS balance,
  TO_CHAR(b.bill_date, 'YYYY-MM-DD') AS "billDate",
  TO_CHAR(b.due_date, 'YYYY-MM-DD') AS "dueDate",
  (SELECT po_no FROM purchase_orders WHERE id = b.po_id) AS "poNo"
`

const billFrom = `
  FROM supplier_bills b
  JOIN LATERAL (SELECT COALESCE(SUM(x.amount), 0) AS paid
                FROM bill_payments x WHERE x.bill_id = b.id) bp ON TRUE
`

router.get('/bills', async (_req, res) => {
  try {
    const result = await pool.query(
      `SELECT ${billColumns} ${billFrom} ORDER BY b.due_date, b.id LIMIT 1000`,
    )

    return res.status(200).json({ success: true, items: result.rows })
  } catch (error) {
    console.error('List bills error:', error)

    return res.status(500).json({ success: false, message: 'Unable to load bills.' })
  }
})

const billSchema = z.object({
  supplierId: z.string().regex(/^\d+$/),
  supplierRef: z.string().trim().max(60).default(''),
  category: z.enum(CATEGORIES),
  description: z.string().trim().min(1).max(255),
  amount: z.number().positive().max(999999999),
  billDate: day,
  dueDate: day,
})

// A bill that did not come from a purchase order (rent, utilities, repairs).
router.post('/bills', async (req, res) => {
  const parsed = billSchema.safeParse(req.body)

  if (!parsed.success || !validId(parsed.data.supplierId)) {
    return res.status(400).json({ success: false, message: 'Please provide valid bill information.' })
  }

  const data = parsed.data

  try {
    const inserted = await pool.query(
      `INSERT INTO supplier_bills (supplier_id, supplier_ref, category, description,
                                   amount, bill_date, due_date, created_by)
       VALUES ($1::bigint, $2, $3, $4, $5, $6::date, $7::date, $8)
       RETURNING id::text AS id, bill_no AS "billNo"`,
      [data.supplierId, data.supplierRef, data.category, data.description,
       data.amount, data.billDate, data.dueDate, res.locals.authUser.id],
    )

    audit(res, 'create', 'supplier bill', inserted.rows[0].id, data)

    return res.status(201).json({ success: true, ...inserted.rows[0] })
  } catch (error) {
    if ((error as { code?: string }).code === '23503') {
      return res.status(400).json({ success: false, message: 'The supplier does not exist.' })
    }

    console.error('Create bill error:', error)

    return res.status(500).json({ success: false, message: 'Unable to save the bill.' })
  }
})

router.get('/payments', async (_req, res) => {
  try {
    const result = await pool.query(
      `SELECT p.id::text AS id, b.bill_no AS "billNo",
              (SELECT name FROM suppliers WHERE id = b.supplier_id) AS "supplierName",
              p.amount::float8 AS amount, p.method,
              TO_CHAR(p.payment_date, 'YYYY-MM-DD') AS date, p.reference,
              (SELECT voucher_no FROM expenses WHERE id = p.expense_id) AS "voucherNo"
       FROM bill_payments p JOIN supplier_bills b ON b.id = p.bill_id
       ORDER BY p.payment_date DESC, p.id DESC LIMIT 1000`,
    )

    return res.status(200).json({ success: true, items: result.rows })
  } catch (error) {
    console.error('List supplier payments error:', error)

    return res.status(500).json({ success: false, message: 'Unable to load payments.' })
  }
})

const paySchema = z.object({
  amount: z.number().positive().max(999999999),
  method: z.enum(METHODS),
  date: day,
  reference: z.string().trim().max(100).default(''),
})

// Paying a bill also writes the expense, so the books stay in step.
router.post('/bills/:id/payments', async (req, res) => {
  const id = String(req.params.id)
  const parsed = paySchema.safeParse(req.body)

  if (!validId(id) || !parsed.success) {
    return res.status(400).json({ success: false, message: 'Please provide a valid payment.' })
  }

  const data = parsed.data
  const client = await pool.connect()

  try {
    await client.query('BEGIN')

    const bill = await client.query(
      `SELECT b.bill_no, b.category, b.amount, b.po_id,
              (SELECT name FROM suppliers WHERE id = b.supplier_id) AS supplier,
              COALESCE((SELECT SUM(x.amount) FROM bill_payments x WHERE x.bill_id = b.id), 0) AS paid
       FROM supplier_bills b WHERE b.id = $1::bigint FOR UPDATE`,
      [id],
    )

    if (bill.rows.length === 0) {
      await client.query('ROLLBACK')

      return res.status(404).json({ success: false, message: 'Bill not found.' })
    }

    const row = bill.rows[0]
    const balance = Number(row.amount) - Number(row.paid)

    if (data.amount - balance > 0.000001) {
      await client.query('ROLLBACK')

      return res.status(400).json({
        success: false,
        message: `Payment exceeds the balance of ${Math.max(balance, 0).toFixed(2)}.`,
      })
    }

    // Bills that came from an approved purchase order are already approved.
    const status =
      row.po_id || isAdmin(res.locals.authUser.role) ? 'Approved' : 'Pending'

    const expense = await client.query(
      `INSERT INTO expenses (category, description, vendor, amount, expense_date,
                             payment_method, status, created_by)
       VALUES ($1, $2, $3, $4, $5::date, $6, $7, $8) RETURNING id, voucher_no`,
      [row.category, `Payment of ${row.bill_no}`, row.supplier, data.amount,
       data.date, data.method, status, res.locals.authUser.id],
    )

    await client.query(
      `INSERT INTO bill_payments (bill_id, expense_id, amount, method, payment_date, reference, created_by)
       VALUES ($1::bigint, $2, $3, $4, $5::date, $6, $7)`,
      [id, expense.rows[0].id, data.amount, data.method, data.date, data.reference, res.locals.authUser.id],
    )

    await client.query('COMMIT')

    audit(res, 'action', 'supplier bill', id, { payment: data.amount, voucher: expense.rows[0].voucher_no })

    return res.status(201).json({
      success: true,
      voucherNo: expense.rows[0].voucher_no,
      status,
    })
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    console.error('Pay bill error:', error)

    return res.status(500).json({ success: false, message: 'Unable to record the payment.' })
  } finally {
    client.release()
  }
})

export default router
