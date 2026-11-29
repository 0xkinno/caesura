import { WIN_MS, initialState, step, control, type EngineEvent, type EngineState, type Role, type Win, type EngineConfig } from '../src'

export const VOICED_DB = -28
export const SILENT_DB = -62
export const VOICED_ZCR = 0.12

export interface Spec {
  start: number
  end: number
  role: Role
  dir?: number | null
}

/** Windows for [0, totalMs): voiced inside any spec, silent elsewhere. */
export function synth(totalMs: number, specs: Spec[], opts: { stripRoles?: boolean; floorJitter?: boolean } = {}): Win[] {
  const out: Win[] = []
  for (let t = 0; t + WIN_MS <= totalMs; t += WIN_MS) {
    const sp = specs.find((s) => t >= s.start && t < s.end)
    out.push({
      tMs: t,
      rmsDb: sp ? VOICED_DB : SILENT_DB,
      zcr: sp ? VOICED_ZCR : 0.01,
      role: sp && !opts.stripRoles ? sp.role : 'unknown',
      direction: sp?.dir ?? null,
    })
  }
  return out
}

export function drive(
  wins: Win[],
  cfg: Partial<EngineConfig> = {},
  waiting = 1,
  hook?: (e: EngineEvent, s: EngineState) => void,
): { state: EngineState; events: EngineEvent[] } {
  let st = initialState(cfg)
  st = control(st, { type: 'waiting', n: waiting }, 0).state
  const events: EngineEvent[] = []
  for (const w of wins) {
    const r = step(st, w)
    st = r.state
    for (const e of r.events) {
      events.push(e)
      hook?.(e, st)
    }
  }
  return { state: st, events }
}

/** A short two-voice exchange: other, self, other, self. Starts after 1 s of room tone. */
export function exchange(): Spec[] {
  return [
    { start: 1000, end: 3200, role: 'other' },
    { start: 3500, end: 5200, role: 'self' },
    { start: 5500, end: 8000, role: 'other' },
    { start: 8300, end: 9400, role: 'self' },
  ]
}
