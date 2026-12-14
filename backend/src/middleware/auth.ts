import { Request, Response, NextFunction } from 'express'
import jwt from 'jsonwebtoken'
import type { AuthUser, UserRole } from 'shared-types'
import { config } from '../config/env'
import { runAsDemo } from '../demo/context'
import { demoUnitIds } from '../demo/service'

export interface AuthRequest extends Request {
  user?: AuthUser
}

export function normaliseClientCode(input: string): string {
  return String(input || '').trim().toUpperCase()
}

export function clientCodeFromBusinessUnitCode(code: string): string {
  const clean = String(code || '').trim().toUpperCase()
  if (!clean) return ''
  const dash = clean.indexOf('-')
  return dash > 0 ? clean.slice(0, dash) : clean
}

export function userCanAccessBusinessUnit(req: AuthRequest, businessUnitId: string): boolean {
  const buIds = (req as any).buFilter as string[] | undefined
  if (!businessUnitId || !buIds) return false
  return buIds.includes(businessUnitId)
}

export function authenticate(req: AuthRequest, res: Response, next: NextFunction) {
  const token = req.headers.authorization?.replace('Bearer ', '')
  if (!token) return res.status(401).json({ success: false, message: 'No token provided' })
  try {
    const decoded = jwt.verify(token, config.JWT_SECRET) as AuthUser
    req.user = decoded
  } catch {
    return res.status(401).json({ success: false, message: 'Invalid token' })
  }
  // A demo token can only ever reach the demo schema, and a normal token only the live one.
  if (req.user.demo) return runAsDemo(() => next())
  next()
}

export function requireRole(...roles: UserRole[]) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) return res.status(401).json({ success: false, message: 'Not authenticated' })
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ success: false, message: 'Insufficient permissions' })
    }
    next()
  }
}

// Row-level security: filter data to user's business units (unless ADMIN)
export async function scopeToBusinessUnits(req: AuthRequest, res: Response, next: NextFunction) {
  if (req.user?.demo) {
    try {
      const all = await demoUnitIds()
      const picked = String(req.headers['x-demo-unit'] ?? '')
      ;(req as any).buFilter = picked && all.includes(picked) ? [picked] : all
      ;(req as any).clientCode = req.user.clientCode
      return next()
    } catch {
      return res.status(500).json({ success: false, message: 'The demo workspace is not available.' })
    }
  }
  const buIds = req.user?.businessUnitIds ?? []
  ;(req as any).buFilter = buIds.length > 0 ? buIds : ['__none__']
  ;(req as any).clientCode = req.user?.clientCode || ''
  next()
}
