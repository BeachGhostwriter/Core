/**
 * Excel Import — seeds database from CORE_v8_Integrated.xlsx (methodology v4.1)
 * Usage: npm run import
 */
import * as XLSX from 'xlsx'
import * as path from 'path'
import * as bcrypt from 'bcryptjs'
import { prisma } from '../config/db'
import dotenv from 'dotenv'
dotenv.config()

const EXCEL_PATH = process.env.EXCEL_IMPORT_PATH
  ?? path.join(__dirname, '../../data/CORE_v8_Integrated.xlsx')

function readSheet(wb: XLSX.WorkBook, name: string): any[][] {
  const ws = wb.Sheets[name]
  if (!ws) { console.warn(`Sheet "${name}" not found`); return [] }
  return XLSX.utils.sheet_to_json(ws, { header: 1, defval: null }) as any[][]
}

const safeF = (v: any, fb = 0): number => { const n = parseFloat(v); return isNaN(n) ? fb : n }
const safeS = (v: any): string | null => { const s = String(v ?? '').trim(); return s || null }
const CAT_LIST = ['OPS','REG','TECH','FIN','STR','REP','ENV','HR','LEGAL','OTHER']
const safeCAT = (v: any) => { const c = String(v??'').trim().toUpperCase(); return CAT_LIST.includes(c) ? c : 'OTHER' }

async function importBusinessUnits(wb: XLSX.WorkBook) {
  const rows = readSheet(wb, 'BPMEntities2023').slice(4)
  let n = 0
  for (const r of rows) {
    const code = safeS(r[6]); const name = safeS(r[7] ?? r[6])
    if (!code || !name) continue
    await prisma.businessUnit.upsert({
      where: { code },
      create: { code, name, group: safeS(r[1]), region: safeS(r[2]), segment: safeS(r[3]),
        subsegment: safeS(r[4]), countryCode: safeS(r[8]), consolidationStatus: safeS(r[9]) },
      update: { name },
    })
    n++
  }
  // Parameters sheet BU names
  for (const r of readSheet(wb, 'Parameters').slice(1)) {
    const buName = safeS(r[0]); if (!buName) continue
    const code = `BU-${buName.replace(/\s+/g,'-').toUpperCase()}`
    await prisma.businessUnit.upsert({ where: { code }, create: { code, name: buName }, update: {} })
    n++
  }
  console.log(`  ✓ ${n} business units`)
}

// v8 workbook (methodology v4.1): CORE, RADAR and FORGE rows are aligned — data starts on row 8.
const FIRST = 7
const V8_CAT: Record<string, string> = {
  'Cyber / IT': 'TECH', 'Supply chain': 'OPS', 'Financial / market': 'FIN', 'Operational': 'OPS',
  'Regulatory / legal': 'REG', 'Strategic': 'STR', 'Reputational': 'REP', 'Geopolitical / hybrid': 'OTHER',
  'People / culture': 'HR', 'Climate / ESG': 'ENV',
}
const v8Cat = (v: any) => V8_CAT[String(v ?? '').trim()] ?? safeCAT(v)

async function importRADAR(wb: XLSX.WorkBook, buId: string) {
  const core = readSheet(wb, 'CORE'); const radar = readSheet(wb, 'RADAR')
  let n = 0
  for (let i = FIRST; i < radar.length; i++) {
    const r = radar[i] ?? []; const c = core[i] ?? []
    const riskId = safeS(r[0]); const name = safeS(r[1])
    if (!riskId || !name || riskId === 'ID') continue
    await prisma.risk.upsert({
      where: { id: `R-${riskId}-${buId}` },
      create: {
        id: `R-${riskId}-${buId}`, businessUnitId: buId, riskId, name,
        category: v8Cat(c[2]) as any,
        probability: safeF(c[3], 0.3), impactEur: safeF(c[4], 10),
        impactScore: safeF(c[9]), expectedLoss: safeF(c[29]),
        velocity: safeF(c[18], 1), propagationRatio: safeF(r[3], 0.5),
        lorentzFactor: 1 / Math.sqrt(1 - Math.min(0.99, safeF(r[3])) ** 2), ttsMonths: safeF(c[17]) * 12,
        phaseProximity: safeF(r[20]), cohFactor: safeF(r[15], 1),
        ewTts: safeF(r[16]), ewTtsLorentz: safeF(r[16]),
        phaseIndex: safeF(r[19]), freedomIndex: safeF(r[18], 0.5),
        entropyS: safeF(r[25]), entropyRatio: safeF(r[25]) / 2,
        urgencyIndex: safeF(r[28]), palmerNoise: safeF(r[9]),
        mcP10: safeF(r[13]), mcP50: safeF(r[12]), mcP90: safeF(r[14]),
        signalStrength: safeF(r[33]), detectionConf: safeF(r[33]),
        notes: safeS(r[32]), amplification: safeF(c[15], 0), accelerationRate: safeF(c[19], 0.15),
      },
      update: { name },
    })
    n++
  }
  console.log(`  ✓ ${n} RADAR risks`)
}

async function importFORGE(wb: XLSX.WorkBook, buId: string) {
  const core = readSheet(wb, 'CORE'); const forge = readSheet(wb, 'FORGE')
  let n = 0
  for (let i = FIRST; i < forge.length; i++) {
    const r = forge[i] ?? []; const c = core[i] ?? []
    const crisisId = safeS(r[0]); const name = safeS(r[1])
    if (!crisisId || !name || crisisId === 'ID' || safeS(r[2]) !== 'FORGE') continue
    await prisma.crisis.upsert({
      where: { id: `C-${crisisId}-${buId}` },
      create: {
        id: `C-${crisisId}-${buId}`, businessUnitId: buId, crisisId, name,
        category: v8Cat(c[2]) as any,
        probability: safeF(r[3], 0.95), impactEur: safeF(c[4], 50),
        velocity: safeF(r[5], 1), severity: safeF(r[4], 5),
        amplification: safeF(r[6], 0), accelerationRate: safeF(c[19], 0.1), propagationRatio: safeF(r[8], 0.5),
        decisionQuality: safeF(r[46], 5), rTts: safeF(r[14]),
        residualEur: safeF(c[13]), residualScore: safeF(c[14]),
        recoveryMonths: 0, urgencyIndex: safeF(r[37]),
        urgencyClass: safeS(r[38]) ?? 'Standard',
        backcast25: safeF(r[26]), backcast50: safeF(r[27]),
        backcast75: safeF(r[28]), backcast95: safeF(r[29]),
        notes: null,
      },
      update: { name },
    })
    n++
  }
  console.log(`  ✓ ${n} FORGE crises`)
}

async function importOpportunities(wb: XLSX.WorkBook, buId: string) {
  const rows = readSheet(wb, 'Opportunities')
  let n = 0
  for (let i = FIRST; i < rows.length; i++) {
    const r = rows[i] ?? []
    const oppId = safeS(r[0]); const name = safeS(r[1])
    if (!oppId || !name || oppId === 'ID') continue
    await prisma.opportunity.upsert({
      where: { id: `O-${oppId}-${buId}` },
      create: {
        id: `O-${oppId}-${buId}`, businessUnitId: buId, oppId, name,
        category: null,
        probability: safeF(r[2], 0.3), upsideEur: safeF(r[3], 10),
        upsideScore: safeF(r[4]), expectedValue: safeF(r[15]),
        windowMonths: safeF(r[5], 1) * 12, stratFit: safeF(r[7], 1) / 3,
        smiAlign: 0.5, captureIdx: safeF(r[18]),
        otsAmplified: safeF(r[12]), investEur: safeF(r[16]),
        roi: safeF(r[17]), priority: safeS(r[14]), readiness: safeF(r[11], 0.5), notes: safeS(r[20]),
      },
      update: { name },
    })
    n++
  }
  console.log(`  ✓ ${n} opportunities`)
}

async function importCalibration(wb: XLSX.WorkBook, buId: string) {
  // v8 Calibration sheet: column C = value, column E = defined name
  const params: Record<string, number> = {}
  for (const r of readSheet(wb, 'Calibration').slice(4)) {
    const k = safeS(r[4]); const v = parseFloat(r[2])
    if (k && !isNaN(v)) params[k] = v
  }
  await prisma.calibration.upsert({
    where: { businessUnitId: buId },
    create: {
      businessUnitId: buId,
      vMax: 1.0, psiC: 1.0,
      beta: params['Beta_c'] ?? 2.0, gamma: params['Gamma_c'] ?? 3.0,
      alpha: 0.15, delta: params['Delta_s'] ?? 0.25,
      ttsHorizon: params['Appetite_RA'] ?? 5.0, kappaCoh: params['Kappa_coh'] ?? 0.2,
      asymmetryFactor: params['Asym_AF'] ?? 1.4,
    },
    update: {},
  })
  console.log('  ✓ Calibration imported (v4.1: ttsHorizon = risk appetite RA, psiC = 1)')
}

async function main() {
  console.log('🚀 CORE v8 Excel import starting...\n   File:', EXCEL_PATH)
  const wb = XLSX.readFile(EXCEL_PATH)
  if (!process.env.ADMIN_PASSWORD) {
    throw new Error('ADMIN_PASSWORD must be set in environment before import')
  }
  const hash = await bcrypt.hash(process.env.ADMIN_PASSWORD, 12)
  await prisma.user.upsert({
    where: { email: process.env.ADMIN_EMAIL ?? 'admin@core-platform.local' },
    create: { email: process.env.ADMIN_EMAIL ?? 'admin@core-platform.local',
      passwordHash: hash, name: process.env.ADMIN_NAME ?? 'Platform Administrator', role: 'ADMIN' },
    update: {},
  })
  await prisma.businessUnit.upsert({
    where: { code: 'DEFAULT' }, create: { code: 'DEFAULT', name: 'Default Organisation' }, update: {},
  })
  const bu = await prisma.businessUnit.findUnique({ where: { code: 'DEFAULT' } })
  await importBusinessUnits(wb)
  await importCalibration(wb, bu!.id)
  await importRADAR(wb, bu!.id)
  await importFORGE(wb, bu!.id)
  await importOpportunities(wb, bu!.id)
  console.log('\n✅ Import complete!')
}

main().catch(e => { console.error('❌', e); process.exit(1) }).finally(() => prisma.$disconnect())
