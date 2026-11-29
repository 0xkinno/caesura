import { createHmac } from 'node:crypto'
import { getKv, type Kv } from './kv.js'

export interface Req { method?: string; headers: Record<string, string | string[] | undefined>; body?: unknown; query?: Record<string, string | string[] | undefined> }
export interface Res {
  status(c: number): Res
  json(b: unknown): void
  setHeader(k: string, v: string): void
  end(b?: string): void
}

export function cors(res: Res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-EvenHub-Device-SN, X-EvenHub-Plugin-Version')
  res.setHeader('Access-Control-Max-Age', '86400')
}

export const header = (req: Req, k: string): string => {
  const v = req.headers[k.toLowerCase()]
  return Array.isArray(v) ? (v[0] ?? '') : (v ?? '')
}

export function clientIp(req: Req): string {
  return header(req, 'x-forwarded-for').split(',')[0]?.trim() || header(req, 'x-real-ip') || 'unknown'
}

/** Handles OPTIONS and the kill switch. Returns true when the request is already answered. */
export function preflight(req: Req, res: Res, env: Record<string, string | undefined> = process.env): boolean {
  cors(res)
  if (req.method === 'OPTIONS') { res.status(204).end(); return true }
  if (env.CAESURA_KILL === '1') { res.status(503).json({ error: 'disabled', reason: 'kill switch is on' }); return true }
  return false
}

/** Fixed window limiter per key. Returns false when over the limit. */
export async function rateLimit(kv: Kv, key: string, limit: number, windowSec: number): Promise<boolean> {
  const bucket = Math.floor(Date.now() / 1000 / windowSec)
  const n = await kv.incr(`rl:${key}:${bucket}`, windowSec + 5)
  return n <= limit
}

/** Spend cap: a hard daily ceiling on calls that cost money. */
export async function underDailyCap(kv: Kv, name: string, cap: number): Promise<boolean> {
  const day = new Date().toISOString().slice(0, 10)
  const n = await kv.incr(`cap:${name}:${day}`, 90_000)
  return n <= cap
}

export function bindingKey(code: string, env: Record<string, string | undefined> = process.env): string {
  return createHmac('sha256', env.CAESURA_BINDING_SECRET ?? 'dev-only-secret').update(code).digest('hex').slice(0, 32)
}

export { getKv }
