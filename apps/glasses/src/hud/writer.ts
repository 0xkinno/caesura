import type { GlassesBridge } from '../bridge/types'

export interface WriteStat {
  id: number
  ms: number
}

/**
 * One writer owns every bridge write. Screens ask for content; the writer diffs, queues and sends one at a time,
 * never faster than the measured link allows. The host and BLE link carry roughly 4 to 9 updates per second.
 * `front` writes jump the queue: the collapse path must hide a card in one write, not after three others.
 */
export class PacedWriter {
  private last = new Map<number, string>()
  private queue = new Map<number, string>()
  private names = new Map<number, string>()
  private busy = false
  private scheduled = false
  private failedOnce = new Set<string>()
  private lastEnd = 0
  readonly stats: WriteStat[] = []
  private idle: (() => void)[] = []

  constructor(
    private readonly bridge: Pick<GlassesBridge, 'setText'>,
    private readonly opts: { minGapMs?: number; now?: () => number; sleep?: (ms: number) => Promise<void> } = {},
  ) {}

  register(id: number, name: string, initial = '') {
    this.names.set(id, name)
    this.last.set(id, initial)
  }

  private now() { return this.opts.now ? this.opts.now() : performance.now() }
  private sleep(ms: number) { return this.opts.sleep ? this.opts.sleep(ms) : new Promise<void>((r) => setTimeout(r, ms)) }
  private get gap() { return this.opts.minGapMs ?? 120 }

  /** Normal write: coalesces with any queued write for the same container. */
  set(id: number, content: string) {
    if (this.last.get(id) === content && !this.queue.has(id)) return
    if (this.last.get(id) === content && this.queue.has(id)) { this.queue.delete(id); return }
    this.queue.delete(id)
    this.queue.set(id, content)
    this.schedule()
  }

  /** Jump the queue. Used to hide a card the instant speech resumes. */
  front(id: number, content: string) {
    if (this.last.get(id) === content && !this.queue.has(id)) return
    const rest = new Map(this.queue)
    rest.delete(id)
    this.queue = new Map([[id, content], ...rest])
    this.schedule()
  }

  /** Start on the next microtask so writes made in the same tick coalesce, without adding any real delay. */
  private schedule() {
    if (this.scheduled) return
    this.scheduled = true
    queueMicrotask(() => {
      this.scheduled = false
      void this.pump()
    })
  }

  private async pump() {
    if (this.busy) return
    this.busy = true
    try {
      while (this.queue.size) {
        const first = this.queue.entries().next().value as [number, string]
        const [id, content] = first
        this.queue.delete(id)
        if (this.last.get(id) === content) continue
        const wait = this.gap - (this.now() - this.lastEnd)
        // the first write after a quiet spell goes out at once: that is what makes a collapse fast
        if (wait > 0 && this.stats.length > 0) await this.sleep(wait)
        const t0 = this.now()
        let ok = false
        try { ok = await this.bridge.setText(id, this.names.get(id) ?? String(id), content) } catch { ok = false }
        const t1 = this.now()
        this.lastEnd = t1
        this.stats.push({ id, ms: t1 - t0 })
        if (this.stats.length > 200) this.stats.shift()
        const key = `${id}|${content}`
        if (ok) {
          this.last.set(id, content)
          this.failedOnce.delete(key)
        } else if (!this.failedOnce.has(key)) {
          // one retry later; a second failure waits for the next change instead of spinning
          this.failedOnce.add(key)
          if (!this.queue.has(id)) this.queue.set(id, content)
          await this.sleep(this.gap * 4)
        }
      }
    } finally {
      this.busy = false
      const waiters = this.idle.splice(0)
      for (const w of waiters) w()
    }
  }

  /** Resolves when nothing is queued or in flight. */
  drained(): Promise<void> {
    if (!this.busy && !this.queue.size) return Promise.resolve()
    return new Promise((r) => this.idle.push(r))
  }

  /** Forget what was last written, e.g. after a page rebuild. */
  reset(contents: Record<number, string> = {}) {
    this.last = new Map(Object.entries(contents).map(([k, v]) => [Number(k), v]))
    this.queue.clear()
  }
}
