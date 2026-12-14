/**
 * Unit-portfolio RADAR calculation used by the demo workspace.
 *
 * Deterministic and dependency-free, so the browser (live recalculation while a
 * number is being edited) and the API (what gets saved) run exactly the same code.
 *
 * Differences from calculateEWTTS(): impact enters as the 1-10 log score, and
 * psi is the unit's expected loss divided by its portfolio appetite, so one edit
 * moves every other risk in the same unit.
 */
export interface PortfolioRisk {
  id: string
  probability: number
  impactEur: number
  velocity: number
  amplification: number
  accelerationRate: number
  propagationRatio: number
  cohFactor: number
  controlEffectiveness: number
  ageQuarters: number
  ensembleRatio: number
  baseLeadMonths: number
  optionsBase: number
  p10Ratio: number
  p50Ratio: number
  p90Ratio: number
}

export interface PortfolioResult {
  impactScore: number
  expectedLoss: number
  lorentzFactor: number
  phaseProximity: number
  ewTts: number
  ewTtsLorentz: number
  ttsMonths: number
  freedomIndex: number
  urgencyIndex: number
  mcP10: number
  mcP50: number
  mcP90: number
  priority: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'MONITOR'
  tConf: number
  xConf: number
  boundary: 'VALID' | 'CROSSED'
}

export const PORTFOLIO = { beta: 2, gamma: 3, horizon: 16.67, appetiteMultiple: 4 }

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

export const velocityFromMonths = (months: number) => 12 / clamp(months, 0.5, 60)
export const propagationFromVelocity = (velocity: number) => Math.min(0.95, velocity / 24)

export function portfolioPsi(risks: Array<{ probability: number; impactEur: number }>, thresholdEur: number): number {
  const el = risks.reduce((s, r) => s + r.probability * r.impactEur, 0)
  return el / (PORTFOLIO.appetiteMultiple * Math.max(thresholdEur, 0.001))
}

export function priorityFor(ewTts: number): PortfolioResult['priority'] {
  const h = PORTFOLIO.horizon
  if (ewTts >= 2 * h) return 'CRITICAL'
  if (ewTts >= h) return 'HIGH'
  if (ewTts >= h / 2) return 'MEDIUM'
  if (ewTts >= h / 6) return 'LOW'
  return 'MONITOR'
}

export function calculatePortfolioRisk(r: PortfolioRisk, psi: number): PortfolioResult {
  const impactScore = clamp(2 * Math.log(Math.max(r.impactEur, 0) + 1), 1, 10)
  const ttsMonths = 12 / Math.max(r.velocity, 0.01)
  const prop = clamp(r.propagationRatio, 0, 0.95)
  const lorentzFactor = 1 / Math.sqrt(1 - prop * prop)
  const ampTerm = 1 + r.amplification * Math.exp(clamp(r.accelerationRate, -0.3, 0.3) * Math.min(r.ageQuarters + 1, 4))
  const criticality = 1 + PORTFOLIO.beta * Math.pow(Math.min(psi, 1.5), PORTFOLIO.gamma)
  const phaseProximity = 1 / (1 - 0.5 * Math.min(psi, 1))
  const tts = r.probability * impactScore * r.velocity * ampTerm * lorentzFactor * criticality
  const ewTts = tts * r.ensembleRatio * r.cohFactor * phaseProximity

  const lead = r.baseLeadMonths * (0.5 + impactScore / 10) * (1.5 - r.controlEffectiveness)
  const options = clamp(0.5 * r.controlEffectiveness + r.optionsBase, 0, 1)
  const freedomIndex = options * clamp((ttsMonths - lead) / ttsMonths, 0, 1)

  const t = ttsMonths / 12
  const x = -lead / 12
  return {
    impactScore,
    expectedLoss: r.probability * r.impactEur,
    lorentzFactor,
    phaseProximity,
    ewTts,
    ewTtsLorentz: ewTts * lorentzFactor,
    ttsMonths,
    freedomIndex,
    urgencyIndex: ewTts * (1 - freedomIndex),
    mcP10: tts * r.p10Ratio,
    mcP50: tts * r.p50Ratio,
    mcP90: tts * r.p90Ratio,
    priority: priorityFor(ewTts),
    tConf: (Math.atan(t + x) + Math.atan(t - x)) / Math.PI,
    xConf: (Math.atan(t + x) - Math.atan(t - x)) / Math.PI,
    boundary: t > Math.abs(x) ? 'VALID' : 'CROSSED',
  }
}

export function calculateUnit(risks: PortfolioRisk[], thresholdEur: number) {
  const psi = portfolioPsi(risks, thresholdEur)
  return { psi, results: new Map(risks.map(r => [r.id, calculatePortfolioRisk(r, psi)])) }
}
