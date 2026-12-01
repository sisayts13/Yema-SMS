import { Router } from 'express'
import { pool } from '../config/database'
import { authenticate } from '../middleware/auth.middleware'
import { requireAccess } from '../middleware/authorize.middleware'

const router = Router()

router.use(authenticate, requireAccess(['school_admin', 'auditor'], ['school_admin']))

// GET /api/audit?q=&entity=
router.get('/', async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : ''
  const entity = typeof req.query.entity === 'string' ? req.query.entity.trim() : ''

  try {
    const result = await pool.query(
      `SELECT id::text AS id, username, action, entity, entity_id AS "entityId", details,
              TO_CHAR(created_at, 'YYYY-MM-DD HH24:MI:SS') AS "when"
       FROM audit_logs
       WHERE ($1 = '' OR username ILIKE '%' || $1 || '%' OR entity_id ILIKE '%' || $1 || '%'
              OR details::text ILIKE '%' || $1 || '%')
         AND ($2 = '' OR entity = $2)
       ORDER BY created_at DESC, id DESC LIMIT 300`,
      [q, entity],
    )

    const entities = await pool.query(`SELECT DISTINCT entity FROM audit_logs ORDER BY entity`)

    return res.status(200).json({
      success: true,
      items: result.rows,
      entities: entities.rows.map((row) => row.entity as string),
    })
  } catch (error) {
    console.error('Audit list error:', error)

    return res.status(500).json({ success: false, message: 'Unable to load the audit log.' })
  }
})

export default router
