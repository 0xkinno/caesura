import { clientIp, getKv, preflight, rateLimit, type Req, type Res } from './_lib/http.js'

export const config = { runtime: 'nodejs' }
export const COUNTERS = ['held', 'released', 'collapsed', 'sent', 'refused', 'retracted', 'drafts', 'stt'] as const

/** Persistent counters since launch (they survive deploys because they live in Redis). */
export default async function handler(req: Req, res: Res) {
  if (preflight(req, res)) return
  const kv = getKv()
  res.setHeader('Cache-Control', 'no-store')
  if (req.method === 'POST') {
    const c = String((req.body as { counter?: string } | undefined)?.counter ?? '')
    if (!(COUNTERS as readonly string[]).includes(c)) return res.status(400).json({ error: 'unknown counter' })
    if (!(await rateLimit(kv, `stats:${clientIp(req)}`, 300, 60))) return res.status(429).json({ error: 'rate-limited' })
    await kv.incr(`stat:${c}`)
    return res.status(200).json({ ok: true })
  }
  const out: Record<string, number> = {}
  for (const c of COUNTERS) out[c] = Number((await kv.get(`stat:${c}`)) ?? 0)
  const since = (await kv.get('stat:since')) ?? (await (async () => { const n = new Date().toISOString(); await kv.set('stat:since', n); return n })())
  return res.status(200).json({ since, backend: kv.kind, counters: out })
}
