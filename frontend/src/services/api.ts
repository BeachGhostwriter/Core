import axios from 'axios'
import { demoUnit, hasMainSession, leaveDemoSession } from '../demo/session'

export const api = axios.create({
  baseURL: '/api',
  headers: { 'Content-Type': 'application/json' },
})

api.interceptors.request.use(config => {
  const token = localStorage.getItem('core_token')
  if (token) config.headers.Authorization = `Bearer ${token}`
  // Only read by the server inside a demo session: narrows every page to the chosen unit.
  if (demoUnit()) config.headers['X-Demo-Unit'] = demoUnit()
  return config
})

api.interceptors.response.use(
  res => res,
  err => {
    if (err.response?.status === 401) {
      // An expired demo session falls back to the normal one instead of signing the user out.
      if (hasMainSession()) {
        leaveDemoSession()
        window.location.href = '/dashboard'
        return Promise.reject(err)
      }
      localStorage.removeItem('core_token')
      window.location.href = '/login'
    }
    return Promise.reject(err)
  },
)
