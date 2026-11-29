import { filterDraft } from '../packages/core/src/reply/filter.js'
import { draftPrompt } from '../packages/core/src/reply/options.js'
import { clientIp, getKv, preflight, rateLimit, underDailyCap, type Req, type Res } from './_lib/http.js'

export const config = { runtime: 'nodejs' }

/**
 * One message and at most three prior lines go to the model, only when a card is about to show. The output is
 * filtered here as well as on the phone. Keys never leave the server.
 */
export default async function handler(req: Req, res: Res) {
  if (preflight(req, res)) return
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' })
  const key = process.env.OPENROUTER_API_KEY
  if (!key) return res.status(503).json({ text: null, reason: 'no-key' })
  const kv = getKv()
  if (!(await rateLimit(kv, `draft:${clientIp(req)}`, 30, 60))) return res.status(429).json({ text: null, reason: 'rate-limited' })
  if (!(await underDailyCap(kv, 'draft', Number(process.env.CAESURA_DRAFT_CAP ?? 3000)))) return res.status(429).json({ text: null, reason: 'daily-cap' })
  const b = (req.body ?? {}) as { message?: unknown; prior?: unknown }
  const message = typeof b.message === 'string' ? b.message.slice(0, 600) : ''
  const prior = Array.isArray(b.prior) ? b.prior.filter((x): x is string => typeof x === 'string').slice(-3).map((x) => x.slice(0, 300)) : []
  if (!message) return res.status(400).json({ error: 'message' })
  const model = process.env.OPENROUTER_MODEL ?? 'meta-llama/llama-3.3-70b-instruct'
  const p = draftPrompt(message, prior)
  const t0 = Date.now()
  try {
    const r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json', 'x-title': 'CAESURA' },
      body: JSON.stringify({ model, max_tokens: 40, temperature: 0.3, messages: [{ role: 'system', content: p.system }, { role: 'user', content: p.user }] }),
      signal: AbortSignal.timeout(2200),
    })
    if (!r.ok) return res.status(200).json({ text: null, reason: `upstream-${r.status}`, model })
    const j = (await r.json()) as { choices?: { message?: { content?: string } }[]; usage?: { cost?: number } }
    const f = filterDraft(j.choices?.[0]?.message?.content)
    await kv.incr('stat:drafts')
    return res.status(200).json(f.ok ? { text: f.text, model, ms: Date.now() - t0, cost: j.usage?.cost ?? null } : { text: null, reason: `filtered-${f.reason}`, model, ms: Date.now() - t0 })
  } catch (e) {
    return res.status(200).json({ text: null, reason: e instanceof Error ? e.name : 'error', model })
  }
}
