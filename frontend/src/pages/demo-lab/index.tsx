import { useEffect, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { RotateCcw, Undo2 } from 'lucide-react'
import { calculateUnit, propagationFromVelocity, velocityFromMonths, PORTFOLIO, type PortfolioRisk } from '@portfolio'
import { AppLayout } from '../../components/layout/AppLayout'
import { api } from '../../services/api'
import { demoUnit } from '../../demo/session'
import { useDraft, useDraftCount, type EditField, type RiskEdit } from '../../demo/draft'

interface LabRisk extends PortfolioRisk { riskId: string; name: string; category: string }
interface Workspace {
  unit: { id: string; name: string; period: string; thresholdEur: number }
  risks: LabRisk[]
  history: Array<{ riskId: string; quarter: string; ewTts: number }>
}

const BADGE: Record<string, string> = { CRITICAL: 'badge-critical', HIGH: 'badge-high', MEDIUM: 'badge-medium', LOW: 'badge-low', MONITOR: 'badge-monitor' }
const num = (v: number, d = 1) => v.toLocaleString('en-GB', { minimumFractionDigits: d, maximumFractionDigits: d })
const pickEdit = (r: RiskEdit): RiskEdit => ({
  id: r.id, probability: r.probability, impactEur: r.impactEur, velocity: r.velocity, amplification: r.amplification, controlEffectiveness: r.controlEffectiveness,
})

/** Number box that lets you type freely and only reports values inside the allowed range. */
function NumberCell({ value, min, max, step, decimals, label, changed, onChange }: {
  value: number; min: number; max: number; step: number; decimals: number; label: string; changed: boolean; onChange: (v: number) => void
}) {
  const shown = String(Number(value.toFixed(decimals)))
  const [text, setText] = useState(shown)
  const [focused, setFocused] = useState(false)
  useEffect(() => { if (!focused) setText(shown) }, [shown, focused])
  const typed = Number(text)
  const invalid = text.trim() === '' || !Number.isFinite(typed) || typed < min || typed > max
  return (
    <input type="number" inputMode="decimal" aria-label={label} aria-invalid={invalid} title={invalid ? `Enter a number from ${min} to ${max}` : undefined}
      min={min} max={max} step="any" value={text}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onKeyDown={e => {
        // step="any" keeps existing decimals valid; the arrow keys still move in useful steps.
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
        e.preventDefault()
        const v = Math.min(max, Math.max(min, (Number.isFinite(typed) ? typed : value) + (e.key === 'ArrowUp' ? step : -step)))
        setText(String(Number(v.toFixed(decimals)))); onChange(v)
      }}
      onChange={e => {
        setText(e.target.value)
        const v = Number(e.target.value)
        if (e.target.value.trim() !== '' && Number.isFinite(v) && v >= min && v <= max) onChange(v)
      }}
      className={`w-20 rounded-md border px-2 py-1 text-right text-sm tabular-nums hover:border-gray-400 focus:outline-none focus:ring-2 focus:ring-brand-500 ${
        invalid ? 'border-red-400 bg-red-50' : changed ? 'border-brand-500 bg-brand-50 font-semibold' : 'border-gray-200 bg-white'}`} />
  )
}

function Kpi({ label, now, saved, note }: { label: string; now: string; saved: string; note: string }) {
  return (
    <div className="card p-5">
      <p className="text-xs text-gray-500 font-medium">{label}</p>
      <p className="text-2xl font-bold text-gray-900 mt-0.5 tabular-nums">{now}</p>
      <p className="text-xs text-gray-500 mt-0.5">{now === saved ? note : `Saved: ${saved}`}</p>
    </div>
  )
}

export default function DemoLabPage() {
  const qc = useQueryClient()
  const [unitId, setUnitId] = useState(demoUnit())
  const [selected, setSelected] = useState<string | null>(null)
  const [confirmReset, setConfirmReset] = useState(false)
  const [resetError, setResetError] = useState('')
  const [resetting, setResetting] = useState(false)
  const { risks: draft, units: unitDraft, setRisk, setUnit, clear } = useDraft()
  const count = useDraftCount()

  useEffect(() => {
    const sync = () => { setUnitId(demoUnit()); setSelected(null) }
    window.addEventListener('demo-unit', sync)
    return () => window.removeEventListener('demo-unit', sync)
  }, [])

  const { data, isLoading, isError } = useQuery<Workspace>({
    queryKey: ['demo-workspace', unitId], enabled: !!unitId,
    queryFn: () => api.get('/demo/workspace', { params: { unit: unitId } }).then(r => r.data.data),
  })

  const model = useMemo(() => {
    if (!data) return null
    const threshold = unitDraft[data.unit.id] ?? data.unit.thresholdEur
    const live = data.risks.map(r => {
      const e = draft[r.id]
      return e ? { ...r, ...e, propagationRatio: propagationFromVelocity(e.velocity) } : r
    })
    const before = calculateUnit(data.risks, data.unit.thresholdEur)
    const after = calculateUnit(live, threshold)
    // Ordered by the saved score, so rows stay put while numbers are being typed.
    const rows = live
      .map((r, i) => ({ r, saved: data.risks[i], now: after.results.get(r.id)!, was: before.results.get(r.id)! }))
      .sort((a, b) => b.was.ewTts - a.was.ewTts)
    const sum = (k: 'now' | 'was') => ({
      el: rows.reduce((s, x) => s + x[k].expectedLoss, 0),
      urgent: rows.filter(x => x[k].priority === 'CRITICAL' || x[k].priority === 'HIGH').length,
      late: rows.filter(x => x[k].boundary === 'CROSSED').length,
    })
    return { threshold, rows, psiNow: after.psi, psiWas: before.psi, now: sum('now'), was: sum('was') }
  }, [data, draft, unitDraft])

  const reset = async () => {
    setResetting(true); setResetError('')
    try {
      await api.post('/demo/reset')
      clear()
      await qc.invalidateQueries()
      setConfirmReset(false)
    } catch (e: any) {
      setResetError(e.response?.data?.message ?? 'Reset failed. Nothing was changed.')
    } finally { setResetting(false) }
  }

  const focus = model?.rows.find(x => x.r.id === selected) ?? model?.rows[0]
  const history = useMemo(() => {
    if (!data || !focus) return []
    const h = data.history.filter(p => p.riskId === focus.r.id).map(p => ({ quarter: p.quarter, saved: p.ewTts, now: null as number | null }))
    if (h.length && Math.abs(focus.now.ewTts - focus.was.ewTts) > 0.005) {
      if (h.length > 1) h[h.length - 2].now = h[h.length - 2].saved
      h[h.length - 1].now = focus.now.ewTts
    }
    return h
  }, [data, focus])

  return (
    <AppLayout>
      {!unitId ? (
        <div className="card p-10 text-center text-sm text-gray-600">Choose a unit in the green bar above to edit its numbers.</div>
      ) : isLoading ? (
        <div className="card p-10 text-center text-sm text-gray-500">Loading demo data…</div>
      ) : isError || !data || !model ? (
        <div className="card p-10 text-center text-sm text-red-700">The demo data could not be loaded. Reload the page to try again.</div>
      ) : (
        <div className="space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold text-gray-900">{data.unit.name}</h2>
              <p className="text-sm text-gray-500">{data.risks.length} risks from the unit's last report, {data.unit.period}. Amounts in EUR million.</p>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" className="btn-secondary disabled:opacity-50" disabled={!count} onClick={clear}><Undo2 className="w-4 h-4" /> Undo unsaved</button>
              <button type="button" className="btn-secondary" onClick={() => { setResetError(''); setConfirmReset(true) }}><RotateCcw className="w-4 h-4" /> Reset to original</button>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Kpi label="Expected loss (€M)" now={num(model.now.el)} saved={num(model.was.el)} note="Sum of probability × impact" />
            <Kpi label="Appetite used" now={`${Math.round(model.psiNow * 100)}%`} saved={`${Math.round(model.psiWas * 100)}%`} note={`Expected loss against ${PORTFOLIO.appetiteMultiple} × threshold`} />
            <Kpi label="Critical or high risks" now={String(model.now.urgent)} saved={String(model.was.urgent)} note={`Out of ${data.risks.length}`} />
            <Kpi label="Too late to respond" now={String(model.now.late)} saved={String(model.was.late)} note="Response takes longer than time to impact" />
          </div>

          <div className="card">
            <div className="card-header flex-wrap justify-between">
              <div className="min-w-0 max-w-2xl">
                <h3 className="font-semibold text-sm text-gray-900 truncate" title={focus?.r.name}>Score history: {focus?.r.name}</h3>
                <p className="text-xs text-gray-500 mt-0.5">EW-TTS per reported quarter. The dashed grey line is where High starts (16.7). Select a risk below to show it here.</p>
              </div>
              <label className="flex items-center gap-2 text-sm text-gray-700">
                Critical loss threshold (€M)
                <NumberCell value={model.threshold} min={0.1} max={100000} step={5} decimals={1} label="Critical loss threshold in EUR million"
                  changed={unitDraft[data.unit.id] !== undefined} onChange={v => setUnit(data.unit.id, v, data.unit.thresholdEur)} />
              </label>
            </div>
            <div className="card-body h-56">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={history} margin={{ top: 8, right: 24, bottom: 0, left: 0 }}>
                  <CartesianGrid stroke="#f0f0f0" vertical={false} />
                  <XAxis dataKey="quarter" tick={{ fontSize: 11, fill: '#6b7280' }} tickLine={false} minTickGap={24} />
                  <YAxis tick={{ fontSize: 11, fill: '#6b7280' }} tickLine={false} axisLine={false} width={48} domain={[0, 'auto']} />
                  <Tooltip formatter={(v: any, n: any) => [num(Number(v), 2), n]} contentStyle={{ fontSize: 12 }} />
                  <ReferenceLine y={PORTFOLIO.horizon} stroke="#9ca3af" strokeDasharray="4 3" ifOverflow="extendDomain" />
                  <Line name="Saved" dataKey="saved" stroke="#006338" strokeWidth={2} dot={{ r: 3 }} isAnimationActive={false} />
                  <Line name="Your change" dataKey="now" stroke="#ea580c" strokeWidth={2} strokeDasharray="5 3" dot={{ r: 4 }} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="card overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 border-b border-gray-200 text-xs text-gray-600">
                <tr>
                  <th className="px-4 py-2.5 text-left font-semibold">Risk</th>
                  <th className="px-2 py-2.5 text-right font-semibold">Probability %</th>
                  <th className="px-2 py-2.5 text-right font-semibold">Impact €M</th>
                  <th className="px-2 py-2.5 text-right font-semibold">Months to impact</th>
                  <th className="px-2 py-2.5 text-right font-semibold">Amplification</th>
                  <th className="px-2 py-2.5 text-right font-semibold">Control %</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Expected loss</th>
                  <th className="px-3 py-2.5 text-right font-semibold">EW-TTS</th>
                  <th className="px-4 py-2.5 text-left font-semibold">Priority</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {model.rows.map(({ r, saved, now, was }) => {
                  const cell = (field: EditField, value: number, label: string, min: number, max: number, step: number, decimals: number, toStored: (v: number) => number) => (
                    <td className="px-2 py-1.5 text-right">
                      <NumberCell value={value} min={min} max={max} step={step} decimals={decimals} label={`${label}: ${r.name}`}
                        changed={Math.abs(r[field] - saved[field]) > 1e-9}
                        onChange={v => { setSelected(r.id); setRisk({ ...pickEdit(r), [field]: toStored(v) }, pickEdit(saved)) }} />
                    </td>
                  )
                  return (
                    <tr key={r.id} className={r.id === focus?.r.id ? 'bg-brand-50' : 'hover:bg-gray-50'}>
                      <td className="px-4 py-1.5 max-w-xs">
                        <button type="button" title={r.name} onClick={() => setSelected(r.id)}
                          className="block w-full truncate rounded text-left text-gray-900 hover:text-brand-700 hover:underline active:text-brand-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500">{r.name}</button>
                        <span className="text-xs text-gray-500">{r.riskId} · {r.category}</span>
                      </td>
                      {cell('probability', r.probability * 100, 'Probability in percent', 0.1, 100, 5, 1, v => v / 100)}
                      {cell('impactEur', r.impactEur, 'Impact in EUR million', 0, 100000, 1, 2, v => v)}
                      {cell('velocity', 12 / r.velocity, 'Months to impact', 0.5, 60, 1, 1, velocityFromMonths)}
                      {cell('amplification', r.amplification, 'Amplification', 0, 5, 0.1, 2, v => v)}
                      {cell('controlEffectiveness', r.controlEffectiveness * 100, 'Control effectiveness in percent', 0, 100, 5, 0, v => v / 100)}
                      <td className="px-3 py-1.5 text-right tabular-nums">{num(now.expectedLoss, 2)}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums font-semibold">
                        {num(now.ewTts, 1)}
                        {num(now.ewTts, 1) !== num(was.ewTts, 1) && <span className="block text-xs font-normal text-gray-500">was {num(was.ewTts, 1)}</span>}
                      </td>
                      <td className="px-4 py-1.5"><span className={BADGE[now.priority]}>{now.priority}</span></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {confirmReset && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <div role="alertdialog" aria-modal="true" aria-labelledby="reset-title" className="bg-white rounded-xl shadow-2xl w-full max-w-md p-6 space-y-4">
            <h2 id="reset-title" className="font-semibold text-gray-900">Reset all demo data?</h2>
            <p className="text-sm text-gray-600">Every unit goes back to the numbers first loaded. Saved changes, and any risks you added in the demo, are deleted.</p>
            {resetError && <p role="alert" className="text-sm text-red-700">{resetError}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={() => setConfirmReset(false)} disabled={resetting}>Cancel</button>
              <button type="button" className="btn-primary disabled:opacity-60" onClick={reset} disabled={resetting}>{resetting ? 'Resetting…' : 'Reset demo data'}</button>
            </div>
          </div>
        </div>
      )}
    </AppLayout>
  )
}
