import type { Request, Response, NextFunction } from 'express'

export const ROLES = [
  'school_admin',
  'registrar',
  'teacher',
  'accountant',
  'cashier',
  'auditor',
] as const

export type Role = (typeof ROLES)[number]

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

function forbidden(res: Response) {
  return res.status(403).json({
    success: false,
    message: 'You do not have permission to perform this action.',
  })
}

/**
 * Allows the request only for the listed roles.
 * Must run after `authenticate`, which loads the current role from the
 * database into `res.locals.authUser`.
 */
export function requireRole(...allowed: Role[]) {
  return (_req: Request, res: Response, next: NextFunction) => {
    const user = res.locals.authUser as { role?: string } | undefined

    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required.',
      })
    }

    if (!allowed.includes(user.role as Role)) {
      return forbidden(res)
    }

    return next()
  }
}

/**
 * Any signed-in user may read (GET/HEAD/OPTIONS).
 * Changing data (POST/PUT/PATCH/DELETE) requires one of the listed roles.
 */
export function requireRoleForWrites(...allowed: Role[]) {
  const check = requireRole(...allowed)

  return (req: Request, res: Response, next: NextFunction) => {
    if (SAFE_METHODS.has(req.method)) {
      return next()
    }

    return check(req, res, next)
  }
}

/**
 * Reads need one set of roles, writes another (for example the auditor can
 * read the books but never change them).
 */
export function requireAccess(readRoles: Role[], writeRoles: Role[]) {
  const read = requireRole(...readRoles)
  const write = requireRole(...writeRoles)

  return (req: Request, res: Response, next: NextFunction) =>
    SAFE_METHODS.has(req.method) ? read(req, res, next) : write(req, res, next)
}
