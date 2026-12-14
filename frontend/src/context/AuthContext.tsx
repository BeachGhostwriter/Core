import { createContext, useContext, useState, useEffect, ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import type { AuthUser } from 'shared-types'
import { api } from '../services/api'
import { clearDemoSession, enterDemoSession, leaveDemoSession, setDemoUnit } from '../demo/session'

interface AuthContextType {
  user: AuthUser | null
  isLoading: boolean
  login: (email: string, password: string, clientCode: string) => Promise<void>
  logout: () => void
  setSkipIntro: (skip: boolean) => Promise<void>
  isDemo: boolean
  openDemo: (email: string, password: string, clientCode: string) => Promise<void>
  exitDemo: () => void
  isAdmin: boolean
  isDivisionHead: boolean
  isRiskOwner: boolean
}

const AuthContext = createContext<AuthContextType>({} as AuthContextType)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const navigate = useNavigate()

  useEffect(() => {
    const token = localStorage.getItem('core_token')
    if (token) {
      api.get('/auth/me')
        .then(res => setUser(res.data.data))
        .catch(() => localStorage.removeItem('core_token'))
        .finally(() => setIsLoading(false))
    } else {
      setIsLoading(false)
    }
  }, [])

  const login = async (email: string, password: string, clientCode: string) => {
    const res = await api.post('/auth/login', { email, password, clientCode })
    const { token, user } = res.data.data
    clearDemoSession()
    localStorage.setItem('core_token', token)
    if (user.demo) return startDemo()
    api.defaults.headers.common['Authorization'] = `Bearer ${token}`
    setUser(user)
    navigate(user.skipIntro ? '/dashboard' : '/intro')
  }

  // Reloading the page guarantees that nothing cached from one data set shows up in the other.
  const startDemo = async () => {
    const units: any[] = (await api.get('/demo/units')).data.data
    const first = [...units].sort((a, b) => b.risks - a.risks)[0]
    if (first) setDemoUnit(first.id)
    window.location.assign('/demo-lab')
  }

  const openDemo = async (email: string, password: string, clientCode: string) => {
    const res = await api.post('/demo/login', { email, password, clientCode })
    enterDemoSession(res.data.data.token)
    await startDemo()
  }

  const exitDemo = () => {
    window.location.assign(leaveDemoSession() ? '/dashboard' : '/login')
  }

  const logout = () => {
    clearDemoSession()
    localStorage.removeItem('core_token')
    delete api.defaults.headers.common['Authorization']
    setUser(null)
    navigate('/login')
  }

  const setSkipIntro = async (skip: boolean) => {
    setUser((prev) => (prev ? { ...prev, skipIntro: skip } : prev))
    await api.patch('/auth/preferences', { skipIntro: skip }).catch(() => {})
  }

  return (
    <AuthContext.Provider value={{
      user, isLoading, login, logout, setSkipIntro, openDemo, exitDemo,
      isDemo: !!user?.demo,
      isAdmin: user?.role === 'ADMIN',
      isDivisionHead: user?.role === 'DIVISION_HEAD',
      isRiskOwner: user?.role === 'RISK_OWNER',
    }}>
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => useContext(AuthContext)
