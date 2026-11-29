import { clientIp, getKv, preflight, rateLimit, type Req, type Res } from './_lib/http.js'

export const config = { runtime: 'nodejs' }

/** Minimal ICS reader: VEVENT start, end, summary. All day events are ignored. Nothing is stored. */
export function parseIcs(text: string, now = Date.now()): { active: boolean; endsAt: number | null; title?: string } {
  const unfolded = text.replace(/\r?\n[ \t]/g, '')
  const events = unfolded.split('BEGIN:VEVENT').slice(1)
  const parse = (v: string): number | null => {
    const m = v.match(/(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)/)
    if (!m) return null
    const [, y, mo, d, h, mi, s, z] = m
    return z ? Date.UTC(+y!, +mo! - 1, +d!, +h!, +mi!, +s!) : new Date(+y!, +mo! - 1, +d!, +h!, +mi!, +s!).getTime()
  }
  let best: { endsAt: number; title?: string } | null = null
  for (const ev of events) {
    const block = ev.split('END:VEVENT')[0] ?? ''
    const line = (k: string) => block.split(/\r?\n/).find((l) => l.startsWith(k))
    const ds = line('DTSTART'), de = line('DTEND')
    if (!ds || !de || /VALUE=DATE(?!-)/.test(ds)) continue
    const s = parse(ds.split(':').slice(1).join(':')), e = parse(de.split(':').slice(1).join(':'))
    if (s === null || e === null || e <= s) continue
    if (s <= now && now < e && (!best || e < best.endsAt)) best = { endsAt: e, title: line('SUMMARY')?.split(':').slice(1).join(':').trim() }
  }
  return best ? { active: true, endsAt: best.endsAt, ...(best.title ? { title: best.title } : {}) } : { active: false, endsAt: null }
}

export function safeUrl(u: string): URL | null {
  try {
    const url = new URL(u)
    if (url.protocol !== 'https:') return null
    const h = url.hostname
    if (h === 'localhost' || /^\d+\.\d+\.\d+\.\d+$/.test(h) || h.includes(':') || h.endsWith('.local') || h.endsWith('.internal')) return null
    return url
  } catch { return null }
}

export default async function handler(req: Req, res: Res) {
  if (preflight(req, res)) return
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' })
  if (!(await rateLimit(getKv(), `cal:${clientIp(req)}`, 20, 60))) return res.status(429).json({ error: 'rate-limited' })
  const url = safeUrl(String((req.body as { url?: string } | undefined)?.url ?? ''))
  if (!url) return res.status(400).json({ error: 'a public https calendar address is required' })
  try {
    const r = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(6000) })
    if (!r.ok) return res.status(502).json({ error: `calendar ${r.status}` })
    const text = (await r.text()).slice(0, 2_000_000)
    return res.status(200).json(parseIcs(text))
  } catch { return res.status(502).json({ error: 'calendar unreachable' }) }
}
