import { useLocation } from 'react-router-dom'
import { useState } from 'react'
import { Bell, FlaskConical, RefreshCw } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { DemoDialog } from '../demo/DemoDialog'

interface PageMeta {
  title: string
  description: string
  formula?: string
}

const PAGE_META: Record<string, PageMeta> = {
  '/dashboard': {
    title: 'Executive Dashboard',
    description: 'A single-page view of the organisation’s overall risk and opportunity posture — resilience, strategic mobility, and headline exposure figures rolled up from every risk and crisis on the register. Built on the CORE© engine, the shared scoring foundation that RADAR© and FORGE© both extend.',
    formula: 'TTS(t) = { [L(t) × I(t) × V(t) × (1 + A × exp(α·t))] / √(1 − (v/v_max)²) } × [1 + β × (ψ/ψ_c)^γ]',
  },
  '/radar': {
    title: 'RADAR — Risk Assessment Detection & Alert Register',
    description: 'Early-warning register for emerging risks before they crystallise into crises. Extends the base CORE© score with Monte Carlo ensemble simulation, phase-transition detection, and decision-freedom tracking — so a risk that’s accelerating gets flagged before it becomes the largest one on the register.',
    formula: 'EW-TTS(t) = ⟨TTS_ensemble(t)⟩ × Coherence Factor × Phase Proximity',
  },
  '/forge': {
    title: 'FORGE — Focused Organisational Response & Governance Engine',
    description: 'Active crisis management for risks that have already crystallised. Bounds the score so it stays useful under extreme conditions, and adds a Resilience Index and backcasted recovery milestones to guide the response.',
    formula: 'R-TTS = [L × I × log₂(1+V) × (1 + A × min(exp(αt), 20))] / √(1 − min(v/v_max, 0.95)²) × [1 + β × σ((ψ−ψ_c)/δ)]',
  },
  '/opportunities': {
    title: 'Opportunities Register',
    description: 'The mirror image of RADAR© — tracks strategic openings using the same trajectory mathematics, so upside is measured with the same rigour as downside instead of living in a separate, less disciplined process.',
  },
  '/top-risks': {
    title: 'Top 10 Risks',
    description: 'The highest-urgency risks across the organisation, ranked by trajectory rather than raw severity — a risk that’s accelerating can outrank one that’s merely large.',
  },
  '/risk-control': {
    title: 'Risk Control Matrix',
    description: 'Every control mapped against the risks it mitigates, with strength and quality scores that feed directly into the Resilience Index on the Executive Dashboard.',
  },
  '/risk-interaction': {
    title: 'Risk Interaction Map',
    description: 'How risks influence each other — the correlation and cascade relationships a flat risk register can’t show, but that drive the Coherence Factor inside RADAR©.',
  },
  '/risk-aggregation': {
    title: 'Risk Aggregation & Monte Carlo',
    description: 'Portfolio-level roll-up of expected loss and cash-flow-at-risk, with Monte Carlo confidence bands (P10 / P50 / P90) across the whole register rather than a single point estimate.',
  },
  '/long-term-risks': {
    title: 'Long-term Risk Horizon',
    description: 'Risks tracked over a multi-year horizon rather than the current quarter — for exposures that build slowly but matter enormously once they arrive.',
  },
  '/conformal': {
    title: 'CCORD Conformal Diagram',
    description: 'Plots every risk’s trajectory through time and severity on a single bounded diagram, so position and direction of travel matter as much as the current score.',
  },
  '/calibration': {
    title: 'Organisational Calibration',
    description: 'The parameters (α, β, γ, ψ_c, v_max…) that tune how sharply the CORE© / RADAR© / FORGE© formulas react for this organisation — different sectors and risk maturities need different settings.',
  },
  '/objectives': {
    title: 'Strategic Objectives',
    description: 'Links risks and opportunities back to the goals they threaten or support, so risk management stays tied to what the organisation is actually trying to achieve.',
  },
  '/demo-lab': {
    title: 'Demo workspace',
    description: 'Change the demo numbers and see the scores recalculate as you type. Save keeps your changes and updates every other page in the demo.',
    formula: 'EW-TTS = L × I_score × V × (1 + A·e^(α·t)) × γ × [1 + 2·ψ³] × ensemble × coherence × phase    ψ = expected loss ÷ (4 × threshold)',
  },
  '/admin/users': {
    title: 'User Management',
    description: 'Manage who has access to this platform and at what permission level.',
  },
  '/admin/business-units': {
    title: 'Business Units',
    description: 'The organisational units risks and crises are scoped to — each with its own calibration and risk appetite.',
  },
  '/admin/parameters': {
    title: 'System Parameters',
    description: 'Organisation-wide settings that apply across all business units.',
  },
  '/admin/formulas': {
    title: 'Formula Reference',
    description: 'The full mathematical reference for every score this platform computes.',
  },
}

export function TopBar() {
  const location = useLocation()
  const { user, isAdmin, isDemo } = useAuth()
  const [demoOpen, setDemoOpen] = useState(false)
  const meta = PAGE_META[location.pathname] ?? { title: 'CORE Performance Enhancement', description: '' }
  return (
    <header className="bg-white border-b border-gray-200 flex-shrink-0">
      <div className="flex items-start px-6 py-4 gap-4">
        <div className="flex-1 min-w-0">
          <h1 className="text-2xl font-bold text-brand-400 leading-tight">{meta.title}</h1>
          {meta.description && (
            <p className="text-sm text-gray-500 mt-1 max-w-3xl leading-relaxed">{meta.description}</p>
          )}
          {meta.formula && (
            <p className="text-xs font-mono text-brand-700 bg-brand-50 border border-brand-100 rounded-md px-3 py-2 mt-2 inline-block break-all">
              {meta.formula}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2 flex-shrink-0 pt-1">
          {isAdmin && !isDemo && (
            <button type="button" onClick={() => setDemoOpen(true)} className="btn-primary whitespace-nowrap">
              <FlaskConical className="w-4 h-4" /> Load demo data
            </button>
          )}
          <button className="p-1.5 text-gray-400 hover:text-gray-600 rounded-lg hover:bg-gray-100">
            <Bell className="w-4 h-4" />
          </button>
          <button className="p-1.5 text-gray-400 hover:text-gray-600 rounded-lg hover:bg-gray-100">
            <RefreshCw className="w-4 h-4" />
          </button>
          <span className="text-xs text-gray-500 bg-gray-100 px-2 py-1 rounded-full">
            {user?.role?.toLowerCase().replace('_', ' ')}
          </span>
        </div>
      </div>
      {demoOpen && <DemoDialog onClose={() => setDemoOpen(false)} />}
    </header>
  )
}
