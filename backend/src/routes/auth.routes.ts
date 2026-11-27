import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import bcrypt from 'bcryptjs'
import { z } from 'zod'
import { pool } from '../config/database'
import { authenticate } from '../middleware/auth.middleware'
import { clearSession, issueSession } from '../config/session'

const router = Router()

// Compared against when an account does not exist, so that a login attempt
// takes about the same time whether or not the username is valid.
const TIMING_EQUALIZER_HASH = bcrypt.hashSync('yema-timing-equalizer', 12)

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many login attempts. Please try again later.',
  },
})

// Limits guesses of the current password from a signed-in session.
// Keyed by user id (set by `authenticate`), not by IP address.
const changePasswordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (_req, res) => `user:${res.locals.authUser?.id ?? 'anonymous'}`,
  message: {
    success: false,
    message: 'Too many password change attempts. Please try again later.',
  },
})

const loginSchema = z.object({
  identifier: z.string().trim().min(1).max(255),
  password: z.string().min(1).max(128),
})

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(12).max(128),
})

// POST /api/auth/login
router.post('/login', loginLimiter, async (req, res) => {
  try {
    const validation = loginSchema.safeParse(req.body)

    if (!validation.success) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid username or email and password.',
      })
    }

    const { identifier, password } = validation.data

    const result = await pool.query(
      `SELECT id, username, email, full_name, password_hash,
              role, is_active, must_change_password
       FROM users
       WHERE (LOWER(username) = LOWER($1)
          OR LOWER(email) = LOWER($1))
       LIMIT 1`,
      [identifier],
    )

    const user = result.rows[0]

    if (!user || !user.is_active) {
      await bcrypt.compare(password, TIMING_EQUALIZER_HASH)

      return res.status(401).json({
        success: false,
        message: 'Invalid username/email or password.',
      })
    }

    const passwordMatches = await bcrypt.compare(
      password,
      user.password_hash,
    )

    if (!passwordMatches) {
      return res.status(401).json({
        success: false,
        message: 'Invalid username/email or password.',
      })
    }

    const issued = issueSession(res, {
      id: user.id,
      role: user.role,
      mustChangePassword: user.must_change_password,
    })

    if (!issued) {
      console.error('JWT_SECRET is not configured.')

      return res.status(500).json({
        success: false,
        message: 'Authentication service is not configured.',
      })
    }

    await pool.query(
      'UPDATE users SET last_login_at = CURRENT_TIMESTAMP WHERE id = $1',
      [user.id],
    )

    return res.status(200).json({
      success: true,
      message: user.must_change_password
        ? 'Login successful. Please change your password to continue.'
        : 'Login successful.',
      mustChangePassword: user.must_change_password,
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        fullName: user.full_name,
        role: user.role,
        mustChangePassword: user.must_change_password,
      },
    })
  } catch (error) {
    console.error('Login error:', error)

    return res.status(500).json({
      success: false,
      message: 'An unexpected error occurred during login.',
    })
  }
})

// POST /api/auth/change-password
router.post(
  '/change-password',
  authenticate,
  changePasswordLimiter,
  async (req, res) => {
    try {
      if (!process.env.JWT_SECRET) {
        console.error('JWT_SECRET is not configured.')

        return res.status(500).json({
          success: false,
          message: 'Authentication service is not configured.',
        })
      }

      const validation = changePasswordSchema.safeParse(req.body)

      if (!validation.success) {
        return res.status(400).json({
          success: false,
          message: 'New password must contain between 12 and 128 characters.',
        })
      }

      const { currentPassword, newPassword } = validation.data
      const authUser = res.locals.authUser

      const result = await pool.query(
        `SELECT id, password_hash, is_active
         FROM users
         WHERE id = $1`,
        [authUser.id],
      )

      const user = result.rows[0]

      if (!user || !user.is_active) {
        clearSession(res)

        return res.status(401).json({
          success: false,
          message: 'User account is unavailable.',
        })
      }

      const passwordMatches = await bcrypt.compare(
        currentPassword,
        user.password_hash,
      )

      if (!passwordMatches) {
        return res.status(400).json({
          success: false,
          message: 'Current password is incorrect.',
        })
      }

      const samePassword = await bcrypt.compare(
        newPassword,
        user.password_hash,
      )

      if (samePassword) {
        return res.status(400).json({
          success: false,
          message:
            'Your new password must be different from your current password.',
        })
      }

      const passwordHash = await bcrypt.hash(newPassword, 12)

      await pool.query(
        `UPDATE users
         SET password_hash = $1,
             must_change_password = FALSE,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $2`,
        [passwordHash, authUser.id],
      )

      // Issue a new token without the first-login restriction.
      issueSession(res, {
        id: user.id,
        role: authUser.role,
        mustChangePassword: false,
      })

      return res.status(200).json({
        success: true,
        message: 'Password changed successfully. You can now access Yema.',
        mustChangePassword: false,
      })
    } catch (error) {
      console.error('Change password error:', error)

      return res.status(500).json({
        success: false,
        message: 'Unable to change password.',
      })
    }
  },
)

// GET /api/auth/me
router.get('/me', authenticate, async (_req, res) => {
  try {
    const authUser = res.locals.authUser

    const result = await pool.query(
      `SELECT id, username, email, full_name, role,
              is_active, must_change_password
       FROM users
       WHERE id = $1`,
      [authUser.id],
    )

    const user = result.rows[0]

    if (!user || !user.is_active) {
      clearSession(res)

      return res.status(401).json({
        success: false,
        message: 'User account is unavailable.',
      })
    }

    return res.status(200).json({
      success: true,
      mustChangePassword: user.must_change_password,
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        fullName: user.full_name,
        role: user.role,
        mustChangePassword: user.must_change_password,
      },
    })
  } catch (error) {
    console.error('Profile lookup error:', error)

    return res.status(500).json({
      success: false,
      message: 'Unable to retrieve user profile.',
    })
  }
})

// POST /api/auth/logout
router.post('/logout', (_req, res) => {
  clearSession(res)

  return res.status(200).json({
    success: true,
    message: 'Logout successful.',
  })
})

export default router
