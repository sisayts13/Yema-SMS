import { Request, Response, NextFunction } from 'express'
import jwt from 'jsonwebtoken'
import { pool } from '../config/database'
import {
  SESSION_COOKIE,
  SESSION_MAX_AGE_SECONDS,
  SESSION_REFRESH_WINDOW_SECONDS,
  clearSession,
  issueSession,
} from '../config/session'

export interface AuthenticatedUser {
  id: string
  role: string
  mustChangePassword: boolean
}

// The only endpoints a user can reach while a password change is pending.
const PASSWORD_CHANGE_ALLOWED_PATHS = new Set([
  '/api/auth/change-password',
  '/api/auth/me',
])

export async function authenticate(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const token = req.cookies?.[SESSION_COOKIE]
    const secret = process.env.JWT_SECRET

    if (!secret) {
      return res.status(500).json({
        success: false,
        message: 'Authentication service is not configured.',
      })
    }

    if (!token) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required.',
      })
    }

    const decoded = jwt.verify(token, secret, { algorithms: ['HS256'] })

    if (
      typeof decoded === 'string' ||
      typeof decoded.sub !== 'string' ||
      !/^\d+$/.test(decoded.sub)
    ) {
      return res.status(401).json({
        success: false,
        message: 'Invalid authentication token.',
      })
    }

    // The database is the source of truth for the account status, the role
    // and the password requirement. The role inside the token is never
    // trusted, so a demotion or deactivation takes effect immediately.
    const result = await pool.query(
      `SELECT role, is_active, must_change_password
       FROM users
       WHERE id = $1`,
      [decoded.sub],
    )

    const user = result.rows[0]

    if (!user || !user.is_active) {
      clearSession(res)

      return res.status(401).json({
        success: false,
        message: 'User account is unavailable.',
      })
    }

    const authUser: AuthenticatedUser = {
      id: decoded.sub,
      role: user.role,
      mustChangePassword: Boolean(user.must_change_password),
    }

    res.locals.authUser = authUser

    // Rolling session: renew the token while the user is active, up to the
    // absolute lifetime cap measured from the original sign-in.
    const now = Math.floor(Date.now() / 1000)
    const expiresAt = typeof decoded.exp === 'number' ? decoded.exp : 0
    const sessionStart =
      typeof decoded.sst === 'number'
        ? decoded.sst
        : typeof decoded.iat === 'number'
          ? decoded.iat
          : now

    if (
      expiresAt - now < SESSION_REFRESH_WINDOW_SECONDS &&
      now - sessionStart < SESSION_MAX_AGE_SECONDS
    ) {
      issueSession(res, authUser, sessionStart)
    }

    // Block everything except the password-change endpoints until the
    // password has been changed. The full path is used so that a route with
    // the same name in another router cannot bypass this check.
    const fullPath = (req.baseUrl + req.path).replace(/\/+$/, '')

    if (
      authUser.mustChangePassword &&
      !PASSWORD_CHANGE_ALLOWED_PATHS.has(fullPath)
    ) {
      return res.status(403).json({
        success: false,
        code: 'PASSWORD_CHANGE_REQUIRED',
        message: 'You must change your password before accessing the system.',
      })
    }

    return next()
  } catch (error) {
    if (
      error instanceof jwt.JsonWebTokenError ||
      error instanceof jwt.TokenExpiredError
    ) {
      return res.status(401).json({
        success: false,
        message: 'Invalid or expired authentication token.',
      })
    }

    console.error('Authentication middleware error:', error)

    return res.status(500).json({
      success: false,
      message: 'Unable to verify authentication.',
    })
  }
}
