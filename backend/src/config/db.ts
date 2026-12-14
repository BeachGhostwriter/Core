import { PrismaClient } from '@prisma/client'
import { config } from './env'
import { DEMO_SCHEMA, isDemoRequest } from '../demo/context'

declare global {
  var __prisma: PrismaClient | undefined
  var __prismaDemo: PrismaClient | undefined
}

const log: any = process.env.NODE_ENV === 'development' ? ['query', 'error'] : ['error']

const mainClient = global.__prisma ?? new PrismaClient({
  datasources: config.DATABASE_URL ? { db: { url: config.DATABASE_URL } } : undefined,
  log,
})

if (process.env.NODE_ENV !== 'production') global.__prisma = mainClient

// The demo workspace has the same tables in its own schema, reached through its own client.
function demoClient(): PrismaClient {
  if (!global.__prismaDemo) {
    const url = new URL(config.DATABASE_URL)
    url.searchParams.set('schema', DEMO_SCHEMA)
    global.__prismaDemo = new PrismaClient({ datasources: { db: { url: url.toString() } }, log: ['error'] })
  }
  return global.__prismaDemo
}

/** Resolves to the demo client inside a demo request and to the live client everywhere else. */
export const prisma = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    const client: any = isDemoRequest() ? demoClient() : mainClient
    const value = client[prop]
    return typeof value === 'function' ? value.bind(client) : value
  },
})
