import { Request, Response } from 'express'
import bcrypt from 'bcryptjs'
import crypto from 'crypto'
import jwt from 'jsonwebtoken'
import { prisma } from '../config/db'
import { config } from '../config/env'
import type { AuthRequest } from '../middleware/auth'
import { clientCodeFromBusinessUnitCode, normaliseClientCode } from '../middleware/auth'

// Some users were migrated from an earlier scrypt-hashed login system
// (format: "salt:hashHex") rather than created here with bcrypt. Accept both.
async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  if (storedHash.startsWith('$2')) {
    return bcrypt.compare(password, storedHash)
  }
  const [salt, hashHex] = storedHash.split(':')
  if (!salt || !hashHex) return false
  const hash = crypto.scryptSync(password, salt, 64)
  const storedBuf = Buffer.from(hashHex, 'hex')
  if (storedBuf.length !== hash.length) return false
  return crypto.timingSafeEqual(storedBuf, hash)
}

export async function login(req: Request, res: Response) {
  try {
    const { email, password, clientCode } = req.body
    const tenantCode = normaliseClientCode(clientCode)
    if (!tenantCode) return res.status(400).json({ success: false, message: 'Client code is required' })

    const user = await prisma.user.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } },
      include: { businessUnitMemberships: { select: { businessUnitId: true, businessUnit: { select: { code: true } } } } },
    })
    if (!user || !user.isActive) return res.status(401).json({ success: false, message: 'Invalid credentials' })
    const valid = await verifyPassword(password, user.passwordHash)
    if (!valid) return res.status(401).json({ success: false, message: 'Invalid credentials' })

    const scopedMemberships = user.businessUnitMemberships.filter((m: any) => {
      const code = clientCodeFromBusinessUnitCode(m.businessUnit.code)
      return code === tenantCode
    })
    if (scopedMemberships.length === 0) {
      return res.status(403).json({ success: false, message: 'No access for selected client code' })
    }

    const payload = {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      clientCode: tenantCode,
      businessUnitIds: scopedMemberships.map((m: any) => m.businessUnitId),
    }
    const secret = config.JWT_SECRET
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const token = jwt.sign(payload, secret, { expiresIn: '7d' } as any)
    res.json({ success: true, data: { token, user: { ...payload, skipIntro: user.skipIntro } } })
  } catch (err) {
    res.status(500).json({ success: false, message: 'Login failed' })
  }
}

export async function me(req: AuthRequest, res: Response) {
  if (!req.user) return res.status(401).json({ success: false, message: 'Not authenticated' })
  const user = await prisma.user.findUnique({ where: { id: req.user.id }, select: { skipIntro: true, isActive: true } })
  if (!user || !user.isActive) return res.status(401).json({ success: false, message: 'Invalid session' })
  res.json({ success: true, data: { ...req.user, skipIntro: user.skipIntro } })
}

export async function updatePreferences(req: AuthRequest, res: Response) {
  if (!req.user) return res.status(401).json({ success: false, message: 'Not authenticated' })
  try {
    const { skipIntro } = req.body
    const data: { skipIntro?: boolean } = {}
    if (typeof skipIntro === 'boolean') data.skipIntro = skipIntro
    const user = await prisma.user.update({ where: { id: req.user.id }, data, select: { skipIntro: true } })
    res.json({ success: true, data: user })
  } catch (err) {
    res.status(400).json({ success: false, message: 'Failed to update preferences' })
  }
}

export async function logout(_req: Request, res: Response) {
  res.json({ success: true, message: 'Logged out' })
}

export async function refreshToken(req: Request, res: Response) {
  res.status(501).json({ success: false, message: 'Not implemented' })
}
