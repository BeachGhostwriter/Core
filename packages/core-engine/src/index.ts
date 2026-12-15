/**
 * CORE Engine — TTS & OTS calculations
 * Implements: White Paper CORE© v4.1 (December 2026), Sections 3, 4 and 6
 *
 * TTS(t) = {[L × I × V × (1 + A × G(t))] / √(1 − (v/v_max)²)} × [1 + β × (ψ/ψ_c)^γ]
 *   I  — EBITDA-anchored impact bands: I_fin = 2·log_b(€M), b = CT^(1/4); I = max(I_fin, nonfinancial)
 *   V  — 1/TTI, TTI benchmarked at intake and re-measured each review
 *   G  — cumulative growth G_k = G_(k−1)·exp(α_k·Δt), α credibility-weighted
 *   v/v_max — T_resp·(1 + CII)/TTI (culture-adjusted response time over time left)
 *   ψ  — weighted previous-period TTS / RA, ψ_c = 1
 * OTS(t) = {[P × B × U × (1 + S × exp(σ·t))] / √(1 + (d/d_min)²)} × [1 + k × (R/R_opt)^λ]
 */

import type { CoreInputs, CalibrationParams, TTSResult } from 'shared-types'

export const DEFAULT_CALIBRATION: CalibrationParams = {
  vMax: 1.0,
  psiC: 1.0,            // v4.1: ψ normalised so that ψ_c = 1
  beta: 2.0,
  gamma: 3.0,
  alpha: 0.15,          // benchmark α₀ per quarter when none supplied
  delta: 0.25,          // FORGE sigmoid width on normalised ψ
  ttsHorizon: 5.0,      // v4.1: risk appetite RA on the TTS scale
  kappaCoh: 0.2,
  alphaWeight: 0.5,     // ω in F = F_s^ω × F_t^(1−ω)
  asymmetryFactor: 1.4, // OT = RA × AF
  criticalThresholdEur: 30,
  aRef: 0.25,
  cvRef: 0.25,
  credN0: 2,
  dtYears: 0.25,
  psi0: 0.5,
  crisisMultiple: 3,
}

const cal = (c: CalibrationParams) => ({ ...DEFAULT_CALIBRATION, ...c })

// ── Impact bands (CORE §3.2.1) ───────────────────────────────

/** Band base b = CT^(1/4) and rounded band upper edges b^k (edge 4 = CT). */
export function impactBands(criticalThresholdEur: number = 30): { base: number; edges: number[] } {
  const base = Math.pow(criticalThresholdEur, 0.25)
  const edges = [1, 2, 3, 4, 5].map((k) => {
    if (k === 4) return criticalThresholdEur
    const f = Math.pow(base, k)
    const digits = Math.floor(Math.log10(f))
    const m = Math.pow(10, digits)
    return Math.round(f / m) * m
  })
  return { base, edges }
}

/**
 * Financial impact score I_fin = 2 · ln(€M) / ln(b), clamped to [0, 10].
 * A loss equal to CT scores 8; b⁵ scores 10. (v4.0 used MIN(10, MAX(1, 2·LN(€M+1))).)
 */
export function normaliseImpact(impactEur: number, criticalThresholdEur: number = 30): number {
  if (impactEur <= 1) return 0
  const b = Math.pow(criticalThresholdEur, 0.25)
  return Math.max(0, Math.min(10, (2 * Math.log(impactEur)) / Math.log(b)))
}

/** Impact band (1–5) of a € amount. */
export function impactBand(impactEur: number, criticalThresholdEur: number = 30): number {
  const { edges } = impactBands(criticalThresholdEur)
  for (let k = 0; k < 4; k++) if (impactEur <= edges[k]) return k + 1
  return 5
}

// ── Controls (CORE §3.2.2) ───────────────────────────────────

/** CE = 1 − ∏(1 − s·q) */
export function controlEffectiveness(controls: Array<{ strength: number; quality: number }> = []): number {
  return 1 - controls.reduce((p, c) => p * (1 - c.strength * c.quality), 1)
}

// ── Velocity, acceleration, culture (CORE §3.3–3.4) ──────────

/** Observed acceleration per quarter: compression of TTI beyond calendar time. */
export function observedAcceleration(ttiPrev: number, ttiNow: number, dtYears: number = 0.25): number {
  const expected = ttiPrev - dtYears
  if (expected <= 0 || ttiNow <= 0) return 0.6
  return Math.max(-0.3, Math.min(0.6, Math.log(expected / ttiNow) / (dtYears / 0.25)))
}

/** Measurement cycle: credibility-weighted α_k and cumulative growth G_k for every review. */
export function accelerationSeries(
  ttiHistory: number[],
  alpha0: number,
  calib: CalibrationParams = DEFAULT_CALIBRATION,
): Array<{ k: number; tti: number; alphaObs: number | null; z: number; alpha: number; growth: number }> {
  const c = cal(calib)
  const out: Array<{ k: number; tti: number; alphaObs: number | null; z: number; alpha: number; growth: number }> = []
  const obs: number[] = []
  let G = 1
  ttiHistory.forEach((tti, k) => {
    let alphaObs: number | null = null
    if (k > 0) {
      alphaObs = observedAcceleration(ttiHistory[k - 1], tti, c.dtYears!)
      obs.push(alphaObs)
    }
    const recent = obs.slice(-4)
    const z = obs.length / (obs.length + c.credN0!)
    const mean = recent.length ? recent.reduce((s, v) => s + v, 0) / recent.length : 0
    const alpha = obs.length ? z * mean + (1 - z) * alpha0 : alpha0
    if (k > 0) G *= Math.exp(alpha * (c.dtYears! / 0.25))
    out.push({ k, tti, alphaObs, z, alpha, growth: G })
  })
  return out
}

/** Culture Inertia Index CII = 1 − (0.30·DS + 0.25·EF + 0.25·IQ + 0.20·RE). */
export function cultureInertiaIndex(p: { decisionSpeed: number; escalationFidelity: number; implementationQuality: number; responseEfficiency: number }): number {
  return 1 - (0.30 * p.decisionSpeed + 0.25 * p.escalationFidelity + 0.25 * p.implementationQuality + 0.20 * p.responseEfficiency)
}

/** v/v_max = min(cap, T_resp·(1 + CII)/TTI). */
export function responseRatio(responseTimeYears: number, cii: number, ttiYears: number, cap: number = 0.99): number {
  return Math.min(cap, (responseTimeYears * (1 + cii)) / ttiYears)
}

/** Cascade coefficient A = min(3, N·S̄·P). */
export function cascadeCoefficient(nDownstream: number, avgSeverity01: number, pTransmission: number): number {
  return Math.min(3, nDownstream * avgSeverity01 * pTransmission)
}

/** System load ψ = Σ w·TTS_(k−1) / Σ w / RA (ψ_c = 1). */
export function calculateSystemCriticality(previousScores: number[], weights?: number[], riskAppetite: number = 5): number {
  if (previousScores.length === 0) return DEFAULT_CALIBRATION.psi0!
  const w = weights ?? previousScores.map(() => 1)
  const sw = w.reduce((s, v) => s + v, 0)
  return previousScores.reduce((s, r, i) => s + w[i] * r, 0) / sw / riskAppetite
}

// ── TTS (CORE §3.1) ──────────────────────────────────────────

/** TTS from already-resolved inputs (I score, V, A, G, v/v_max, ψ). */
export function ttsFromResolved(L: number, I: number, V: number, A: number, G: number, vr: number, psi: number, calib: CalibrationParams = DEFAULT_CALIBRATION): number {
  const c = cal(calib)
  return (L * I * V * (1 + A * G)) / Math.sqrt(1 - Math.min(vr, 0.99) ** 2) * (1 + c.beta * Math.pow(psi / (c.psiC || 1), c.gamma))
}

function ttsCore(L: number, I: number, V: number, A: number, G: number, vr: number, psi: number, c: CalibrationParams) {
  const baseScore = L * I * V
  const amplified = baseScore * (1 + A * G)
  const lorentzFactor = 1 / Math.sqrt(1 - Math.min(vr, 0.99) ** 2)
  const afterLorentz = amplified * lorentzFactor
  const criticalityMultiplier = 1 + c.beta * Math.pow(psi / (c.psiC || 1), c.gamma)
  return { baseScore, amplified, lorentzFactor, afterLorentz, criticalityMultiplier, tts: afterLorentz * criticalityMultiplier }
}

/**
 * Full TTS — 4 steps (CORE §3.1). Returns inherent TTS in `tts` and, when controls are
 * supplied, the residual TTS in `residualTts`.
 *
 * Backward compatible: if v4.1 inputs are absent the legacy velocity / accelerationRate /
 * propagationRatio inputs are used directly, with G = exp(α·t).
 */
export function calculateTTS(
  inputs: CoreInputs,
  calibIn: CalibrationParams = DEFAULT_CALIBRATION,
  systemCriticality: number = DEFAULT_CALIBRATION.psi0!,
  timeQuarters: number = 0,
): TTSResult {
  const c = cal(calibIn)
  const CT = c.criticalThresholdEur!
  const iFin = normaliseImpact(inputs.impactEur, CT)
  const iNon = inputs.nonFinancialBand ? 2 * inputs.nonFinancialBand - 1 : 0
  const impactScore = inputs.impactScore ?? Math.max(iFin, iNon)

  // velocity, acceleration and culture
  let V = inputs.velocity
  let alpha = inputs.accelerationRate
  let G = Math.exp(alpha * (inputs.timeQuarters ?? timeQuarters))
  if (inputs.ttiHistory && inputs.ttiHistory.length) {
    const series = accelerationSeries(inputs.ttiHistory, inputs.alpha0 ?? c.alpha, c)
    const last = series[series.length - 1]
    V = 1 / last.tti; alpha = last.alpha; G = last.growth
  }
  const tti = V > 0 ? 1 / V : Infinity
  const vr = inputs.responseTimeYears !== undefined
    ? responseRatio(inputs.responseTimeYears, inputs.cii ?? 0, tti)
    : Math.min(inputs.propagationRatio, 0.99)
  const A = inputs.cascade ? cascadeCoefficient(inputs.cascade.nDownstream, inputs.cascade.avgSeverity01, inputs.cascade.pTransmission) : inputs.amplification

  const L = inputs.probability
  const inh = ttsCore(L, impactScore, V, A, G, vr, systemCriticality, c)

  // residual (controls)
  const ceP = controlEffectiveness(inputs.preventiveControls)
  const ceM = controlEffectiveness(inputs.mitigatingControls)
  const Lres = L * (1 - ceP)
  const eurRes = inputs.impactEur * (1 - ceM)
  const iRes = inputs.impactScore !== undefined ? inputs.impactScore * (1 - ceM) : Math.max(normaliseImpact(eurRes, CT), iNon * (1 - ceM))
  const res = ttsCore(Lres, iRes, V, A, G, vr, systemCriticality, c)

  return {
    ...inh,
    impactScore,
    expectedLoss: L * inputs.impactEur,
    residualTts: res.tts,
    residualExpectedLoss: Lres * eurRes,
    growthFactor: G,
    accelerationUsed: alpha,
    propagationRatioUsed: vr,
  }
}

// ── Phase Index (CORE §3.5) ──────────────────────────────────

/** Phase Index = max(0, (S_k − 2S_(k−1) + S_(k−2))/S_(k−1))/a_ref + CV/CV_ref. */
export function phaseIndex(history: [number, number, number], cv: number = 0, aRef: number = 0.25, cvRef: number = 0.25): { phaseIndex: number; curvature: number } {
  const [s2, s1, s0] = history
  const curvature = s1 > 0 ? (s0 - 2 * s1 + s2) / s1 : 0
  return { phaseIndex: Math.max(0, curvature) / aRef + cv / cvRef, curvature }
}

/** Urgency Index (shared RADAR/FORGE): UI = (S/RA)(1 + PI)·min(1, T_resp,eff/T_remaining). */
export function urgencyIndex(score: number, riskAppetite: number, phaseIdx: number, responseTimeEffYears: number, timeRemainingYears: number): number {
  const tp = Math.min(1, responseTimeEffYears / Math.max(1e-3, timeRemainingYears))
  return (score / riskAppetite) * (1 + Math.max(0, phaseIdx)) * tp
}

export function urgencyClass(u: number): 'Standard' | 'Accelerated' | 'Crisis' | 'Emergency' {
  return u < 0.5 ? 'Standard' : u < 1.5 ? 'Accelerated' : u < 4 ? 'Crisis' : 'Emergency'
}

// ── EBITDA, mitigation and horizons (CORE §3.2.3, §6.2) ──────

/** MVR = (EaR − EaR_res)·τ / annual cost, τ = min(1, T_available / T_implementation). */
export function mitigationValueRatio(ear: number, earResidual: number, annualCost: number, timeAvailableYears?: number, implementationYears?: number): number {
  if (annualCost <= 0) return 0
  const tau = timeAvailableYears !== undefined && implementationYears ? Math.min(1, Math.max(0, timeAvailableYears) / implementationYears) : 1
  return ((ear - earResidual) * tau) / annualCost
}

/** Decision horizons from the projected trajectory TTS(t_k + τ) = TTS_k·exp(ĝτ) (years from now). */
export function decisionHorizons(p: { tts: number; ttsPrev?: number; alphaPerQuarter: number; tti: number; responseTimeEffYears: number; riskAppetite: number; dtYears?: number; crisisMultiple?: number }): { growthPerYear: number; tBreach: number | null; tPrevention: number | null; tCrisis: number } {
  const dt = p.dtYears ?? 0.25
  const g = p.ttsPrev && p.ttsPrev > 0 ? Math.log(p.tts / p.ttsPrev) / dt : p.alphaPerQuarter * 4
  const RA = p.riskAppetite, cm = p.crisisMultiple ?? 3
  const tBreach = p.tts >= RA ? 0 : g > 0 ? Math.log(RA / p.tts) / g : null
  const tPrevention = tBreach === null ? null : tBreach - p.responseTimeEffYears
  const tCrisis = p.tts >= cm * RA ? 0 : g > 0 ? Math.min(p.tti, Math.log((cm * RA) / p.tts) / g) : p.tti
  return { growthPerYear: g, tBreach, tPrevention, tCrisis }
}

// ── OTS (CORE §4) ────────────────────────────────────────────

export function calculateOTS(params: {
  probability: number       // P(t)
  benefitEur: number        // €M (converted to B on the EBITDA band scale)
  timeToWindowYears: number // TTW → U = 1/TTW
  synergyFactor: number     // S ∈ [1,3]
  momentumRate: number      // σ per quarter
  difficultyRatio: number   // d/d_min
  readinessRatio: number    // R/R_opt
  timeQuarters?: number
  k?: number
  lambda?: number
  criticalThresholdEur?: number
  benefitScore?: number     // optional B on 0–10 (overrides benefitEur)
}): number {
  const { probability, benefitEur, timeToWindowYears, synergyFactor, momentumRate, difficultyRatio, readinessRatio,
    timeQuarters = 0, k = 1.0, lambda = 2.0, criticalThresholdEur = 30 } = params
  const B = params.benefitScore ?? normaliseImpact(benefitEur, criticalThresholdEur)
  const U = timeToWindowYears > 0 ? 1 / timeToWindowYears : 0
  return (probability * B * U * (1 + synergyFactor * Math.exp(momentumRate * timeQuarters))) /
    Math.sqrt(1 + difficultyRatio * difficultyRatio) * (1 + k * Math.pow(readinessRatio, lambda))
}

/** Opportunity threshold — CORE §4.2 (corrected in v4.1): OT = RA × AF. */
export function opportunityThreshold(riskAppetite: number, asymmetryFactor: number = 1.4): number {
  return riskAppetite * asymmetryFactor
}

// ── CCORD (CORE §6.2) ────────────────────────────────────────

/**
 * Light-cone construction: x = −ln(1+TTS/RA) (risk, left) or +ln(1+OTS/OT) (opportunity, right),
 * t = time/τ_T; U = tanh(t+x), W = tanh(t−x); X = (U−W)/2, T = (U+W)/2; |X|+|T| < 1.
 */
export function ccordPoint(magnitudeRatio: number, tYears: number, side: 'RISK' | 'OPPORTUNITY' = 'RISK', tauT: number = 1): { X: number; T: number; l1: number } {
  const x = (side === 'RISK' ? -1 : 1) * Math.log(1 + Math.max(0, magnitudeRatio))
  const t = tYears / tauT
  const U = Math.tanh(t + x), W = Math.tanh(t - x)
  const X = (U - W) / 2, T = (U + W) / 2
  return { X, T, l1: Math.abs(X) + Math.abs(T) }
}

/**
 * Backward-compatible wrapper. `score` is read as the magnitude ratio TTS/RA (or OTS/OT),
 * `tRaw × kappaTau / 8` as years from now. Returns the v4.1 diamond coordinates.
 */
export function conformalMap(score: number, tRaw: number, kappaTau: number = 8.0, side: 'RISK' | 'OPPORTUNITY' = 'RISK'): {
  tConf: number
  xConf: number
  boundary: 'VALID' | 'OUTSIDE'
} {
  const p = ccordPoint(score, (tRaw * kappaTau) / 8, side)
  return { tConf: p.T, xConf: p.X, boundary: p.l1 < 1 ? 'VALID' : 'OUTSIDE' }
}

export { DEFAULT_CALIBRATION as defaultCalibration }
