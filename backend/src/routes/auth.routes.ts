
import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { z } from 'zod'
import { pool } from '../config/database'
import { authenticate } from '../middleware/auth.middleware'

const router = Router()

// Limit repeated login attempts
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

// Login validation
const loginSchema = z.object({
  identifier: z.string().trim().min(1).max(255),
  password: z.string().min(1).max(128),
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
      `SELECT id, username, email, full_name, password_hash, role, is_active
       FROM users
       WHERE (LOWER(username) = LOWER($1)
          OR LOWER(email) = LOWER($1))
       LIMIT 1`,
      [identifier],
    )

    const user = result.rows[0]

    if (!user || !user.is_active) {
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

    const jwtSecret = process.env.JWT_SECRET

    if (!jwtSecret) {
      console.error('JWT_SECRET is not configured.')

      return res.status(500).json({
        success: false,
        message: 'Authentication service is not configured.',
      })
    }

    const token = jwt.sign(
      {
        sub: String(user.id),
        role: user.role,
      },
      jwtSecret,
      { expiresIn: 900 },
    )

    await pool.query(
      'UPDATE users SET last_login_at = CURRENT_TIMESTAMP WHERE id = $1',
      [user.id],
    )

    res.cookie('yema_access_token', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 15 * 60 * 1000,
      path: '/',
    })

    return res.status(200).json({
      success: true,
      message: 'Login successful.',
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        fullName: user.full_name,
        role: user.role,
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

// GET /api/auth/me
// Returns the currently authenticated user
router.get('/me', authenticate, async (_req, res) => {
  try {
    const authUser = res.locals.authUser

    const result = await pool.query(
      `SELECT id, username, email, full_name, role, is_active
       FROM users
       WHERE id = $1`,
      [authUser.id],
    )

    const user = result.rows[0]

    if (!user || !user.is_active) {
      res.clearCookie('yema_access_token', { path: '/' })

      return res.status(401).json({
        success: false,
        message: 'User account is unavailable.',
      })
    }

    return res.status(200).json({
      success: true,
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        fullName: user.full_name,
        role: user.role,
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
// Clears the browser's authentication cookie
router.post('/logout', (_req, res) => {
  res.clearCookie('yema_access_token', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
  })

  return res.status(200).json({
    success: true,
    message: 'Logout successful.',
  })
})

export default router
