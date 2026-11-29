import { bindingKey, clientIp, getKv, header, preflight, rateLimit, type Req, type Res } from './_lib/http.js'

export const config = { runtime: 'nodejs' }
const TTL = 24 * 3600

interface Snap { held: number; needYou: number; items: { name: string; preview: string; waitingMin: number }[]; at: number }

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}.` : s).replace(/[\u2013\u2014]/g, '-')

/** Display strings only: the App renders what it gets. Card shows counts and two names, Expanded up to five lines. */
export function widgetPayload(s: Snap | null) {
  if (!s) return { count: '// nothing waiting', names: '', l1: '', l2: '', l3: '', l4: '', l5: '' }
  const items = s.items.slice(0, 5)
  const line = (i?: Snap['items'][number]) => (i ? clip(i.preview ? `${i.name}: ${i.preview}` : `${i.name}, ${i.waitingMin} min`, 40) : '')
  return {
    count: clip(`// ${s.held} unanswered`, 28),
    names: clip(items.slice(0, 2).map((i) => i.name).join(', '), 28),
    l1: line(items[0]), l2: line(items[1]), l3: line(items[2]), l4: line(items[3]), l5: line(items[4]),
  }
}

/**
 * GET: the Widget data request. It carries a binding code, and with notify declared the App also sends the glasses
 * serial, which is how a later notification poll finds the right queue.
 * POST: the plugin's privacy-minimal snapshot on exit (counts, names, 40 character previews only if the wearer allowed it).
 */
export default async function handler(req: Req, res: Res) {
  if (preflight(req, res)) return
  res.setHeader('Cache-Control', 'no-store')
  const kv = getKv()
  if (!(await rateLimit(kv, `widget:${clientIp(req)}`, 120, 60))) return res.status(429).json({ error: 'rate-limited' })
  if (req.method === 'POST') {
    const b = (req.body ?? {}) as { binding?: string; snap?: Snap }
    if (!b.binding || b.binding.length < 6 || !b.snap || !Array.isArray(b.snap.items)) return res.status(400).json({ error: 'binding and snap required' })
    const snap: Snap = { held: Math.max(0, Math.floor(Number(b.snap.held) || 0)), needYou: Math.max(0, Math.floor(Number(b.snap.needYou) || 0)), at: Date.now(),
      items: b.snap.items.slice(0, 5).map((i) => ({ name: String(i.name ?? '').slice(0, 40), preview: String(i.preview ?? '').slice(0, 40), waitingMin: Math.max(0, Math.floor(Number(i.waitingMin) || 0)) })) }
    await kv.set(`snap:${bindingKey(b.binding)}`, JSON.stringify(snap), TTL)
    return res.status(200).json({ ok: true })
  }
  const q = req.query ?? {}
  const binding = String(Array.isArray(q.binding) ? q.binding[0] : q.binding ?? '')
  const sn = header(req, 'x-evenhub-device-sn')
  if (!binding) return res.status(200).json(widgetPayload(null))
  const key = bindingKey(binding)
  if (sn) await kv.set(`sn:${sn}`, key, TTL * 30)
  const raw = await kv.get(`snap:${key}`)
  return res.status(200).json(widgetPayload(raw ? (JSON.parse(raw) as Snap) : null))
}
