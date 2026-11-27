import type { Response } from 'express'
import jwt from 'jsonwebtoken'

export const SESSION_COOKIE = 'yema_access_token'

// A session token is valid for 15 minutes.
export const SESSION_TTL_SECONDS = 15 * 60

// While the user is active, the token is renewed once fewer than this many
// seconds remain, so people are not signed out in the middle of their work.
export const SESSION_REFRESH_WINDOW_SECONDS = 5 * 60

// Hard cap: a session can never be renewed beyond this age since sign-in.
export const SESSION_MAX_AGE_SECONDS = 12 * 60 * 60

export interface SessionUser {
  id: string | number
  role: string
  mustChangePassword: boolean
}

function cookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path: '/',
  }
}

/**
 * Signs a session token and sets it as an HTTP-only cookie.
 * `sessionStart` (seconds since epoch) is preserved when a session is renewed
 * so that the absolute lifetime cap keeps counting from the original sign-in.
 * Returns false when JWT_SECRET is not configured.
 */
export function issueSession(
  res: Response,
  user: SessionUser,
  sessionStart?: number,
): boolean {
  const secret = process.env.JWT_SECRET

  if (!secret) {
    return false
  }

  const now = Math.floor(Date.now() / 1000)

  const token = jwt.sign(
    {
      sub: String(user.id),
      role: user.role,
      mustChangePassword: user.mustChangePassword,
      sst: sessionStart ?? now,
    },
    secret,
    { algorithm: 'HS256', expiresIn: SESSION_TTL_SECONDS },
  )

  res.cookie(SESSION_COOKIE, token, {
    ...cookieOptions(),
    maxAge: SESSION_TTL_SECONDS * 1000,
  })

  return true
}

export function clearSession(res: Response) {
  res.clearCookie(SESSION_COOKIE, cookieOptions())
}
