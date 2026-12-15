/**
 * FORGE Engine — Focused Organisational Response, Growth and Exploitation
 * Implements: White Paper FORGE© v4.1 (December 2026)
 *
 * R-TTS_raw = [L × I × log₂(1+V) × (1 + A·min(G,20))] / √(1 − min(v/v_max,0.95)²) × [1 + 2β·σ((ψ−ψ_c)/δ)]
 * R-TTS     = k_h × R-TTS_raw,   k_h = EW-TTS(handoff) / R-TTS_raw(handoff)  (smooth handoff)
 * R-TTS_res = R-TTS × (1 − CI),  CI = 1 − ∏(1 − s·q) of response actions (default RI)
 */

import { normaliseImpact, DEFAULT_CALIBRATION, urgencyIndex as coreUrgency, urgencyClass as coreUrgencyClass, controlEffectiveness as coreCE } from 'core-engine'
import type { CoreInputs, CalibrationParams, ForgeResult, ResilienceInputs, ResilienceResult, SMIInputs, SMIResult, UrgencyClass, StrategicPosture } from 'shared-types'

// ── Bounded functions (FORGE §3) ─────────────────────────────

/** 3.1 Bounded velocity log₂(1+V). */
export function boundedVelocity(v: number): number {
  return Math.log2(1 + Math.max(0, v))
}

/** 3.2 Bounded growth min(G, 20); legacy call (α, t) computes G = exp(α·t). */
export function boundedAmplification(accelerationRateOrG: number, timeQuarters?: number): number {
  const G = timeQuarters === undefined ? accelerationRateOrG : Math.exp(accelerationRateOrG * timeQuarters)
  return Math.min(G, 20)
}

/** 3.3 Soft-capped inertia 1/√(1 − min(v/v_max, 0.95)²) — max ≈ 3.20. */
export function softCapLorentz(propagationRatio: number): number {
  const r = Math.min(propagationRatio, 0.95)
  return 1 / Math.sqrt(1 - r * r)
}

/** 3.4 Sigmoid σ((ψ−ψ_c)/δ); the multiplier is 1 + 2β·σ, equal to CORE's 1 + β at ψ = ψ_c. */
export function sigmoidCriticality(systemCriticality: number, psiC: number = 1.0, delta: number = 0.25): number {
  return 1 / (1 + Math.exp(-(systemCriticality - psiC) / delta))
}

/** R-TTS (raw, unanchored). Accepts v4.1 inputs (impactScore, growth) or legacy inputs. */
export function calculateRTTS(
  inputs: CoreInputs & { growth?: number },
  calibIn: CalibrationParams = DEFAULT_CALIBRATION,
  systemCriticality: number = DEFAULT_CALIBRATION.psi0!,
  timeQuarters: number = 0,
): { rTts: number; boundedV: number; boundedAmp: number; lorentzFactor: number; sigmoid: number; impactScore: number; expectedLoss: number } {
  const c = { ...DEFAULT_CALIBRATION, ...calibIn }
  const impactScore = inputs.impactScore ?? normaliseImpact(inputs.impactEur, c.criticalThresholdEur)
  const bv = boundedVelocity(inputs.velocity)
  const ba = inputs.growth !== undefined ? boundedAmplification(inputs.growth) : boundedAmplification(inputs.accelerationRate, timeQuarters)
  const lf = softCapLorentz(inputs.propagationRatio)
  const sc = sigmoidCriticality(systemCriticality, c.psiC, c.delta)
  const rTts = inputs.probability * impactScore * bv * (1 + inputs.amplification * ba) * lf * (1 + 2 * c.beta * sc)
  return { rTts, boundedV: bv, boundedAmp: ba, lorentzFactor: lf, sigmoid: sc, impactScore, expectedLoss: inputs.probability * inputs.impactEur }
}

/** 3.5 Handoff anchor k_h = EW-TTS(t_h) / R-TTS_raw(t_h). Fixed at handoff, never recalculated. */
export function handoffAnchor(ewTtsAtHandoff: number, rTtsRawAtHandoff: number): number {
  return rTtsRawAtHandoff > 0 ? ewTtsAtHandoff / rTtsRawAtHandoff : 1
}

// ── Urgency (FORGE §6.1 — identical to RADAR) ────────────────

/**
 * v4.1: UI = (R-TTS_res / RA) × (1 + Phase Index) × min(1, T_resp,eff / T_remaining).
 * Legacy signature (rTts, velocity, tRemain, tTotal) is still accepted: velocity is ignored
 * (it is already inside R-TTS) and time pressure falls back to 1 − tRemain/tTotal.
 */
export function urgencyIndex(rTts: number, _velocity: number, tRemain: number, tTotal: number, riskAppetite: number = DEFAULT_CALIBRATION.ttsHorizon, phaseIdx: number = 0, responseTimeEff?: number): number {
  if (responseTimeEff !== undefined) return coreUrgency(rTts, riskAppetite, phaseIdx, responseTimeEff, tRemain)
  const tp = tTotal > 0 ? Math.max(0, 1 - tRemain / tTotal) : 1
  return (rTts / riskAppetite) * (1 + Math.max(0, phaseIdx)) * tp
}

export function urgencyClass(urgency: number): UrgencyClass {
  return coreUrgencyClass(urgency)
}

// ── Resilience Index (FORGE §6.2, 0–1 scale) ─────────────────

export function controlEffectiveness(controls: Array<{ strength: number; quality: number }>): number {
  return controls.length === 0 ? 0 : coreCE(controls)
}

/** RC = min(1, budget ratio) × min(1, target lag / lag) × success rate (v4.0 used 1/lag in days). */
export function responseCapacity(budgetAvailable: number, budgetRequired: number, decisionLagDays: number, historicalSuccessRate: number, targetLagDays: number = 7): number {
  const budgetRatio = budgetRequired > 0 ? Math.min(1, budgetAvailable / budgetRequired) : 0
  const lagFactor = decisionLagDays > 0 ? Math.min(1, targetLagDays / decisionLagDays) : 1
  return budgetRatio * lagFactor * historicalSuccessRate
}

export function teamCapability(expertise: number, fteDeploys: number, fteRequired: number): number {
  return Math.min(1, expertise / 5) * (fteRequired > 0 ? Math.min(1, fteDeploys / fteRequired) : 0)
}

export function systemRedundancy(rFactor: number, rto: number, art: number): number {
  return (rFactor > 0 ? 1 - 1 / rFactor : 0) * (art > 0 ? Math.min(1, rto / art) : 0)
}

export function resilienceIndex(inputs: ResilienceInputs, calib: CalibrationParams = DEFAULT_CALIBRATION): ResilienceResult {
  const w = { ce: (calib as any).ceWeight ?? 0.35, tc: (calib as any).tcWeight ?? 0.30, rc: (calib as any).rcWeight ?? 0.25, sr: (calib as any).srWeight ?? 0.10 }
  const ce = controlEffectiveness(inputs.controls)
  const rc = responseCapacity(inputs.budget.available, inputs.budget.required, inputs.budget.decisionLagDays, inputs.budget.historicalSuccessRate, inputs.budget.targetLagDays ?? 7)
  const tc = teamCapability(inputs.team.expertise, inputs.team.fteDeploys, inputs.team.fteRequired)
  const sr = systemRedundancy(inputs.redundancy.rFactor, inputs.redundancy.rto, inputs.redundancy.art)
  return { controlEffectiveness: ce, responseCapacity: rc, teamCapability: tc, systemRedundancy: sr, resilienceIndex: w.ce * ce + w.tc * tc + w.rc * rc + w.sr * sr }
}

// ── SMI, Prosilience and posture (FORGE §6.4, §7.1) ──────────

export const POSTURE_THRESHOLD = 0.55

/** SMI = 0.30·MP + 0.30·SC + 0.25·IC + 0.15·SF. Posture needs RI — pass it for a full reading. */
export function strategicMomentumIndex(inputs: SMIInputs, resilienceIdx?: number, adaptiveCapacity: number = 5): SMIResult {
  const smi = Math.min(1, Math.max(0, 0.30 * inputs.marketPositioning + 0.30 * inputs.strategicCapital + 0.25 * inputs.innovationCapability + 0.15 * inputs.strategicFlexibility))
  const ri = resilienceIdx ?? POSTURE_THRESHOLD
  return { smi, strategicPosture: strategicPosture(ri, smi), prosilience: prosilienceIndex(ri, smi, adaptiveCapacity) }
}

/** PSI = √(RI·SMI)·(0.8 + 0.04·AC), AC = Adaptive Capacity 0–10. */
export function prosilienceIndex(resilienceIdx: number, smi: number, adaptiveCapacity: number = 5): number {
  return Math.sqrt(Math.max(0, resilienceIdx * smi)) * (0.8 + 0.04 * adaptiveCapacity)
}

/** Quadrants on RI × SMI at 0.55 (v4.0 engine used 0.6). */
export function strategicPosture(resilienceIdx: number, smi: number): StrategicPosture {
  const highRI = resilienceIdx >= POSTURE_THRESHOLD, highSMI = smi >= POSTURE_THRESHOLD
  if (highRI && highSMI) return 'BLACK_PHOENIX'
  if (!highRI && highSMI) return 'DISRUPTIVE_CHALLENGER'
  if (!highRI && !highSMI) return 'DOUBLE_EXPOSURE'
  return 'INCUMBENT_DEFENDER'
}

// ── Backcasting and accountability (FORGE §4–5) ──────────────

/**
 * Milestones (higher score = worse): Containment ≤ 0.7·peak; Stabilisation ≤ 0.3·peak;
 * Recovery ≤ 2·baseline; Resilience ≤ 0.8·baseline (and RI ≥ pre-incident). v4.0 used 1.2·baseline.
 */
export function backcasting(ttsPeak: number, ttsBaseline: number): {
  containment: number; stabilisation: number; recovery: number; resilience: number
  requiredRatePerPeriod: (currentTTS: number, targetTTS: number, periodsRemaining: number) => number
} {
  return {
    containment: ttsPeak * 0.7,
    stabilisation: ttsPeak * 0.3,
    recovery: ttsBaseline * 2,
    resilience: ttsBaseline * 0.8,
    // share of the current score to remove per period (aggressive > 25%)
    requiredRatePerPeriod: (current, target, periods) => (periods > 0 && current > 0 ? Math.max(0, (current - target) / (current * periods)) : 0),
  }
}

/** Decision Outcome Ratio = Outcome / Par, Par = 1/(1 + R-TTS_decision/RA). Target ≥ 1. */
export function decisionOutcomeRatio(outcome: number, rTtsAtDecision: number, riskAppetite: number = DEFAULT_CALIBRATION.ttsHorizon): { ratio: number; par: number } {
  const par = 1 / (1 + rTtsAtDecision / riskAppetite)
  return { ratio: outcome / par, par }
}

/** Response Efficiency = actual / required time (target < 1); feeds RE = min(1, 1/mean) of the CII. */
export function responseEfficiency(actualDays: number, requiredDays: number): number {
  return requiredDays > 0 ? actualDays / requiredDays : 0
}

/** FORGE Palmer noise σ = 0.1 + 0.3·(1 − CI). */
export function forgePalmerNoise(containmentIndex: number): number {
  return 0.1 + 0.3 * (1 - Math.max(0, Math.min(1, containmentIndex)))
}

/**
 * Full FORGE result. Legacy fields are still produced. v4.1 options:
 * ewTtsAtHandoff + rTtsRawAtHandoff (anchor), riskAppetite, phaseIndex, responseTimeEffYears, resilienceIdx.
 * containmentIndex is now on [0,1] and reduces the score.
 */
export function calculateForge(
  inputs: CoreInputs & { severity: number; responseEffectiveness: number; resourceFactor: number; containmentIndex: number; tRemain: number; tTotal: number; growth?: number },
  calibIn: CalibrationParams = DEFAULT_CALIBRATION,
  systemCriticality: number = DEFAULT_CALIBRATION.psi0!,
  timeQuarters: number = 0,
  ttsPeak: number = 100,
  ttsBaseline: number = 5,
  opts: { ewTtsAtHandoff?: number; rTtsRawAtHandoff?: number; phaseIndex?: number; responseTimeEffYears?: number } = {},
): ForgeResult {
  const calib = { ...DEFAULT_CALIBRATION, ...calibIn }
  const RA = calib.ttsHorizon
  const raw = calculateRTTS(inputs, calib, systemCriticality, timeQuarters)
  const kh = opts.ewTtsAtHandoff !== undefined && opts.rTtsRawAtHandoff ? handoffAnchor(opts.ewTtsAtHandoff, opts.rTtsRawAtHandoff) : 1
  const rTts = kh * raw.rTts
  const ci = Math.max(0, Math.min(1, inputs.containmentIndex))
  const rTtsRes = rTts * (1 - ci)

  const residualEur = inputs.impactEur * (1 - inputs.responseEffectiveness)
  const residualScore = normaliseImpact(residualEur, calib.criticalThresholdEur)
  const urgency = urgencyIndex(rTtsRes, inputs.velocity, inputs.tRemain, inputs.tTotal, RA, opts.phaseIndex ?? 0, opts.responseTimeEffYears)
  const eta = forgePalmerNoise(ci)
  const recoveryMonths = residualScore > 0 ? (residualScore / 10) * 12 : 1
  const z = 1.2816
  const bc = backcasting(Math.max(ttsPeak, rTts), ttsBaseline)

  return {
    boundedVelocity: raw.boundedV,
    boundedAmplification: raw.boundedAmp,
    softCapLorentz: Math.min(inputs.propagationRatio, 0.95),
    lorentzFactor: raw.lorentzFactor,
    sigmoidCriticality: raw.sigmoid,
    rTts,
    residualEur,
    residualScore,
    urgencyIndex: urgency,
    urgencyClass: urgencyClass(urgency),
    recoveryMonths,
    recoveryDays: recoveryMonths * 30.44,
    palmerNoise: eta,
    mcRLow: rTtsRes * Math.exp(-(eta * eta) / 2 - z * eta),
    mcRMid: rTtsRes,
    mcRHigh: rTtsRes * Math.exp(-(eta * eta) / 2 + z * eta),
    mitigROI: residualEur > 0 ? (inputs.impactEur - residualEur) / residualEur : 0,
    backcast25: bc.containment,
    backcast50: bc.stabilisation,
    backcast75: bc.recovery,
    backcast95: bc.resilience,
    anchorKh: kh,
    rTtsRaw: raw.rTts,
    rTtsResidual: rTtsRes,
    containmentIndex: ci,
  }
}
