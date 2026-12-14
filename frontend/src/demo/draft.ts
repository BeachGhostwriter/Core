import { create } from 'zustand'
import type { PortfolioRisk } from '@portfolio'
import { api } from '../services/api'

export type EditField = 'probability' | 'impactEur' | 'velocity' | 'amplification' | 'controlEffectiveness'
export type RiskEdit = Pick<PortfolioRisk, 'id' | EditField>

/** Unsaved numbers. Kept outside the page so they survive switching unit or page. */
interface DraftState {
  risks: Record<string, RiskEdit>
  units: Record<string, number>
  setRisk: (edit: RiskEdit, original: RiskEdit) => void
  setUnit: (id: string, threshold: number, original: number) => void
  clear: () => void
}

const FIELDS: EditField[] = ['probability', 'impactEur', 'velocity', 'amplification', 'controlEffectiveness']

export const useDraft = create<DraftState>(set => ({
  risks: {},
  units: {},
  setRisk: (edit, original) => set(s => {
    const risks = { ...s.risks }
    if (FIELDS.every(f => Math.abs(edit[f] - original[f]) < 1e-9)) delete risks[edit.id]
    else risks[edit.id] = edit
    return { risks }
  }),
  setUnit: (id, threshold, original) => set(s => {
    const units = { ...s.units }
    if (threshold === original) delete units[id]
    else units[id] = threshold
    return { units }
  }),
  clear: () => set({ risks: {}, units: {} }),
}))

export const useDraftCount = () => useDraft(s => Object.keys(s.risks).length + Object.keys(s.units).length)

export async function saveDraft() {
  const { risks, units } = useDraft.getState()
  await api.post('/demo/save', {
    risks: Object.values(risks),
    units: Object.entries(units).map(([id, thresholdEur]) => ({ id, thresholdEur })),
  })
}
