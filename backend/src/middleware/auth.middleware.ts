import { Request, Response, NextFunction } from 'express'
import jwt from 'jsonwebtoken'

export interface AuthenticatedUser {
  id: string
  role: string
}

export function authenticate(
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

    res.locals.authUser = {
      id: decoded.sub,
      role: decoded.role,
    } satisfies AuthenticatedUser

    next()
  } catch {
    return res.status(401).json({
      success: false,
      message: 'Invalid or expired authentication token.',
    })
  }
}
