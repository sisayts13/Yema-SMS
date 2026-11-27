
import { Request, Response, NextFunction } from 'express'
import jwt from 'jsonwebtoken'
import { pool } from '../config/database'

export interface AuthenticatedUser {
  id: string
  role: string
  mustChangePassword: boolean
}

export async function authenticate(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const token = req.cookies?.yema_access_token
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

    const decoded = jwt.verify(token, secret)

    if (
      typeof decoded === 'string' ||
      typeof decoded.sub !== 'string' ||
      typeof decoded.role !== 'string'
    ) {
      return res.status(401).json({
        success: false,
        message: 'Invalid authentication token.',
      })
    }

    // Always verify the current account status and password requirement.
    const result = await pool.query(
      `SELECT is_active, must_change_password
       FROM users
       WHERE id = $1`,
      [decoded.sub],
    )

    const user = result.rows[0]

    if (!user || !user.is_active) {
      res.clearCookie('yema_access_token', { path: '/' })

      return res.status(401).json({
        success: false,
        message: 'User account is unavailable.',
      })
    }

    const mustChangePassword = Boolean(user.must_change_password)

    res.locals.authUser = {
      id: decoded.sub,
      role: decoded.role,
      mustChangePassword,
    } satisfies AuthenticatedUser

    // Permit the password-change endpoint and profile lookup.
    // Block all other protected endpoints until the password is changed.
    if (
      mustChangePassword &&
      req.path !== '/change-password' &&
      req.path !== '/me'
    ) {
      return res.status(403).json({
        success: false,
        code: 'PASSWORD_CHANGE_REQUIRED',
        message: 'You must change your password before accessing the system.',
      })
    }

    return next()
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError ||
        error instanceof jwt.TokenExpiredError) {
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
