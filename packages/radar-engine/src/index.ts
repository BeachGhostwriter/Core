/**
 * RADAR Engine — Risk Ambiguity Detection and Anticipatory Recognition
 * Implements: White Paper RADAR© v4.1 (December 2026)
 *
 * Phase 0 (intake): Scope → Scan / Client identification → Signal Strength Score → Emerging Risk Card
 * Phase 1 (CORE base): L × I → V → Amplification → Decision inertia → Criticality
 * Phase 2 (RADAR extension): Monte Carlo → Coherence
 *   EW-TTS_i(t) = ⟨TTS_ensemble,i(t)⟩ × Coherence_Factor_i
 * Decision guidance (not multiplied into EW-TTS): Phase Index, Freedom, Phase Proximity, Entropy, Urgency
 */

import { calculateTTS, ttsFromResolved, DEFAULT_CALIBRATION, phaseIndex as corePhaseIndex, urgencyIndex as coreUrgency } from 'core-engine'
import type { CoreInputs, CalibrationParams, RadarResult } from 'shared-types'

const MONTE_CARLO_N = 500

/** Relative Palmer noise σ at η = 0.25 (RADAR Table 1, v4.1). */
export const PALMER_SIGMA = { L: 0.15, I: 0.20, V: 0.25, A: 0.30, alpha: 0.30, v: 0.15 }

/** η = 0.1 + 0.3 × (1 − F); every σ is scaled by η/0.25. */
export function palmerNoise(freedomIndex: number): number {
  return 0.1 + 0.3 * (1 - Math.max(0, Math.min(1, freedomIndex)))
}

/** Seedable RNG (mulberry32) so ensembles are reproducible in reports. */
export function makeRng(seed: number = 20261204): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function randn(rng: () => number): number {
  const u = 1 - rng(), v = rng()
  return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v)
}

/**
 * Monte Carlo ensemble with relative, mean-preserving perturbations of L, I, V, A, α and v/v_max.
 * Operates on the resolved CORE inputs (I score, V, G, v/v_max) for the current review.
 */
export function monteCarloEnsemble(
  inputs: CoreInputs,
  calib: CalibrationParams,
  systemCriticality: number,
  freedomIndex: number,
  n: number = MONTE_CARLO_N,
  seed?: number,
): { mean: number; std: number; p10: number; p50: number; p90: number; samples: number[] } {
  const rng = makeRng(seed)
  const scale = palmerNoise(freedomIndex) / 0.25
  const base = calculateTTS(inputs, calib, systemCriticality)
  const I0 = base.impactScore
  const vr0 = base.propagationRatioUsed ?? inputs.propagationRatio
  const G0 = base.growthFactor ?? 1
  const V0 = inputs.ttiHistory && inputs.ttiHistory.length ? 1 / inputs.ttiHistory[inputs.ttiHistory.length - 1] : inputs.velocity
  const A0 = inputs.cascade ? Math.min(3, inputs.cascade.nDownstream * inputs.cascade.avgSeverity01 * inputs.cascade.pTransmission) : inputs.amplification
  const lnG = Math.log(Math.max(G0, 1e-9))
  const pert = (x: number, s: number) => { const se = s * scale; return x * Math.exp(randn(rng) * se - (se * se) / 2) }
  const out: number[] = []
  for (let i = 0; i < n; i++) {
    const L = Math.min(1, pert(inputs.probability, PALMER_SIGMA.L))
    const I = Math.min(10, pert(I0, PALMER_SIGMA.I))
    const V = pert(V0, PALMER_SIGMA.V)
    const A = Math.min(3, pert(A0, PALMER_SIGMA.A))
    const G = Math.exp(lnG * (1 + randn(rng) * PALMER_SIGMA.alpha * scale))
    const vr = Math.min(0.99, pert(vr0, PALMER_SIGMA.v))
    out.push(ttsFromResolved(L, I, V, A, G, vr, systemCriticality, calib))
  }
  out.sort((a, b) => a - b)
  const mean = out.reduce((s, v) => s + v, 0) / n
  const std = Math.sqrt(out.reduce((s, v) => s + (v - mean) ** 2, 0) / n)
  return { mean, std, p10: out[Math.floor(n * 0.1)], p50: out[Math.floor(n * 0.5)], p90: out[Math.floor(n * 0.9)], samples: out }
}

/**
 * Coherence Factor (RADAR §5.4, v4.1).
 * riskIndex given → risk-specific CF_i = 1 + κ√(Σ_(j≠i) ρ_ij²).
 * riskIndex omitted → portfolio CF = 1 + κ√(Σ_(i<j) ρ_ij²) (each pair once).
 */
export function coherenceFactor(rhoMatrix: number[][], kappaCoh: number = 0.2, riskIndex?: number): number {
  let ss = 0
  if (riskIndex !== undefined) {
    const row = rhoMatrix[riskIndex] ?? []
    row.forEach((r, j) => { if (j !== riskIndex) ss += r * r })
  } else {
    for (let i = 0; i < rhoMatrix.length; i++) for (let j = i + 1; j < rhoMatrix[i].length; j++) ss += rhoMatrix[i][j] ** 2
  }
  return 1 + kappaCoh * Math.sqrt(ss)
}

/** Phase Proximity (v4.1): distance of the risk to its own appetite boundary. Diagnostic only. */
export function phaseProximity(ewTts: number, riskAppetite: number = 5, dCritical: number = 0.5): number {
  const gap = Math.max(0, 1 - ewTts / riskAppetite)
  return Math.exp(-((gap / dCritical) ** 2))
}

/** Phase Index (v4.1): normalised curvature + ensemble CV. history = [t−2, t−1, t]. */
export function phaseIndex(ttsHistory: [number, number, number], ensembleMean: number, ensembleStd: number, aRef: number = 0.25, cvRef: number = 0.25): number {
  const cv = ensembleMean > 0 ? ensembleStd / ensembleMean : 0
  return corePhaseIndex(ttsHistory, cv, aRef, cvRef).phaseIndex
}

/**
 * Freedom Index (v4.1, identical in CORE and RADAR):
 * F_t = max(0, 1 − (S/RA)·(v/v_max)²);  F_s = 1/(1 + ψ·links);  F = F_s^ω · F_t^(1−ω)
 */
export function freedomIndex(score: number, riskAppetite: number, propagationRatio: number, systemCriticality: number, causalLinks: number, omega: number = 0.5): { freedomIndex: number; temporal: number; structural: number } {
  const temporal = Math.max(0, 1 - (score / riskAppetite) * propagationRatio ** 2)
  const structural = 1 / (1 + systemCriticality * causalLinks)
  const combined = Math.pow(structural, omega) * Math.pow(temporal, 1 - omega)
  return { freedomIndex: Math.max(0, Math.min(1, combined)), temporal, structural }
}

/** Von Neumann / Shannon entropy in bits of a single risk's state probabilities. */
export function vonNeumannEntropy(stateProbabilities: number[]): number {
  return -stateProbabilities.filter((p) => p > 0).reduce((s, p) => s + p * Math.log2(p), 0)
}

/** State probabilities (negligible / low / medium / high) from ensemble samples vs appetite. */
export function stateProbabilities(samples: number[], riskAppetite: number): number[] {
  const n = samples.length || 1
  const c = [0, 0, 0, 0]
  samples.forEach((s) => { const r = s / riskAppetite; c[r < 0.25 ? 0 : r < 0.5 ? 1 : r < 1 ? 2 : 3]++ })
  return c.map((x) => x / n)
}

// ── Signal intake (RADAR §3) ─────────────────────────────────

export interface SignalInput {
  channel: 'Scan' | 'Client'
  scopeWeight: number          // 0 excluded, 0.5 limited, 1 normal, 1.5 strengthened
  matchStrength: number        // 0–1
  presence: number[]           // last four scan periods, 0/1
  sourceReliabilities: number[] // independent sources (1.0 / 0.8 / 0.5)
  zScore: number               // change in intensity vs own history
}

/** SSS = R × (0.35·P + 0.35·C + 0.30·M); client-identified risks score 1. */
export function signalStrength(s: SignalInput): { sss: number; relevance: number; persistence: number; corroboration: number; momentum: number; status: 'Noise' | 'Watchlist' | 'Candidate' } {
  if (s.channel === 'Client') return { sss: 1, relevance: 1, persistence: 1, corroboration: 1, momentum: 1, status: 'Candidate' }
  const relevance = Math.min(1, s.scopeWeight * s.matchStrength)
  const pres = s.presence.slice(-4)
  const persistence = pres.length ? pres.reduce((a, b) => a + b, 0) / 4 : 0
  const corroboration = 1 - s.sourceReliabilities.reduce((p, r) => p * (1 - r), 1)
  const momentum = 1 / (1 + Math.exp(-(s.zScore - 1)))
  const sss = relevance * (0.35 * persistence + 0.35 * corroboration + 0.30 * momentum)
  return { sss, relevance, persistence, corroboration, momentum, status: sss >= 0.5 ? 'Candidate' : sss >= 0.3 ? 'Watchlist' : 'Noise' }
}

// ── Full chain ───────────────────────────────────────────────

/**
 * Full RADAR calculation chain (v4.1). Signature kept from v4.0 for API compatibility;
 * new optional arguments: riskIndex (row in rhoMatrix), timeRemainingYears, prevEwTts, seed.
 */
export function calculateEWTTS(
  inputs: CoreInputs,
  calibIn: CalibrationParams = DEFAULT_CALIBRATION,
  rhoMatrix: number[][] = [[1]],
  systemCriticality: number = DEFAULT_CALIBRATION.psi0!,
  causalLinks: number = 0,
  ttsHistory?: [number, number, number],
  stateProbs?: number[],
  opts: { riskIndex?: number; timeRemainingYears?: number; seed?: number; useResidual?: boolean } = {},
): RadarResult {
  const calib = { ...DEFAULT_CALIBRATION, ...calibIn }
  const RA = calib.ttsHorizon
  const core = calculateTTS(inputs, calib, systemCriticality)
  const score = opts.useResidual && core.residualTts !== undefined ? core.residualTts : core.tts
  const vr = core.propagationRatioUsed ?? inputs.propagationRatio

  const fDet = freedomIndex(score, RA, vr, systemCriticality, causalLinks, calib.alphaWeight)
  const mc = monteCarloEnsemble(inputs, calib, systemCriticality, fDet.freedomIndex, MONTE_CARLO_N, opts.seed)
  const ratio = core.tts > 0 ? score / core.tts : 1          // residual scaling of the ensemble
  const mean = mc.mean * ratio, std = mc.std * ratio

  const cf = coherenceFactor(rhoMatrix, calib.kappaCoh, opts.riskIndex ?? (rhoMatrix.length > 1 ? 0 : undefined))
  const ewTts = mean * cf
  const freedom = freedomIndex(ewTts, RA, vr, systemCriticality, causalLinks, calib.alphaWeight)
  const cv = mean > 0 ? std / mean : 0
  const pi = ttsHistory ? phaseIndex(ttsHistory, mean, std, calib.aRef, calib.cvRef) : cv / (calib.cvRef ?? 0.25)
  const pp = phaseProximity(ewTts, RA)
  const probs = stateProbs ?? stateProbabilities(mc.samples.map((s) => s * ratio * cf), RA)
  const entropy = vonNeumannEntropy(probs)
  const maxEntropy = Math.log2(probs.length)

  const tti = core.baseScore > 0 && inputs.ttiHistory?.length ? inputs.ttiHistory[inputs.ttiHistory.length - 1] : (inputs.velocity > 0 ? 1 / inputs.velocity : 1)
  const tResp = inputs.responseTimeYears !== undefined ? inputs.responseTimeYears * (1 + (inputs.cii ?? 0)) : vr * tti
  const urgency = coreUrgency(ewTts, RA, pi, tResp, opts.timeRemainingYears ?? tti)

  return {
    ...core,
    ensembleMean: mean,
    ensembleStd: std,
    coherenceFactor: cf,
    phaseProximity: pp,
    ewTts,
    ewTtsLorentz: ewTts,
    phaseIndex: pi,
    freedomIndex: freedom.freedomIndex,
    freedomTemporal: freedom.temporal,
    freedomStructural: freedom.structural,
    entropyS: entropy,
    entropyRatio: maxEntropy > 0 ? entropy / maxEntropy : 0,
    urgencyIndex: urgency,
    palmerNoise: palmerNoise(fDet.freedomIndex),
    mcP10: mc.p10 * ratio * cf,
    mcP50: mc.p50 * ratio * cf,
    mcP90: mc.p90 * ratio * cf,
  }
}

/**
 * RADAR → FORGE handoff (RADAR §9 / FORGE §8.1, v4.1): any two of
 * EW-TTS > RA for two consecutive reviews; Phase Index ≥ 3; F < 0.5; CV < 0.2.
 * Crossing the Crisis Horizon triggers handoff on its own.
 */
export function shouldHandoffToForge(metrics: {
  ewTts: number
  prevEwTts: number
  ensembleStd: number
  ensembleMean: number
  freedomIndex: number
  velocityVariance?: number      // ignored in v4.1 (kept for compatibility)
  phaseIndex?: number
  riskAppetite?: number
  beyondCrisisHorizon?: boolean
}): { handoff: boolean; triggeredCriteria: string[] } {
  const RA = metrics.riskAppetite ?? DEFAULT_CALIBRATION.ttsHorizon
  const c: string[] = []
  if (metrics.ewTts > RA && metrics.prevEwTts > RA) c.push('EW-TTS > RA for 2 consecutive reviews')
  if ((metrics.phaseIndex ?? 0) >= 3) c.push('Phase Index ≥ 3')
  if (metrics.freedomIndex < 0.5) c.push('Freedom Index F < 0.5')
  if (metrics.ensembleMean > 0 && metrics.ensembleStd / metrics.ensembleMean < 0.2) c.push('Ensemble convergence σ/μ < 0.2')
  if (metrics.beyondCrisisHorizon) c.push('Crisis Horizon crossed')
  return { handoff: c.length >= 2 || !!metrics.beyondCrisisHorizon, triggeredCriteria: c }
}

export * from './portfolio'
