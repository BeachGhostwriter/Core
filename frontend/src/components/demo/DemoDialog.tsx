import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'

export function DemoDialog({ onClose }: { onClose: () => void }) {
  const { user, openDemo } = useAuth()
  const [email, setEmail] = useState(user?.email ?? '')
  const [password, setPassword] = useState('')
  const [clientCode, setClientCode] = useState('DEMO')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const passwordRef = useRef<HTMLInputElement>(null)

  useEffect(() => { passwordRef.current?.focus() }, [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(''); setLoading(true)
    try { await openDemo(email, password, clientCode) }
    catch (err: any) {
      setError(err.response?.data?.message ?? 'The demo data could not be loaded. Try again.')
      setLoading(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <div role="dialog" aria-modal="true" aria-labelledby="demo-title" className="bg-white rounded-xl shadow-2xl w-full max-w-md">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200">
          <h2 id="demo-title" className="font-semibold text-gray-900">Load demo data</h2>
          <button type="button" aria-label="Close" onClick={onClose}
            className="rounded text-gray-400 hover:text-gray-600 active:text-gray-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500">
            <X className="w-5 h-5" />
          </button>
        </div>
        <form onSubmit={submit} className="px-6 py-5 space-y-4">
          <p className="text-sm text-gray-600">
            The demo has its own password, separate from your normal sign-in. Nothing you do in it changes your own risk register.
          </p>
          {error && <div role="alert" className="bg-red-50 border border-red-200 text-red-700 px-3 py-2 rounded-lg text-sm">{error}</div>}
          <div>
            <label className="label" htmlFor="demo-email">Email address</label>
            <input id="demo-email" type="email" className="input" value={email} onChange={e => setEmail(e.target.value)} required />
          </div>
          <div>
            <label className="label" htmlFor="demo-password">Demo password</label>
            <input id="demo-password" ref={passwordRef} type="password" autoComplete="off" className="input" value={password} onChange={e => setPassword(e.target.value)} required />
          </div>
          <div>
            <label className="label" htmlFor="demo-client">Client code</label>
            <input id="demo-client" className="input" value={clientCode} onChange={e => setClientCode(e.target.value.toUpperCase())} required />
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn-primary disabled:opacity-60" disabled={loading}>{loading ? 'Loading…' : 'Load demo data'}</button>
          </div>
        </form>
      </div>
    </div>
  )
}
