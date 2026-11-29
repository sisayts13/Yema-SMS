import { Router } from 'express'
import { z } from 'zod'
import { pool } from '../config/database'
import { authenticate } from '../middleware/auth.middleware'
import { requireRoleForWrites } from '../middleware/authorize.middleware'
import { crudRouter, f, validId } from '../lib/crud'
import { audit } from '../lib/audit'

const router = Router()

// Everyone may look at the stock. The store is run by these roles.
const STORE_ROLES = ['school_admin', 'registrar', 'accountant'] as const

router.use(
  '/items',
  crudRouter({
    table: 'inventory_items',
    entity: 'item',
    orderBy: 't.name',
    searchColumns: ['name', 'sku', 'category', 'location'],
    writeRoles: [...STORE_ROLES],
    fields: [
      f.text('name', 'name', 150),
      f.choice('category', 'category', [
        'Textbooks', 'Uniforms', 'Stationery', 'Furniture', 'Electronics',
        'Sports', 'Cleaning', 'Other',
      ]),
      f.text('sku', 'sku', 50),
      f.text('unit', 'unit', 20, true),
      f.int('reorderLevel', 'reorder_level', { min: 0, max: 1000000 }),
      f.num('unitCost', 'unit_cost', { min: 0 }),
      f.text('location', 'location', 100, true),
    ],
    extraSelect: [
      't.quantity AS "quantity"',
      '(t.quantity <= t.reorder_level) AS "lowStock"',
      '(t.quantity * t.unit_cost)::float8 AS "stockValue"',
    ],
  }),
)

router.use(authenticate)

router.get('/movements', async (req, res) => {
  const itemId = typeof req.query.itemId === 'string' ? req.query.itemId : null

  if (itemId !== null && !validId(itemId)) {
    return res.status(400).json({ success: false, message: 'Invalid item.' })
  }

  try {
    const result = await pool.query(
      `SELECT m.id::text AS id, m.item_id::text AS "itemId", i.name AS "itemName",
              m.change, m.reason,
              TO_CHAR(m.created_at, 'YYYY-MM-DD HH24:MI') AS "when",
              (SELECT full_name FROM users WHERE id = m.created_by) AS "by"
       FROM inventory_movements m JOIN inventory_items i ON i.id = m.item_id
       WHERE ($1::bigint IS NULL OR m.item_id = $1::bigint)
       ORDER BY m.created_at DESC, m.id DESC LIMIT 300`,
      [itemId],
    )

    return res.status(200).json({ success: true, items: result.rows })
  } catch (error) {
    console.error('List movements error:', error)

    return res.status(500).json({ success: false, message: 'Unable to load stock movements.' })
  }
})

const movementSchema = z.object({
  itemId: z.string().regex(/^\d+$/),
  change: z.number().int().refine((value) => value !== 0, 'Enter a quantity.'),
  reason: z.string().trim().min(1).max(255),
})

// Stock in (positive) or stock out (negative). Stock can never go below 0.
router.post('/movements', requireRoleForWrites(...STORE_ROLES), async (req, res) => {
  const parsed = movementSchema.safeParse(req.body)

  if (!parsed.success || !validId(parsed.data.itemId)) {
    return res.status(400).json({ success: false, message: 'Choose an item, a quantity and a reason.' })
  }

  const { itemId, change, reason } = parsed.data
  const client = await pool.connect()

  try {
    await client.query('BEGIN')

    const updated = await client.query(
      `UPDATE inventory_items SET quantity = quantity + $2, updated_at = CURRENT_TIMESTAMP
       WHERE id = $1::bigint RETURNING quantity`,
      [itemId, change],
    )

    if (updated.rows.length === 0) {
      await client.query('ROLLBACK')

      return res.status(404).json({ success: false, message: 'Item not found.' })
    }

    await client.query(
      `INSERT INTO inventory_movements (item_id, change, reason, created_by)
       VALUES ($1::bigint, $2, $3, $4)`,
      [itemId, change, reason, res.locals.authUser.id],
    )

    await client.query('COMMIT')

    audit(res, 'action', 'stock', itemId, { change, reason })

    return res.status(201).json({ success: true, quantity: updated.rows[0].quantity })
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)

    if ((error as { code?: string }).code === '23514') {
      return res.status(400).json({ success: false, message: 'There is not enough stock for this issue.' })
    }

    console.error('Stock movement error:', error)

    return res.status(500).json({ success: false, message: 'Unable to record the movement.' })
  } finally {
    client.release()
  }
})

export default router
