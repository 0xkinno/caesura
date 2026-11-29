import { getKv, header, preflight, type Req, type Res } from './_lib/http.js'

export const config = { runtime: 'nodejs' }
const NONE = { notification: { available: false } }
const AFTER_MIN = 30

/**
 * The official notify contract. The App POSTs { receivedIds } with X-EvenHub-Device-SN. We drop acknowledged ids
 * (idempotent, unknown ids are harmless), lazily queue "Still unanswered after 30 min: <name>" once per item, and
 * return the queue head WITHOUT removing it. No redirects, no-store.
 */
export default async function handler(req: Req, res: Res) {
  if (preflight(req, res)) return
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'POST') return res.status(405).json(NONE)
  const sn = header(req, 'x-evenhub-device-sn')
  if (!sn || sn.length > 64) return res.status(200).json(NONE)
  const b = req.body as { receivedIds?: unknown } | undefined
  const ids = Array.isArray(b?.receivedIds) ? b!.receivedIds.filter((x): x is string => typeof x === 'string').slice(0, 64) : []
  const kv = getKv()
  const qk = `queue:${sn}`
  for (const id of ids) await kv.srem(qk, id)
  // lazily enqueue from the snapshot of the bound plugin
  const key = await kv.get(`sn:${sn}`)
  const raw = key ? await kv.get(`snap:${key}`) : null
  if (raw) {
    const snap = JSON.parse(raw) as { at: number; items: { name: string; waitingMin: number }[] }
    for (const it of snap.items) {
      if (it.waitingMin < AFTER_MIN) continue
      const id = `unans-${snap.at}-${it.name}`.slice(0, 200)
      if (ids.includes(id) || (await kv.get(`done:${sn}:${id}`))) continue
      await kv.sadd(qk, id, 7 * 24 * 3600)
      await kv.set(`msg:${id}`, it.name, 7 * 24 * 3600)
    }
  }
  const queued = (await kv.smembers(qk)).sort()
  for (const id of ids) await kv.set(`done:${sn}:${id}`, '1', 7 * 24 * 3600)
  const head = queued.find(Boolean)
  if (!head) return res.status(200).json(NONE)
  const name = (await kv.get(`msg:${head}`)) ?? 'someone'
  return res.status(200).json({ notification: { available: true, id: head, title: 'CAESURA', description: `Still unanswered after ${AFTER_MIN} min: ${name}`.slice(0, 1000) } })
}
