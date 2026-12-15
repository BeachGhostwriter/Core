// Shared TypeScript types for CORE platform — methodology v4.1 (December 2026)

export type UserRole = 'ADMIN' | 'DIVISION_HEAD' | 'RISK_OWNER' | 'VIEWER'

export type RiskCategory = 'OPS' | 'REG' | 'TECH' | 'FIN' | 'STR' | 'REP' | 'ENV' | 'HR' | 'LEGAL' | 'OTHER'
export type RiskPriority = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'MONITOR'
export type RiskStatus = 'ACTIVE' | 'MONITORING' | 'MITIGATED' | 'CLOSED' | 'TRANSFERRED_TO_FORGE'
export type CrisisStatus = 'ACTIVE' | 'CONTAINMENT' | 'STABILISATION' | 'RECOVERY' | 'RESILIENCE' | 'CLOSED'
export type UrgencyClass = 'Standard' | 'Accelerated' | 'Crisis' | 'Emergency'
export type StrategicPosture = 'BLACK_PHOENIX' | 'DISRUPTIVE_CHALLENGER' | 'DOUBLE_EXPOSURE' | 'INCUMBENT_DEFENDER'

// ── CORE Engine inputs ──────────────────────────

export interface CoreInputs {
  probability: number         // L(t) ∈ [0,1]
  impactEur: number           // I(t) in €M
  velocity: number            // V = 1/TTI
  amplification: number       // A ∈ [0,3]
  accelerationRate: number    // α
  propagationRatio: number    // v/v_max ∈ [0,0.99] (legacy direct input; see responseTimeYears / cii)
  timeQuarters?: number       // t (quarters elapsed)

  // ── v4.1 additions (all optional; when supplied they replace the legacy inputs) ──
  impactScore?: number        // I on 0–10; if absent derived from impactEur via EBITDA bands
  nonFinancialBand?: number   // 1–5 → score 2·band − 1; I = max(I_fin, I_nonfin)
  preventiveControls?: Array<{ strength: number; quality: number }>   // reduce L
  mitigatingControls?: Array<{ strength: number; quality: number }>   // reduce impact
  ttiHistory?: number[]       // TTI in years, k = 0 (benchmark) … current
  alpha0?: number             // benchmark acceleration per quarter
  responseTimeYears?: number  // planned response time T_resp
  cii?: number                // Culture Inertia Index (0 agile … 1 inert)
  cascade?: { nDownstream: number; avgSeverity01: number; pTransmission: number } // A = min(3, N·S̄·P)
}

export interface CalibrationParams {
  vMax: number                // Maximum propagation velocity
  psiC: number                // Critical threshold ψ_c
  beta: number                // β amplification constant
  gamma: number               // γ criticality exponent
  alpha: number               // α acceleration rate
  delta: number               // δ FORGE sigmoid width
  ttsHorizon: number          // TTS appetite horizon
  kappaCoh: number            // κ_coh coherence coupling
  alphaWeight: number         // Industry/maturity weight α
  asymmetryFactor: number     // Opportunity threshold multiplier: OT = RA × AF

  // ── v4.1 additions (optional; defaults in core-engine DEFAULT_CALIBRATION) ──
  criticalThresholdEur?: number   // CT, €M — impact band base b = CT^(1/4)
  aRef?: number                   // Phase Index curvature reference (0.25)
  cvRef?: number                  // Phase Index CV reference (0.25)
  credN0?: number                 // credibility constant n0 (2)
  dtYears?: number                // review interval Δt in years (0.25)
  psi0?: number                   // initial system load (0.5)
  crisisMultiple?: number         // Crisis Horizon at TTS = 3 × RA
}
// NOTE v4.1: ttsHorizon is now the risk appetite RA on the TTS scale (default 5.0);
// psiC is normalised to 1 (ψ = weighted previous-period TTS / RA); delta default 0.25.

// ── CORE TTS Result ─────────────────────────────

export interface TTSResult {
  baseScore: number           // L × I × V
  amplified: number           // × (1 + A×exp(αt))
  lorentzFactor: number       // γ = 1/√(1-(v/v_max)²)
  afterLorentz: number        // amplified / √(1-(v/v_max)²)
  criticalityMultiplier: number // 1+β×(ψ/ψ_c)^γ
  tts: number                 // Final TTS
  impactScore: number         // I = max(2·log_b(€M), nonfinancial) — EBITDA bands (v4.1)
  expectedLoss: number        // EaR = L × €M

  // v4.1 additions
  residualTts?: number        // TTS on residual L and impact (after controls)
  residualExpectedLoss?: number
  growthFactor?: number       // G
  accelerationUsed?: number   // α_k (credibility-weighted)
  propagationRatioUsed?: number
}

// ── RADAR EW-TTS Result ─────────────────────────

export interface RadarResult extends TTSResult {
  ensembleMean: number        // ⟨TTS_ensemble⟩
  ensembleStd: number         // σ_ensemble
  coherenceFactor: number     // 1 + κ_coh × √(Σ|ρᵢⱼ|²)
  phaseProximity: number      // v4.1: exp(−(max(0,1−EW/RA)/0.5)²) — diagnostic only
  ewTts: number               // v4.1: EW-TTS = ⟨TTS_ensemble⟩ × Coherence_i
  ewTtsLorentz: number        // deprecated in v4.1 — equals ewTts (kept for API compatibility)
  phaseIndex: number          // v4.1: max(0, Δ²TTS/TTS)/a_ref + CV/CV_ref
  freedomIndex: number        // F(t) ∈ [0,1]
  freedomTemporal: number
  freedomStructural: number
  entropyS: number            // Von Neumann S(ρ)
  entropyRatio: number        // S/S_max
  urgencyIndex: number
  palmerNoise: number         // η
  mcP10: number
  mcP50: number
  mcP90: number
}

// ── FORGE R-TTS Result ──────────────────────────

export interface ForgeResult {
  boundedVelocity: number     // log₂(1+V)
  boundedAmplification: number // min(exp(αt), 20)
  softCapLorentz: number      // min(v/v_max, 0.95)
  lorentzFactor: number       // 1/√(1-min(v/v_max,0.95)²)
  sigmoidCriticality: number  // σ((ψ-ψ_c)/δ)
  rTts: number                // R-TTS final
  residualEur: number         // I × (1 - RE)
  residualScore: number
  urgencyIndex: number
  urgencyClass: UrgencyClass
  recoveryMonths: number
  recoveryDays: number
  palmerNoise: number
  mcRLow: number
  mcRMid: number
  mcRHigh: number
  mitigROI: number
  backcast25: number
  backcast50: number
  backcast75: number
  backcast95: number

  // v4.1 additions
  anchorKh?: number           // k_h = EW-TTS(handoff) / R-TTS_raw(handoff)
  rTtsRaw?: number
  rTtsResidual?: number       // R-TTS × (1 − CI)
  containmentIndex?: number
}

// ── Resilience ──────────────────────────────────

export interface ResilienceInputs {
  controls: Array<{ strength: number; quality: number }>
  budget: { available: number; required: number; decisionLagDays: number; historicalSuccessRate: number; targetLagDays?: number }
  team: { expertise: number; fteDeploys: number; fteRequired: number }
  redundancy: { rFactor: number; rto: number; art: number }
}

export interface ResilienceResult {
  controlEffectiveness: number  // CE = 1 − ∏(1 − sᵢ × qᵢ)
  responseCapacity: number      // RC
  teamCapability: number        // TC
  systemRedundancy: number      // SR
  resilienceIndex: number       // RI = weighted sum
}

export interface SMIInputs {
  marketPositioning: number     // MP ∈ [0,1]
  strategicCapital: number      // SC ∈ [0,1]
  innovationCapability: number  // IC ∈ [0,1]
  strategicFlexibility: number  // SF ∈ [0,1]
}

export interface SMIResult {
  smi: number
  strategicPosture: StrategicPosture
  prosilience?: number        // PSI = √(RI·SMI)·(0.8 + 0.04·AC)
}

// ── CCORD Conformal mapping ─────────────────────

export interface ConformalPoint {
  quarter: string
  tConf: number               // v4.1: T = (tanh(t+x) + tanh(t−x))/2
  xConf: number               // v4.1: X = (tanh(t+x) − tanh(t−x))/2; risk x = −ln(1+TTS/RA) (left)
  type: 'RISK' | 'OPPORTUNITY'
  boundary: 'VALID' | 'OUTSIDE'
  tRaw: number
}

// ── API types ────────────────────────────────────

export interface ApiResponse<T> {
  data: T
  success: boolean
  message?: string
}

export interface PaginatedResponse<T> {
  data: T[]
  total: number
  page: number
  pageSize: number
}

export interface AuthUser {
  id: string
  email: string
  name: string
  role: UserRole
  clientCode: string
  businessUnitIds: string[]
  skipIntro?: boolean
  demo?: boolean
}

export interface LoginRequest {
  email: string
  password: string
  clientCode: string
}

export interface LoginResponse {
  token: string
  user: AuthUser
}

export interface DashboardMetrics {
  resilienceIndex: number
  smi: number
  strategicPosture: StrategicPosture
  activeRadarRisks: number
  criticalAlerts: number
  activeForgeCrises: number
  totalExpectedLossEur: number
  totalOppValueEur: number
  coherenceFactor: number
  systemPhaseIndex: number
}
