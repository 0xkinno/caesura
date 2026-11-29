import { getKv, preflight, type Req, type Res } from './_lib/http.js'

export const config = { runtime: 'nodejs' }

async function probe(name: string, fn: () => Promise<void>) {
  const t0 = Date.now()
  try { await fn(); return { name, ok: true, ms: Date.now() - t0, at: new Date().toISOString() } }
  catch (e) { return { name, ok: false, ms: Date.now() - t0, at: new Date().toISOString(), error: e instanceof Error ? e.message : 'error' } }
}

/** Measured, never hard coded: every row is a real call made now, with its timestamp. */
export default async function handler(req: Req, res: Res) {
  if (preflight(req, res)) return
  res.setHeader('Cache-Control', 'no-store')
  const kv = getKv()
  const checks = await Promise.all([
    probe(`redis (${kv.kind})`, async () => { await kv.set('health:ping', String(Date.now()), 60); if (!(await kv.get('health:ping'))) throw new Error('no read back') }),
    probe('openrouter', async () => {
      if (!process.env.OPENROUTER_API_KEY) throw new Error('no key configured')
      const r = await fetch('https://openrouter.ai/api/v1/auth/key', { headers: { authorization: `Bearer ${process.env.OPENROUTER_API_KEY}` }, signal: AbortSignal.timeout(4000) })
      if (!r.ok) throw new Error(`status ${r.status}`)
    }),
    probe('groq', async () => {
      if (!process.env.GROQ_API_KEY) throw new Error('no key configured')
      const r = await fetch('https://api.groq.com/openai/v1/models', { headers: { authorization: `Bearer ${process.env.GROQ_API_KEY}` }, signal: AbortSignal.timeout(4000) })
      if (!r.ok) throw new Error(`status ${r.status}`)
    }),
  ])
  res.status(200).json({ ok: checks.every((c) => c.ok), at: new Date().toISOString(), version: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? 'local', model: process.env.OPENROUTER_MODEL ?? 'meta-llama/llama-3.3-70b-instruct', checks })
}
