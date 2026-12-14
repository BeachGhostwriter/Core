import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { FlaskConical, LogOut, Save } from 'lucide-react'
import { api } from '../../services/api'
import { useAuth } from '../../context/AuthContext'
import { demoUnit, setDemoUnit } from '../../demo/session'
import { saveDraft, useDraft, useDraftCount } from '../../demo/draft'

export function DemoBar() {
  const qc = useQueryClient()
  const navigate = useNavigate()
  const location = useLocation()
  const { exitDemo } = useAuth()
  const count = useDraftCount()
  const [unit, setUnit] = useState(demoUnit())
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved'>('idle')
  const [error, setError] = useState('')

  const { data: units = [] } = useQuery<any[]>({ queryKey: ['demo-units'], queryFn: () => api.get('/demo/units').then(r => r.data.data) })

  useEffect(() => {
    if (!count) return
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [count])

  const pick = (id: string) => {
    setUnit(id); setDemoUnit(id)
    window.dispatchEvent(new Event('demo-unit'))
    qc.invalidateQueries()
  }

  const save = async () => {
    setStatus('saving'); setError('')
    try {
      await saveDraft()
      await qc.invalidateQueries()
      useDraft.getState().clear()
      setStatus('saved')
    } catch (e: any) {
      setStatus('idle')
      setError(e.response?.data?.message ?? 'Save failed. Your changes are still here, try again.')
    }
  }

  const exit = () => {
    if (count && !window.confirm(`Leave the demo and lose ${count} unsaved ${count === 1 ? 'change' : 'changes'}?`)) return
    useDraft.getState().clear()
    // Let the beforeunload warning detach before the page reloads.
    setTimeout(exitDemo, 0)
  }

  return (
    <div className="bg-brand-800 text-white flex-shrink-0">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-6 py-2 text-sm">
        <span className="flex items-center gap-2 font-semibold"><FlaskConical className="w-4 h-4" /> Demo data</span>
        <label className="flex items-center gap-2 min-w-0">
          <span className="text-brand-100">Unit</span>
          <select value={unit} onChange={e => pick(e.target.value)}
            className="max-w-sm rounded-md bg-brand-900 border border-brand-600 px-2 py-1 text-sm text-white hover:border-brand-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-300">
            <option value="">All units ({units.reduce((s, u) => s + u.risks, 0).toLocaleString('en-GB')} risks)</option>
            {units.map(u => <option key={u.id} value={u.id}>{u.name} ({u.risks})</option>)}
          </select>
        </label>
        <div className="flex items-center gap-2 ml-auto">
          <span role="status" className={error ? 'text-red-200' : 'text-brand-100'}>
            {error || (count ? `${count} unsaved ${count === 1 ? 'change' : 'changes'}` : status === 'saved' ? 'Saved' : '')}
          </span>
          {location.pathname !== '/demo-lab' && (
            <button type="button" onClick={() => navigate('/demo-lab')}
              className="btn border border-brand-400 py-1 text-white hover:bg-brand-700 active:bg-brand-900 focus-visible:ring-brand-300">Edit numbers</button>
          )}
          <button type="button" onClick={save} disabled={!count || status === 'saving'}
            className="btn bg-white py-1 text-brand-800 hover:bg-brand-100 active:bg-brand-200 focus-visible:ring-brand-300 disabled:opacity-50 disabled:hover:bg-white">
            <Save className="w-4 h-4" /> {status === 'saving' ? 'Saving…' : 'Save'}
          </button>
          <button type="button" onClick={exit}
            className="btn py-1 text-brand-100 hover:bg-brand-700 hover:text-white active:bg-brand-900 focus-visible:ring-brand-300">
            <LogOut className="w-4 h-4" /> Exit demo
          </button>
        </div>
      </div>
    </div>
  )
}
