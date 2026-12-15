# CORE v7 Risk Management Platform

Enterprise web application for the CORE© (Continuous Opportunity and Risk Dynamics Engine) framework.

## Architecture

```
core-risk-platform/
├── frontend/          Next.js 14 + TypeScript + Tailwind CSS
├── backend/           Node.js + Express + Prisma ORM
├── packages/
│   ├── core-engine/   TTS & OTS base calculations (CORE white paper)
│   ├── radar-engine/  Early warning EW-TTS (RADAR white paper)
│   ├── forge-engine/  Bounded R-TTS & Resilience (FORGE white paper)
│   └── shared-types/  Shared TypeScript interfaces
└── docs/              Architecture and formula documentation
```

## Prerequisites

- Node.js ≥ 18
- PostgreSQL ≥ 14
- npm ≥ 9

## Quick Start

### 1. Install dependencies
```bash
npm install
```

### 2. Configure environment
```bash
cp backend/.env.example backend/.env
# Edit backend/.env — set DATABASE_URL and JWT_SECRET
cp frontend/.env.local.example frontend/.env.local
```

### 3. Set up database
```bash
npm run db:migrate      # Run Prisma migrations
```

### 4. Import Excel data
```bash
# Copy your Excel file:
cp /path/to/CORE_v8_Integrated.xlsx backend/data/

npm run import:excel    # Seeds DB from Excel
```

### 5. Start development servers
```bash
npm run dev             # Starts both frontend (3000) and backend (3001)
```

Open http://localhost:3000 and log in with the admin credentials from your .env.

---

## Access Roles

| Role | Permissions |
|------|-------------|
| **ADMIN** | Full access — all BUs, all data, admin pages |
| **DIVISION_HEAD** | Scoped to assigned business units |
| **RISK_OWNER** | Own risks only within assigned BUs |
| **VIEWER** | Read-only across assigned BUs |

---

## Mathematical Engines (methodology v4.1, December 2026)

All three engines implement the v4.1 white papers. `tests/v41-worked-examples.test.js` checks them
against the worked examples printed in the papers (run after building the packages).

### CORE Engine (`packages/core-engine`) — CORE paper §3–6
```
TTS(t) = {[L × I × V × (1 + A × G(t))] / √(1 − (v/v_max)²)} × [1 + β × (ψ/ψ_c)^γ]
I       = max(2·log_b(€M), 2·band_nonfin − 1),  b = CT^(1/4)          (EBITDA bands)
V       = 1/TTI;  α_k = Z·mean(α_obs) + (1 − Z)·α₀;  G_k = G_(k−1)·exp(α_k·Δt)
v/v_max = T_resp·(1 + CII)/TTI                                       (culture)
A       = min(3, N·S̄·P);  ψ = Σw·TTS_(k−1)/Σw/RA, ψ_c = 1
Phase Index = max(0, Δ²TTS/TTS_(k−1))/0.25 + CV/0.25                 (diagnostic, not a multiplier)
OT = RA × AF;  CCORD: X = (tanh(t+x) − tanh(t−x))/2, T = (tanh(t+x) + tanh(t−x))/2
```

### RADAR Engine (`packages/radar-engine`) — RADAR paper §3–9
```
SSS    = R × (0.35·P + 0.35·C + 0.30·M)                              (signal intake)
EW-TTS = ⟨TTS_ensemble⟩ × Coherence_i,  Coherence_i = 1 + κ√(Σ_(j≠i) ρ_ij²)
```
- Monte Carlo: relative, mean-preserving Palmer noise on L, I, V, A, α, v/v_max; seedable RNG
- Phase Proximity = exp(−(max(0, 1 − EW/RA)/0.5)²) — diagnostic only
- Urgency UI = (EW/RA)(1 + PI)·min(1, T_resp,eff/T_remaining); handoff = any 2 of 4 criteria

### FORGE Engine (`packages/forge-engine`) — FORGE paper §3–7
```
R-TTS_raw = [L × I × log₂(1+V) × (1 + A·min(G,20))] / √(1 − min(v/v_max,0.95)²) × [1 + 2β·σ((ψ−1)/δ)]
R-TTS     = k_h × R-TTS_raw  (k_h fixed at handoff);  R-TTS_res = R-TTS × (1 − CI)
```
- Resilience Index on 0–1 (RC uses target/actual lag); posture RI × SMI at 0.55; PSI = √(RI·SMI)(0.8 + 0.04·AC)
- Milestones 0.7·peak / 0.3·peak / 2·baseline / 0.8·baseline; Decision Outcome Ratio = Outcome / Par

---

## Build Phases

- **Phase 1 (complete):** Scaffolding, schema, engine packages, auth, import
- **Phase 2:** Full RADAR/FORGE/Opportunities UI, charts, forms
- **Phase 3:** CCORD conformal diagrams, Monte Carlo visualisation, aggregation
- **Phase 4:** Admin layer — BU management, user profiles, audit log

## VS Code

Recommended extensions are in `.vscode/extensions.json`.
Use `Ctrl+Shift+P` → "Tasks: Run Task" → "Dev: Start All" to launch.

# Core
