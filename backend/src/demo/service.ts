import jwt from 'jsonwebtoken'
import { calculateUnit, propagationFromVelocity, type PortfolioRisk } from 'radar-engine'
import { prisma } from '../config/db'
import { config } from '../config/env'
import { verifyPassword } from '../utils/password'
import { DEMO_CLIENT_CODE, DEMO_SCHEMA, runAsDemo } from './context'

const S = `"${DEMO_SCHEMA}"`

/** Checks the separate demo credential. Returns a demo-scoped session, or null. */
export async function demoLogin(email: string, password: string, clientCode: string) {
  if (clientCode !== DEMO_CLIENT_CODE || !email || !password) return null
  return runAsDemo(async () => {
    const user = await prisma.user.findFirst({ where: { email: { equals: email, mode: 'insensitive' } } })
    if (!user || !user.isActive || !(await verifyPassword(password, user.passwordHash))) return null
    const payload = {
      id: user.id, email: user.email, name: user.name, role: user.role,
      clientCode: DEMO_CLIENT_CODE, businessUnitIds: [] as string[], demo: true,
    }
    const token = jwt.sign(payload, config.JWT_SECRET, { expiresIn: '12h' })
    return { token, user: { ...payload, skipIntro: true } }
  })
}

let unitCache: { at: number; ids: string[] } | null = null
export const clearUnitCache = () => { unitCache = null }
export async function demoUnitIds(): Promise<string[]> {
  if (!unitCache || Date.now() - unitCache.at > 30_000) {
    const rows = await prisma.businessUnit.findMany({ where: { isActive: true }, select: { id: true } })
    unitCache = { at: Date.now(), ids: rows.map(r => r.id) }
  }
  return unitCache.ids
}

export interface WorkspaceRisk extends PortfolioRisk {
  businessUnitId: string
  riskId: string
  name: string
  category: string
}

export async function loadWorkspace(unitIds: string[]) {
  const [risks, units] = await Promise.all([
    prisma.$queryRawUnsafe<WorkspaceRisk[]>(
      `SELECT r.id, r."businessUnitId", r."riskId", r.name, r.category::text AS category,
              r.probability, r."impactEur", r.velocity, r.amplification, r."accelerationRate", r."propagationRatio",
              COALESCE(r."cohFactor", 1)::float8 AS "cohFactor",
              COALESCE(p.control_effectiveness, 0.5)::float8 AS "controlEffectiveness",
              COALESCE(p.age_quarters, 0)::int AS "ageQuarters",
              COALESCE(p.ensemble_ratio, 1)::float8 AS "ensembleRatio",
              COALESCE(p.base_lead_months, 6)::float8 AS "baseLeadMonths",
              COALESCE(p.options_base, 0.25)::float8 AS "optionsBase",
              COALESCE(p.p10_ratio, 0.6)::float8 AS "p10Ratio",
              COALESCE(p.p50_ratio, 1)::float8 AS "p50Ratio",
              COALESCE(p.p90_ratio, 1.5)::float8 AS "p90Ratio"
       FROM ${S}."Risk" r LEFT JOIN ${S}.demo_risk_param p ON p.risk_id = r.id
       WHERE r."businessUnitId" = ANY($1::text[]) AND r.status IN ('ACTIVE','MONITORING')`, unitIds),
    prisma.$queryRawUnsafe<Array<{ id: string; name: string; code: string; segment: string; countryCode: string; period: string; thresholdEur: number }>>(
      `SELECT b.id, b.name, b.code, b.segment, b."countryCode", p.last_period AS period,
              COALESCE(p.threshold_eur, 25)::float8 AS "thresholdEur"
       FROM ${S}."BusinessUnit" b LEFT JOIN ${S}.demo_unit_param p ON p.unit_id = b.id
       WHERE b.id = ANY($1::text[]) ORDER BY b.name`, unitIds),
  ])
  return { risks, units }
}

/** Re-runs the portfolio calculation for whole units and stores the outputs. */
export async function recomputeUnits(unitIds: string[]) {
  const ids = [...new Set(unitIds)]
  if (!ids.length) return
  const { risks, units } = await loadWorkspace(ids)
  const rows: any[] = []
  const totals: any[] = []
  for (const u of units) {
    const mine = risks.filter(r => r.businessUnitId === u.id)
    const { psi, results } = calculateUnit(mine, u.thresholdEur)
    let el = 0
    for (const r of mine) {
      const out = results.get(r.id)!
      el += out.expectedLoss
      rows.push({ id: r.id, prob: r.probability, impact: r.impactEur, ...out })
    }
    const ce = mine.length ? mine.reduce((s, r) => s + r.controlEffectiveness, 0) / mine.length : null
    totals.push({ id: u.id, el, psi, ce })
  }
  await prisma.$transaction([
    prisma.$executeRawUnsafe(
      `UPDATE ${S}."Risk" r SET "impactScore"=x."impactScore", "expectedLoss"=x."expectedLoss", "lorentzFactor"=x."lorentzFactor",
         "phaseProximity"=x."phaseProximity", "ewTts"=x."ewTts", "ewTtsLorentz"=x."ewTtsLorentz", "ttsMonths"=x."ttsMonths",
         "freedomIndex"=x."freedomIndex", "urgencyIndex"=x."urgencyIndex", "mcP10"=x."mcP10", "mcP50"=x."mcP50", "mcP90"=x."mcP90",
         priority=x.priority::${S}."RiskPriority"
       FROM jsonb_to_recordset($1::jsonb) AS x(id text, "impactScore" float8, "expectedLoss" float8, "lorentzFactor" float8,
         "phaseProximity" float8, "ewTts" float8, "ewTtsLorentz" float8, "ttsMonths" float8, "freedomIndex" float8,
         "urgencyIndex" float8, "mcP10" float8, "mcP50" float8, "mcP90" float8, priority text)
       WHERE r.id = x.id`, JSON.stringify(rows)),
    prisma.$executeRawUnsafe(
      `UPDATE ${S}."RiskTrajectory" t SET "tConf"=x."tConf", "xConf"=x."xConf", "impactEur"=x.impact, prob=x.prob,
         "impactScore"=x."impactScore", "phaseProx"=x."phaseProximity", "ewTts"=x."ewTts", boundary=x.boundary, "tRaw"=x."ttsMonths"/12
       FROM jsonb_to_recordset($1::jsonb) AS x(id text, prob float8, impact float8, "impactScore" float8, "phaseProximity" float8,
         "ewTts" float8, "tConf" float8, "xConf" float8, boundary text, "ttsMonths" float8)
       WHERE t."riskId" = x.id
         AND t.quarter = (SELECT max(m.quarter) FROM ${S}."RiskTrajectory" m WHERE m."riskId" = x.id)`, JSON.stringify(rows)),
    // Portfolio percentiles move in proportion to the unit's total expected loss.
    prisma.$executeRawUnsafe(
      `UPDATE ${S}."RiskAggregation" a SET "totalExpectedLoss"=x.el,
         "cashFlowAtRisk"=b."cashFlowAtRisk"*x.el/NULLIF(b."totalExpectedLoss",0),
         p10=b.p10*x.el/NULLIF(b."totalExpectedLoss",0), p50=b.p50*x.el/NULLIF(b."totalExpectedLoss",0), p90=b.p90*x.el/NULLIF(b."totalExpectedLoss",0)
       FROM jsonb_to_recordset($1::jsonb) AS x(id text, el float8), ${S}.demo_unit_param u, ${S}."base_RiskAggregation" b
       WHERE u.unit_id = x.id AND a."businessUnitId" = x.id AND a."reportingPeriod" = u.last_period AND b.id = a.id`, JSON.stringify(totals)),
    // RI = 0.35 CE + the other components, so only the change in mean control effectiveness is applied.
    prisma.$executeRawUnsafe(
      `UPDATE ${S}."ResilienceSnapshot" s
         SET "controlEffectiveness" = LEAST(1, GREATEST(0, b."controlEffectiveness" + x.ce - u.base_mean_ce)),
             "resilienceIndex" = LEAST(1, GREATEST(0, b."resilienceIndex" + 0.35 * (x.ce - u.base_mean_ce)))
       FROM jsonb_to_recordset($1::jsonb) AS x(id text, ce float8), ${S}.demo_unit_param u, ${S}."base_ResilienceSnapshot" b
       WHERE x.ce IS NOT NULL AND u.unit_id = x.id AND s."businessUnitId" = x.id AND s."reportingPeriod" = u.last_period AND b.id = s.id`, JSON.stringify(totals)),
  ])
}

export interface RiskEdit { id: string; probability: number; impactEur: number; velocity: number; amplification: number; controlEffectiveness: number }
export interface UnitEdit { id: string; thresholdEur: number }

const LIMITS: Record<string, [number, number]> = {
  probability: [0.001, 1], impactEur: [0, 100000], velocity: [0.2, 24], amplification: [0, 5],
  controlEffectiveness: [0, 1], thresholdEur: [0.1, 100000],
}

export class DemoInputError extends Error {}

function checked(row: any, keys: string[]) {
  if (!row || typeof row.id !== 'string') throw new DemoInputError('Each change needs an id')
  const out: any = { id: row.id }
  for (const k of keys) {
    const v = row[k], [lo, hi] = LIMITS[k]
    if (typeof v !== 'number' || !Number.isFinite(v) || v < lo || v > hi) {
      throw new DemoInputError(`${k} must be a number between ${lo} and ${hi}`)
    }
    out[k] = v
  }
  return out
}

export async function saveEdits(userId: string, rawRisks: any[], rawUnits: any[]) {
  const risks: RiskEdit[] = rawRisks.map(r => checked(r, ['probability', 'impactEur', 'velocity', 'amplification', 'controlEffectiveness']))
  const units: UnitEdit[] = rawUnits.map(u => checked(u, ['thresholdEur']))
  const found = await prisma.risk.findMany({ where: { id: { in: risks.map(r => r.id) } }, select: { id: true, businessUnitId: true } })
  if (found.length !== new Set(risks.map(r => r.id)).size) throw new DemoInputError('One of the risks no longer exists. Reload the workspace.')

  const rows = risks.map(r => ({ ...r, prop: propagationFromVelocity(r.velocity) }))
  await prisma.$transaction([
    prisma.$executeRawUnsafe(
      `UPDATE ${S}."Risk" r SET probability=x.probability, "impactEur"=x."impactEur", velocity=x.velocity,
         amplification=x.amplification, "propagationRatio"=x.prop, "updatedAt"=now()
       FROM jsonb_to_recordset($1::jsonb) AS x(id text, probability float8, "impactEur" float8, velocity float8, amplification float8, prop float8)
       WHERE r.id=x.id`, JSON.stringify(rows)),
    prisma.$executeRawUnsafe(
      `INSERT INTO ${S}.demo_risk_param (risk_id, control_effectiveness)
       SELECT x.id, x."controlEffectiveness" FROM jsonb_to_recordset($1::jsonb) AS x(id text, "controlEffectiveness" float8)
       ON CONFLICT (risk_id) DO UPDATE SET control_effectiveness = EXCLUDED.control_effectiveness`, JSON.stringify(rows)),
    prisma.$executeRawUnsafe(
      `INSERT INTO ${S}.demo_unit_param (unit_id, threshold_eur)
       SELECT x.id, x."thresholdEur" FROM jsonb_to_recordset($1::jsonb) AS x(id text, "thresholdEur" float8)
       ON CONFLICT (unit_id) DO UPDATE SET threshold_eur = EXCLUDED.threshold_eur`, JSON.stringify(units)),
    prisma.auditLog.create({ data: { userId, action: 'DEMO_SAVE', entity: 'Risk', changes: { risks, units } as any } }),
  ])
  await recomputeUnits([...found.map(f => f.businessUnitId), ...units.map(u => u.id)])
}

// Children first, so the same order works for emptying (as listed) and refilling (reversed).
const RESET_TABLES = [
  'RiskAggregationItem', 'RiskAggregation', 'ResilienceSnapshot', 'OpportunityTrajectory', 'Opportunity', 'CrisisTrajectory', 'Crisis',
  'RiskTrajectory', 'RiskControl', 'RiskCorrelation', 'RiskInteraction', 'RiskObjective', 'Objective', 'Risk', 'Calibration',
]

/** Puts every demo table back to the originally loaded data. Logins are not touched. */
export async function resetAll(userId: string) {
  const list = RESET_TABLES.map(t => `${S}."${t}"`).join(', ')
  await prisma.$transaction([
    prisma.$executeRawUnsafe(`TRUNCATE ${list}, ${S}.demo_risk_param, ${S}.demo_unit_param`),
    ...[...RESET_TABLES].reverse().map(t => prisma.$executeRawUnsafe(`INSERT INTO ${S}."${t}" SELECT * FROM ${S}."base_${t}"`)),
    prisma.$executeRawUnsafe(`INSERT INTO ${S}.demo_risk_param SELECT * FROM ${S}.base_demo_risk_param`),
    prisma.$executeRawUnsafe(`INSERT INTO ${S}.demo_unit_param SELECT * FROM ${S}.base_demo_unit_param`),
    prisma.auditLog.create({ data: { userId, action: 'DEMO_RESET', entity: 'Workspace' } }),
  ])
  clearUnitCache()
}
