export interface DraftResult { text: string | null; ms: number; model?: string; reason?: string }
export interface SttResult { text: string; ms: number }
export interface CalendarResult { active: boolean; endsAt: number | null; title?: string }
export interface Snapshot {
  held: number
  needYou: number
  items: { name: string; preview: string; waitingMin: number }[]
  at: number
}

export interface Api {
  draft(a: { message: string; prior: string[] }): Promise<DraftResult>
  stt(a: { pcm: Int16Array }): Promise<SttResult>
  calendar(url: string): Promise<CalendarResult>
  snapshot(a: { binding: string; snap: Snapshot; previews: boolean }): Promise<void>
  count(counter: string): void
}

const TIMEOUT_MS = 6000

async function post<T>(base: string, path: string, body: unknown, init: { raw?: boolean; ms?: number } = {}): Promise<T> {
  const ctl = new AbortController()
  const to = setTimeout(() => ctl.abort(), init.ms ?? TIMEOUT_MS)
  try {
    const r = await fetch(`${base}${path}`, {
      method: 'POST', signal: ctl.signal,
      headers: init.raw ? { 'content-type': 'application/octet-stream' } : { 'content-type': 'application/json' },
      body: init.raw ? (body as BodyInit) : JSON.stringify(body),
    })
    if (!r.ok) throw new Error(`${path} ${r.status}`)
    return (await r.json()) as T
  } finally {
    clearTimeout(to)
  }
}

/** Talks to the Vercel functions. Keys never leave the server; this only sends what a card or a held reply needs. */
export class HttpApi implements Api {
  constructor(private readonly base: string) {}
  async draft(a: { message: string; prior: string[] }): Promise<DraftResult> {
    const t0 = performance.now()
    try {
      const r = await post<{ text: string | null; model?: string; reason?: string }>(this.base, '/api/draft', { message: a.message.slice(0, 600), prior: a.prior.slice(-3).map((p) => p.slice(0, 300)) }, { ms: 2500 })
      return { text: r.text, ms: performance.now() - t0, ...(r.model ? { model: r.model } : {}), ...(r.reason ? { reason: r.reason } : {}) }
    } catch (e) {
      return { text: null, ms: performance.now() - t0, reason: e instanceof Error ? e.message : 'error' }
    }
  }
  async stt(a: { pcm: Int16Array }): Promise<SttResult> {
    const t0 = performance.now()
    const buf = a.pcm.buffer.slice(a.pcm.byteOffset, a.pcm.byteOffset + a.pcm.byteLength)
    const r = await post<{ text: string }>(this.base, '/api/stt', buf, { raw: true, ms: 12_000 })
    return { text: r.text, ms: performance.now() - t0 }
  }
  async calendar(url: string): Promise<CalendarResult> {
    return post<CalendarResult>(this.base, '/api/calendar', { url })
  }
  async snapshot(a: { binding: string; snap: Snapshot; previews: boolean }): Promise<void> {
    await post(this.base, '/api/widget', { binding: a.binding, snap: a.previews ? a.snap : { ...a.snap, items: a.snap.items.map((i) => ({ ...i, preview: '' })) } }).catch(() => undefined)
  }
  count(counter: string): void {
    void post(this.base, '/api/stats', { counter }).catch(() => undefined)
  }
}

/** For tests and the offline desk. Deterministic. */
export class FakeApi implements Api {
  drafts: { message: string; prior: string[] }[] = []
  counters: string[] = []
  draftText: ((m: string) => string | null) | null = (m) => (/gate/i.test(m) ? 'Send it to gate 2' : null)
  sttText = 'On my way'
  calendarResult: CalendarResult = { active: false, endsAt: null }
  snapshots: Snapshot[] = []
  delayMs = 0
  async draft(a: { message: string; prior: string[] }): Promise<DraftResult> {
    this.drafts.push(a)
    if (this.delayMs) await new Promise((r) => setTimeout(r, this.delayMs))
    return { text: this.draftText ? this.draftText(a.message) : null, ms: 5, model: 'fake' }
  }
  async stt(): Promise<SttResult> { return { text: this.sttText, ms: 5 } }
  async calendar(): Promise<CalendarResult> { return this.calendarResult }
  async snapshot(a: { snap: Snapshot }): Promise<void> { this.snapshots.push(a.snap) }
  count(c: string): void { this.counters.push(c) }
}
