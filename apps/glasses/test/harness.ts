import { type Clock, WIN_MS } from '@caesura/core'
import { TestBridge } from '../src/bridge/test-bridge'
import { Controller, type Faults } from '../src/controller'
import { FakeApi } from '../src/api'
import { FakeTelegram } from '../src/telegram/fake'
import type { Role } from '@caesura/core'
import type { Settings } from '../src/settings'

/** A synchronous fake clock: timers run in order as time advances. */
export class FakeClock implements Clock {
  t = 1_700_000_000_000
  private q: { at: number; fn: () => void; id: number }[] = []
  private n = 0
  now() { return this.t }
  setTimeout(fn: () => void, ms: number) { const id = ++this.n; this.q.push({ at: this.t + ms, fn, id }); return id }
  clearTimeout(h: unknown) { this.q = this.q.filter((x) => x.id !== h) }
  advance(ms: number) {
    const end = this.t + ms
    for (;;) {
      const next = this.q.filter((x) => x.at <= end).sort((a, b) => a.at - b.at || a.id - b.id)[0]
      if (!next) break
      this.q = this.q.filter((x) => x !== next)
      this.t = next.at
      next.fn()
    }
    this.t = end
  }
}

export const settle = async () => { for (let i = 0; i < 3; i++) await new Promise((r) => setTimeout(r, 6)) }

export function tonePcm(ms: number, phase0 = 0): Uint8Array {
  const n = Math.round((16_000 * ms) / 1000)
  const out = new Uint8Array(n * 2)
  const dv = new DataView(out.buffer)
  for (let i = 0; i < n; i++) {
    // a voiced-like buzz: fundamental plus two harmonics, with slow level movement
    const t = (i + phase0) / 16_000
    const env = 0.7 + 0.3 * Math.sin(2 * Math.PI * 4 * t)
    const v = env * (0.5 * Math.sin(2 * Math.PI * 180 * t) + 0.3 * Math.sin(2 * Math.PI * 360 * t) + 0.2 * Math.sin(2 * Math.PI * 540 * t))
    dv.setInt16(i * 2, Math.round(v * 9000), true)
  }
  return out
}
export function quietPcm(ms: number): Uint8Array {
  const n = Math.round((16_000 * ms) / 1000)
  const out = new Uint8Array(n * 2)
  const dv = new DataView(out.buffer)
  let seed = 7
  for (let i = 0; i < n; i++) { seed = (seed * 1103515245 + 12345) & 0x7fffffff; dv.setInt16(i * 2, ((seed % 21) - 10), true) }
  return out
}

export interface Rig {
  clock: FakeClock
  bridge: TestBridge
  tg: FakeTelegram
  api: FakeApi
  ctrl: Controller
  /** feed audio and advance the clock in 100 ms host frames */
  speak(ms: number, role?: Role): Promise<void>
  silence(ms: number): Promise<void>
  contents(): { pip: string; card: string; status: string }
}

export async function makeRig(opts: { settings?: Partial<Settings>; faults?: Partial<Faults>; micDenied?: boolean; chats?: { id: string; title: string; isDirect?: boolean }[] } = {}): Promise<Rig> {
  const clock = new FakeClock()
  const bridge = new TestBridge()
  bridge.now = () => clock.now()
  bridge.audioDenied = !!opts.micDenied
  const tg = new FakeTelegram(opts.chats ?? [{ id: 'dispatch', title: 'Dispatch' }])
  tg.now = () => clock.now()
  const api = new FakeApi()
  let rid = 0
  const ctrl = new Controller({ bridge, tg, api, clock, ...(opts.faults ? { faults: opts.faults } : {}), random: () => `rid-${++rid}`, hud: { minGapMs: 0, now: () => clock.now(), sleep: async () => undefined } })
  if (opts.settings) {
    // settings are loaded from storage on start: seed them there
    const base = { chats: [{ id: 'dispatch', title: 'Dispatch', selected: true, isDirect: false, live: false, awayAllowed: false, alwaysThrough: false }], ...opts.settings }
    await bridge.setStorage('caesura.settings.v1_0', JSON.stringify(base))
    await bridge.setStorage('caesura.settings.v1_n', '1')
  }
  await ctrl.start()
  await settle()
  const frame = async (pcm: Uint8Array, role: Role) => {
    bridge.emit({ kind: 'audio', pcm, role, direction: null, source: 'glasses' })
    clock.advance(100)
  }
  const rig: Rig = {
    clock, bridge, tg, api, ctrl,
    async speak(ms, role = 'other') { for (let t = 0; t < ms; t += 100) await frame(tonePcm(100, Math.round((clock.t % 100000) * 16)), role) },
    async silence(ms) { for (let t = 0; t < ms; t += 100) await frame(quietPcm(100), 'unknown') },
    contents: () => bridge.contents(),
  }
  return rig
}
export { WIN_MS }
