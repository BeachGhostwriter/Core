/* Checks the engines against the worked examples printed in the v4.1 white papers.
   Run after `npm run build --workspaces`:  node tests/v41-worked-examples.test.js */
const assert = require('assert')
const core = require('core-engine'), radar = require('radar-engine'), forge = require('forge-engine')
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: got ${a}, expected ${b}`)

// CORE §3.3 worked trajectory
const tti = [1.5, 1.15, 0.75, 0.35], L = [0.40, 0.40, 0.55, 0.70], expect = [4.73, 6.58, 15.04, 48.45]
const S = tti.map((_, k) => core.calculateTTS({
  probability: L[k], impactEur: 17.32, velocity: 0, amplification: 0, accelerationRate: 0, propagationRatio: 0,
  ttiHistory: tti.slice(0, k + 1), alpha0: 0.15, responseTimeYears: 0.10, cii: 0.365,
  cascade: { nDownstream: 4, avgSeverity01: 0.6, pTransmission: 0.35 } }, core.DEFAULT_CALIBRATION, 0.6).tts)
S.forEach((s, k) => near(s, expect[k], 0.01, `TTS k=${k}`))
near(core.phaseIndex([S[0], S[1], S[2]]).phaseIndex, 4.03, 0.01, 'Phase Index k=2')
near(core.phaseIndex([S[1], S[2], S[3]]).phaseIndex, 6.63, 0.01, 'Phase Index k=3')

// CORE §3.1.4 walkthrough
near(core.calculateTTS({ probability: 0.7, impactEur: 0, impactScore: 8, velocity: 3, amplification: 2, accelerationRate: 0.2, propagationRatio: 0.8, timeQuarters: 2 }, core.DEFAULT_CALIBRATION, 0.9).tts, 274.2, 0.1, 'walkthrough')
// Bands, controls, MVR (CORE §3.2)
near(core.normaliseImpact(30), 8.0, 1e-9, 'I_fin(CT)')
near(core.controlEffectiveness([{ strength: 0.8, quality: 0.7 }, { strength: 0.6, quality: 0.5 }]), 0.692, 1e-3, 'CE_P')
near(core.mitigationValueRatio(21.0, 3.75, 2.0), 8.625, 1e-9, 'MVR')
// Culture (CORE §3.4)
near(core.cultureInertiaIndex({ decisionSpeed: 0.5, escalationFidelity: 0.7, implementationQuality: 0.6, responseEfficiency: 0.8 }), 0.365, 1e-9, 'CII')
// Appetite (CORE §4.2)
near(core.opportunityThreshold(5, 1.4), 7.0, 1e-9, 'OT')
// Urgency (FORGE §6.1)
near(core.urgencyIndex(12, 5, 1.5, 0.6, 1), 3.6, 1e-9, 'UI'); assert.strictEqual(core.urgencyClass(3.6), 'Crisis')
// Signal intake (RADAR §3.3)
near(radar.signalStrength({ channel: 'Scan', scopeWeight: 1, matchStrength: 1, presence: [1, 1, 1, 0], sourceReliabilities: [0.8, 0.5], zScore: 2.2 }).sss, 0.808, 1e-3, 'SSS')
// FORGE anchor (§3.5), DOR (§5.2), RI/SMI/PSI
const raw = forge.calculateRTTS({ probability: 0.95, impactEur: 0, impactScore: 2 * Math.log(17.32) / Math.log(Math.pow(30, 0.25)), velocity: 1 / 0.35, amplification: 0.84, accelerationRate: 0, propagationRatio: 0.39, growth: 1.574 }, core.DEFAULT_CALIBRATION, 0.6).rTts
near(raw, 52.3, 0.2, 'R-TTS raw')
near(forge.handoffAnchor(17.0, raw) * raw, 17.0, 1e-9, 'anchored R-TTS')
near(forge.decisionOutcomeRatio(0.7, 15, 5).ratio, 2.8, 1e-9, 'DOR')
const ri = forge.resilienceIndex({ controls: [{ strength: .8, quality: .7 }, { strength: .6, quality: .9 }, { strength: .7, quality: .5 }], budget: { available: 4, required: 5, decisionLagDays: 14, historicalSuccessRate: .8, targetLagDays: 7 }, team: { expertise: 3.5, fteDeploys: 5, fteRequired: 5 }, redundancy: { rFactor: 3, rto: 5, art: 5 } }).resilienceIndex
near(ri, 0.661, 1e-3, 'RI')
const smi = forge.strategicMomentumIndex({ marketPositioning: .7, strategicCapital: .6, innovationCapability: .5, strategicFlexibility: .4 }, ri, 6)
near(smi.smi, 0.575, 1e-9, 'SMI'); near(smi.prosilience, 0.641, 1e-3, 'PSI'); assert.strictEqual(smi.strategicPosture, 'BLACK_PHOENIX')
assert.strictEqual(forge.backcasting(40, 4).resilience, 3.2)
// CCORD
const p = core.ccordPoint(1, 0); near(p.X, -0.6, 1e-3, 'CCORD X at RA'); assert.ok(core.ccordPoint(55, 1).l1 < 1)
console.log('All v4.1 worked-example checks passed.')
