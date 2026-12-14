import { AsyncLocalStorage } from 'async_hooks'

/** Set per request by `authenticate` when the signed token carries demo: true. */
const store = new AsyncLocalStorage<{ demo: true }>()

export const DEMO_SCHEMA = 'core_sandbox'
export const DEMO_CLIENT_CODE = 'DEMO'
export const isDemoRequest = () => store.getStore()?.demo === true
export const runAsDemo = <T>(fn: () => T): T => store.run({ demo: true }, fn)
