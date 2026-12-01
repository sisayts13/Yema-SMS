
import { Router, Request, Response, NextFunction } from 'express'
import bcrypt from 'bcryptjs'
import { z } from 'zod'
import { pool } from '../config/database'
import { authenticate } from '../middleware/auth.middleware'

const router = Router()

const allowedRoles = [
  'school_admin',
  'registrar',
  'teacher',
  'accountant',
  'cashier',
  'auditor',
] as const

const createUserSchema = z.object({
  username: z.string().trim().min(3).max(50),
  fullName: z.string().trim().min(2).max(150),
  email: z.union([z.string().trim().email().max(255), z.literal('')]).optional(),
  role: z.enum(allowedRoles),
  password: z.string().min(12).max(128),
})

const updateUserSchema = z.object({
  fullName: z.string().trim().min(2).max(150),
  email: z.union([z.string().trim().email().max(255), z.literal('')]).optional(),
  role: z.enum(allowedRoles),
})

const passwordSchema = z.object({
  password: z.string().min(12).max(128),
})

const statusSchema = z.object({
  isActive: z.boolean(),
})

function getActorId(res: Response): string {
  return String(res.locals.authUser.id)
}

function validId(value: string): boolean {
  return /^\d+$/.test(value) && BigInt(value) > 0n
}

// Every endpoint in this router requires an active school administrator.
async function requireSchoolAdmin(
  _req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const actor = res.locals.authUser

    if (!actor || actor.role !== 'school_admin') {
      return res.status(403).json({
        success: false,
        message: 'Only school administrators can manage user accounts.',
      })
    }

    const result = await pool.query(
      `SELECT id, is_active
       FROM users
       WHERE id = $1 AND role = 'school_admin'`,
      [actor.id],
    )

    if (!result.rows[0]?.is_active) {
      return res.status(403).json({
        success: false,
        message: 'Your administrator account is inactive or unavailable.',
      })
    }

    next()
  } catch (error) {
    console.error('Administrator verification error:', error)
    return res.status(500).json({
      success: false,
      message: 'Unable to verify administrator access.',
    })
  }
}

router.use(authenticate, requireSchoolAdmin)

// GET /api/users
router.get('/', async (_req, res) => {
  try {
    const result = await pool.query(
      `SELECT
         id,
         username,
         email,
         full_name AS "fullName",
         role,
         is_active AS "isActive",
         last_login_at AS "lastLoginAt",
         created_at AS "createdAt"
       FROM users
       ORDER BY created_at DESC`,
    )

    return res.json({
      success: true,
      users: result.rows,
    })
  } catch (error) {
    console.error('List users error:', error)
    return res.status(500).json({
      success: false,
      message: 'Unable to retrieve user accounts.',
    })
  }
})

// POST /api/users
router.post('/', async (req, res) => {
  const validation = createUserSchema.safeParse(req.body)

  if (!validation.success) {
    return res.status(400).json({
      success: false,
      message: validation.error.issues[0]?.message || 'Invalid user details.',
    })
  }

  const data = validation.data
  const client = await pool.connect()

  try {
    const passwordHash = await bcrypt.hash(data.password, 12)
    const actorId = getActorId(res)

    await client.query('BEGIN')

    const result = await client.query(
      `INSERT INTO users
         (username, email, full_name, password_hash, role)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING
         id,
         username,
         email,
         full_name AS "fullName",
         role,
         is_active AS "isActive",
         created_at AS "createdAt"`,
      [
        data.username,
        data.email || null,
        data.fullName,
        passwordHash,
        data.role,
      ],
    )

    const newUser = result.rows[0]

    await client.query(
      `INSERT INTO user_audit_logs
         (actor_user_id, target_user_id, action, details)
       VALUES ($1, $2, 'USER_CREATED', $3::jsonb)`,
      [
        actorId,
        newUser.id,
        JSON.stringify({
          username: newUser.username,
          role: newUser.role,
        }),
      ],
    )

    await client.query('COMMIT')

    return res.status(201).json({
      success: true,
      message: 'User account created successfully.',
      user: newUser,
    })
  } catch (error: unknown) {
    await client.query('ROLLBACK')

    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === '23505'
    ) {
      return res.status(409).json({
        success: false,
        message: 'That username or email address is already registered.',
      })
    }

    console.error('Create user error:', error)
    return res.status(500).json({
      success: false,
      message: 'Unable to create user account.',
    })
  } finally {
    client.release()
  }
})

// PUT /api/users/:id
router.put('/:id', async (req, res) => {
  const id = String(req.params.id)

  if (!validId(id)) {
    return res.status(400).json({
      success: false,
      message: 'Invalid user ID.',
    })
  }

  const validation = updateUserSchema.safeParse(req.body)

  if (!validation.success) {
    return res.status(400).json({
      success: false,
      message: validation.error.issues[0]?.message || 'Invalid user details.',
    })
  }

  const data = validation.data
  const actorId = getActorId(res)
  const client = await pool.connect()

  try {
    await client.query('BEGIN')

    const existing = await client.query(
      'SELECT id, role FROM users WHERE id = $1 FOR UPDATE',
      [id],
    )

    if (!existing.rows[0]) {
      await client.query('ROLLBACK')
      return res.status(404).json({
        success: false,
        message: 'User account not found.',
      })
    }

    const oldRole = existing.rows[0].role

    if (id === actorId && data.role !== 'school_admin') {
      await client.query('ROLLBACK')
      return res.status(400).json({
        success: false,
        message: 'You cannot remove your own administrator role.',
      })
    }

    if (oldRole === 'school_admin' && data.role !== 'school_admin') {
      const count = await client.query(
        `SELECT COUNT(*)::int AS total
         FROM users
         WHERE role = 'school_admin'
           AND is_active = TRUE`,
      )

      const target = await client.query(
        'SELECT is_active FROM users WHERE id = $1',
        [id],
      )

      if (target.rows[0].is_active && count.rows[0].total <= 1) {
        await client.query('ROLLBACK')
        return res.status(400).json({
          success: false,
          message: 'You cannot remove the role of the last active administrator.',
        })
      }
    }

    const result = await client.query(
      `UPDATE users
       SET full_name = $1,
           email = $2,
           role = $3,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $4
       RETURNING
         id,
         username,
         email,
         full_name AS "fullName",
         role,
         is_active AS "isActive"`,
      [data.fullName, data.email || null, data.role, id],
    )

    await client.query(
      `INSERT INTO user_audit_logs
         (actor_user_id, target_user_id, action, details)
       VALUES ($1, $2, 'USER_UPDATED', $3::jsonb)`,
      [
        actorId,
        id,
        JSON.stringify({
          fullName: data.fullName,
          email: data.email || null,
          previousRole: oldRole,
          newRole: data.role,
        }),
      ],
    )

    await client.query('COMMIT')

    return res.json({
      success: true,
      message: 'User account updated successfully.',
      user: result.rows[0],
    })
  } catch (error: unknown) {
    await client.query('ROLLBACK')

    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === '23505'
    ) {
      return res.status(409).json({
        success: false,
        message: 'That email address is already registered.',
      })
    }

    console.error('Update user error:', error)
    return res.status(500).json({
      success: false,
      message: 'Unable to update user account.',
    })
  } finally {
    client.release()
  }
})

// PATCH /api/users/:id/status
router.patch('/:id/status', async (req, res) => {
  const id = String(req.params.id)

  if (!validId(id)) {
    return res.status(400).json({
      success: false,
      message: 'Invalid user ID.',
    })
  }

  const validation = statusSchema.safeParse(req.body)

  if (!validation.success) {
    return res.status(400).json({
      success: false,
      message: 'A valid account status is required.',
    })
  }

  const { isActive } = validation.data
  const actorId = getActorId(res)
  const client = await pool.connect()

  try {
    await client.query('BEGIN')

    const existing = await client.query(
      'SELECT id, role, is_active FROM users WHERE id = $1 FOR UPDATE',
      [id],
    )

    const target = existing.rows[0]

    if (!target) {
      await client.query('ROLLBACK')
      return res.status(404).json({
        success: false,
        message: 'User account not found.',
      })
    }

    if (id === actorId && !isActive) {
      await client.query('ROLLBACK')
      return res.status(400).json({
        success: false,
        message: 'You cannot deactivate your own account.',
      })
    }

    if (
      target.role === 'school_admin' &&
      target.is_active &&
      !isActive
    ) {
      await client.query('SELECT pg_advisory_xact_lock(90210)')

      const count = await client.query(
        `SELECT COUNT(*)::int AS total
         FROM users
         WHERE role = 'school_admin'
           AND is_active = TRUE`,
      )

      if (count.rows[0].total <= 1) {
        await client.query('ROLLBACK')
        return res.status(400).json({
          success: false,
          message: 'You cannot deactivate the last active administrator.',
        })
      }
    }

    const result = await client.query(
      `UPDATE users
       SET is_active = $1,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $2
       RETURNING
         id,
         username,
         full_name AS "fullName",
         role,
         is_active AS "isActive"`,
      [isActive, id],
    )

    await client.query(
      `INSERT INTO user_audit_logs
         (actor_user_id, target_user_id, action, details)
       VALUES ($1, $2, $3, $4::jsonb)`,
      [
        actorId,
        id,
        isActive ? 'USER_ACTIVATED' : 'USER_DEACTIVATED',
        JSON.stringify({ isActive }),
      ],
    )

    await client.query('COMMIT')

    return res.json({
      success: true,
      message: isActive
        ? 'User account activated successfully.'
        : 'User account deactivated successfully.',
      user: result.rows[0],
    })
  } catch (error) {
    await client.query('ROLLBACK')
    console.error('Change user status error:', error)
    return res.status(500).json({
      success: false,
      message: 'Unable to change user account status.',
    })
  } finally {
    client.release()
  }
})

// PATCH /api/users/:id/password
router.patch('/:id/password', async (req, res) => {
  const id = String(req.params.id)

  if (!validId(id)) {
    return res.status(400).json({
      success: false,
      message: 'Invalid user ID.',
    })
  }

  const validation = passwordSchema.safeParse(req.body)

  if (!validation.success) {
    return res.status(400).json({
      success: false,
      message: 'Password must contain at least 12 characters.',
    })
  }

  const client = await pool.connect()

  try {
    const passwordHash = await bcrypt.hash(validation.data.password, 12)
    const actorId = getActorId(res)

    await client.query('BEGIN')

    const result = await client.query(
      `UPDATE users
       SET password_hash = $1,
           must_change_password = TRUE,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $2
       RETURNING id`,
      [passwordHash, id],
    )

    if (!result.rows[0]) {
      await client.query('ROLLBACK')
      return res.status(404).json({
        success: false,
        message: 'User account not found.',
      })
    }

    await client.query(
      `INSERT INTO user_audit_logs
         (actor_user_id, target_user_id, action, details)
       VALUES ($1, $2, 'USER_PASSWORD_RESET', '{}'::jsonb)`,
      [actorId, id],
    )

    await client.query('COMMIT')

    return res.json({
      success: true,
      message: 'User password reset successfully.',
    })
  } catch (error) {
    await client.query('ROLLBACK')
    console.error('Reset user password error:', error)
    return res.status(500).json({
      success: false,
      message: 'Unable to reset user password.',
    })
  } finally {
    client.release()
  }
})

// GET /api/users/audit-logs
router.get('/audit-logs', async (_req, res) => {
  try {
    const result = await pool.query(
      `SELECT
         l.id,
         l.action,
         l.details,
         l.created_at AS "createdAt",
         actor.username AS "actorUsername",
         target.username AS "targetUsername"
       FROM user_audit_logs l
       LEFT JOIN users actor ON actor.id = l.actor_user_id
       LEFT JOIN users target ON target.id = l.target_user_id
       ORDER BY l.created_at DESC
       LIMIT 200`,
    )

    return res.json({
      success: true,
      auditLogs: result.rows,
    })
  } catch (error) {
    console.error('Load user audit logs error:', error)
    return res.status(500).json({
      success: false,
      message: 'Unable to retrieve user audit logs.',
    })
  }
})

export default router
