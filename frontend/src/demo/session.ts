/** Browser-side bookkeeping for the demo session. The server decides access from the signed token. */
const TOKEN = 'core_token'
const MAIN = 'core_token_main'
const UNIT = 'core_demo_unit'

export const demoUnit = () => localStorage.getItem(UNIT) ?? ''
export const setDemoUnit = (id: string) => localStorage.setItem(UNIT, id)

export function enterDemoSession(token: string) {
  const current = localStorage.getItem(TOKEN)
  if (current) localStorage.setItem(MAIN, current)
  localStorage.setItem(TOKEN, token)
}

/** Puts the normal session back. Returns false when there was none (demo opened from the sign-in page). */
export function leaveDemoSession(): boolean {
  const main = localStorage.getItem(MAIN)
  clearDemoSession()
  if (main) localStorage.setItem(TOKEN, main)
  else localStorage.removeItem(TOKEN)
  return !!main
}

export const hasMainSession = () => !!localStorage.getItem(MAIN)
export function clearDemoSession() {
  localStorage.removeItem(MAIN)
  localStorage.removeItem(UNIT)
}
