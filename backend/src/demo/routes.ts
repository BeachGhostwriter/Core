import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import { authenticate, requireRole, normaliseClientCode, type AuthRequest } from '../middleware/auth'
import { isDemoRequest } from './context'
import { demoLogin, demoUnitIds, loadWorkspace, saveEdits, resetAll, DemoInputError } from './service'
import { prisma } from '../config/db'

export const demoRoutes = Router()

export const passwordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, max: 20, skipSuccessfulRequests: true,
  message: { success: false, message: 'Too many attempts. Wait 15 minutes and try again.' },
})

demoRoutes.use(authenticate)

// A signed-in admin opens the demo workspace with the separate demo password.
// Failures are 403, not 401: the browser treats a 401 as "your normal session ended".
demoRoutes.post('/login', passwordLimiter, requireRole('ADMIN'), async (req: AuthRequest, res) => {
  try {
    const { email, password, clientCode } = req.body ?? {}
    const session = await demoLogin(String(email ?? '').trim(), String(password ?? ''), normaliseClientCode(clientCode))
    if (!session) return res.status(403).json({ success: false, message: 'The demo email, password or client code is not correct.' })
    res.json({ success: true, data: session })
  } catch {
    res.status(500).json({ success: false, message: 'The demo workspace could not be opened.' })
  }
})

// Everything below works only with a demo token.
demoRoutes.use((_req, res, next) => {
  if (!isDemoRequest()) return res.status(403).json({ success: false, message: 'Open the demo workspace first.' })
  next()
})

demoRoutes.get('/units', async (_req, res) => {
  try {
    const { units } = await loadWorkspace(await demoUnitIds())
    const counts = await prisma.risk.groupBy({ by: ['businessUnitId'], _count: true })
    const byUnit = new Map(counts.map(c => [c.businessUnitId, c._count]))
    res.json({ success: true, data: units.map(u => ({ ...u, risks: byUnit.get(u.id) ?? 0 })) })
  } catch (e: any) { res.status(500).json({ success: false, message: e.message }) }
})

demoRoutes.get('/workspace', async (req, res) => {
  try {
    const unit = String(req.query.unit ?? '')
    const all = await demoUnitIds()
    if (!all.includes(unit)) return res.status(404).json({ success: false, message: 'Unit not found' })
    const { risks, units } = await loadWorkspace([unit])
    const history = await prisma.riskTrajectory.findMany({
      where: { riskId: { in: risks.map(r => r.id) } },
      select: { riskId: true, quarter: true, ewTts: true, prob: true, impactEur: true },
      orderBy: { quarter: 'asc' },
    })
    res.json({ success: true, data: { unit: units[0], risks, history } })
  } catch (e: any) { res.status(500).json({ success: false, message: e.message }) }
})

demoRoutes.post('/save', requireRole('ADMIN'), async (req: AuthRequest, res) => {
  try {
    const risks = Array.isArray(req.body?.risks) ? req.body.risks : []
    const units = Array.isArray(req.body?.units) ? req.body.units : []
    if (!risks.length && !units.length) return res.status(400).json({ success: false, message: 'Nothing to save' })
    await saveEdits(req.user!.id, risks, units)
    res.json({ success: true, data: { risks: risks.length, units: units.length } })
  } catch (e: any) {
    res.status(e instanceof DemoInputError ? 400 : 500).json({ success: false, message: e instanceof DemoInputError ? e.message : 'Save failed. Nothing was changed.' })
  }
})

demoRoutes.post('/reset', requireRole('ADMIN'), async (req: AuthRequest, res) => {
  try {
    await resetAll(req.user!.id)
    res.json({ success: true })
  } catch { res.status(500).json({ success: false, message: 'Reset failed. Nothing was changed.' }) }
})
