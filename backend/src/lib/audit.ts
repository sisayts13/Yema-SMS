import type { Response } from 'express'
import { pool } from '../config/database'

/**
 * Records who did what. Failures are logged but never block the request,
 * because the business action has already succeeded by the time this runs.
 */
export function audit(
  res: Response,
  action: 'create' | 'update' | 'delete' | 'action',
  entity: string,
  entityId: string | number,
  details: Record<string, unknown> = {},
) {
  const userId = res.locals.authUser?.id ?? null

  pool
    .query(
      `INSERT INTO audit_logs (user_id, username, action, entity, entity_id, details)
       VALUES ($1::bigint,
               COALESCE((SELECT username FROM users WHERE id = $1::bigint), ''),
               $2, $3, $4, $5::jsonb)`,
      [userId, action, entity, String(entityId), JSON.stringify(details)],
    )
    .catch((error: unknown) => {
      console.error('Audit log error:', error)
    })
}
