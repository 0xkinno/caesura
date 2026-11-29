import { describe, it, expect } from 'vitest'
import fc from 'fast-check'
import * as K from '../src/lull/constants'
import { type EngineEvent, type Role } from '../src'
import { drive, synth, type Spec } from './helpers'

const RUNS = Number(process.env.PROP_RUNS ?? 1000)
const role = fc.constantFrom<Role>('self', 'other', 'unknown')

/** A timeline of voiced segments separated by silences. Gaps are at least one hangover + one window apart. */
const timeline = (maxItems: number, maxGap = 6000, maxDur = 4000) =>
  fc
    .array(fc.record({ gap: fc.integer({ min: 300, max: maxGap }), dur: fc.integer({ min: 150, max: maxDur }), role }), { minLength: 1, maxLength: maxItems })
    .map((items) => {
      const specs: Spec[] = []
      let t = 1000
      for (const it of items) {
        t += it.gap
        specs.push({ start: t, end: t + it.dur, role: it.role })
        t += it.dur
      }
      return { specs, total: t + 12_000 }
    })

const relAll = (events: EngineEvent[]) => events.filter((e): e is Extract<EngineEvent, { kind: 'release' }> => e.kind === 'release')
/** Conversation releases only: inbox-mode (IDLE) cards are not part of the interruption budget. */
const relOf = (events: EngineEvent[]) => relAll(events).filter((e) => e.origin === 'TALKING')

describe('engine properties (fast-check)', () => {
  it('1. no release during speech', () => {
    fc.assert(
      fc.property(timeline(30), ({ specs, total }) => {
        const bad: string[] = []
        const r = drive(synth(total, specs), {}, 1, (e, st) => {
          if (e.kind === 'release' && (st.inSpeech || st.openCount > 0)) bad.push(`state ${e.atMs}`)
        })
        for (const e of relAll(r.events)) {
          for (const s of specs) // a release is decided at a window boundary, so speech that starts inside the last silent window is invisible to it
          if (e.atMs > s.start + K.WIN_MS && e.atMs <= s.end + K.WIN_MS) bad.push(`inside ${s.start}-${s.end} at ${e.atMs}`)
        }
        expect(bad).toEqual([])
      }),
      { numRuns: RUNS },
    )
  })

  it('2. collapse is prompt: within OPEN_WINDOWS x WIN_MS of the next voiced sound', () => {
    fc.assert(
      fc.property(timeline(30), ({ specs, total }) => {
        const r = drive(synth(total, specs), {}, 1)
        for (const rel of relAll(r.events)) {
          const next = specs.find((s) => s.start + K.WIN_MS >= rel.atMs)
          if (!next) continue
          const col = r.events.find((e) => e.kind === 'collapse' && e.atMs >= rel.atMs - K.WIN_MS)
          expect(col).toBeTruthy()
          if (col && col.kind === 'collapse') expect(col.atMs).toBeLessThanOrEqual(next.start + K.OPEN_WINDOWS * K.WIN_MS)
        }
      }),
      { numRuns: RUNS },
    )
  })

  it('3. budget holds: never more than 3 releases in any 10 minutes', () => {
    const long = fc
      .array(fc.record({ gap: fc.integer({ min: 1500, max: 3500 }), dur: fc.integer({ min: 800, max: 2500 }), self: fc.boolean() }), { minLength: 150, maxLength: 260 })
      .map((items) => {
        const specs: Spec[] = []
        let t = 1000
        items.forEach((it, i) => {
          t += it.gap
          specs.push({ start: t, end: t + it.dur, role: i % 2 === 0 ? 'other' : it.self ? 'self' : 'other' })
          t += it.dur
        })
        return { specs, total: t + 2000 }
      })
    fc.assert(
      fc.property(long, ({ specs, total }) => {
        const times = relOf(drive(synth(total, specs), {}, 1).events).map((e) => e.atMs)
        for (const t0 of times) {
          expect(times.filter((t) => t >= t0 && t < t0 + K.BUDGET_WINDOW_MS).length).toBeLessThanOrEqual(K.CARDS_PER_10_MIN)
        }
      }),
      { numRuns: Math.min(RUNS, 1000) },
    )
  })

  it('4. determinism: the same windows give identical events and state', () => {
    fc.assert(
      fc.property(timeline(25), ({ specs, total }) => {
        const wins = synth(total, specs)
        const a = drive(wins, {}, 1)
        const b = drive(wins, {}, 1)
        expect(JSON.stringify(a.events)).toBe(JSON.stringify(b.events))
        expect(JSON.stringify(a.state)).toBe(JSON.stringify(b.state))
      }),
      { numRuns: RUNS },
    )
  })

  it('5. role honesty: unknown windows never produce a known role, known windows produce theirs', () => {
    fc.assert(
      fc.property(timeline(25), ({ specs, total }) => {
        const r = drive(synth(total, specs), {}, 0)
        for (const e of r.events) {
          if (e.kind !== 'segment') continue
          const overlap = specs.filter((s) => s.start < e.seg.endMs && s.end > e.seg.startMs)
          if (!overlap.length) continue
          const known = new Set(overlap.map((s) => s.role).filter((x) => x !== 'unknown'))
          if (known.size === 0) expect(e.seg.role).toBe('unknown')
          if (known.size === 1 && overlap.every((s) => s.role === [...known][0])) expect(e.seg.role).toBe([...known][0])
        }
      }),
      { numRuns: RUNS },
    )
  })

  it('6a. unknown path never releases with less silence than the known path would need, plus 300 ms', () => {
    fc.assert(
      fc.property(timeline(30), ({ specs, total }) => {
        const r = drive(synth(total, specs, { stripRoles: true }), {}, 1)
        for (const e of relOf(r.events)) {
          expect(e.rolesKnown).toBe(false)
          expect(e.thresholdMs).toBeGreaterThanOrEqual(K.LULL_MIN_MS + K.UNKNOWN_ROLE_PENALTY_MS)
          expect(e.silenceMs).toBeGreaterThanOrEqual(e.thresholdMs)
        }
      }),
      { numRuns: RUNS },
    )
  })

  it('6b. with a frozen threshold, every lull released without roles is also released with roles and a threshold 300 ms lower', () => {
    const big = { cardsPer10Min: 1_000_000, cardsPerLull: 1 }
    fc.assert(
      fc.property(timeline(30), ({ specs, total }) => {
        const strip = relOf(drive(synth(total, specs, { stripRoles: true }), { ...big, fixedLullMs: 1600 }, 1).events)
        const lowerKnown = relOf(
          drive(synth(total, specs.map((s) => ({ ...s, role: 'self' as const }))), { ...big, fixedLullMs: 1300 }, 1).events,
        )
        const lullsKnown = new Set(lowerKnown.map((e) => e.atMs - e.silenceMs))
        for (const e of strip) expect(lullsKnown.has(e.atMs - e.silenceMs)).toBe(true)
      }),
      { numRuns: RUNS },
    )
  })

  it('7. silence alone never creates a segment, phase change or release', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1000, max: 120_000 }), fc.integer({ min: -70, max: -45 }), (total, db) => {
        const wins = synth(total, []).map((w) => ({ ...w, rmsDb: db }))
        expect(drive(wins, {}, 0).events).toEqual([])
        // with items waiting, quiet may only ever produce inbox cards, never a conversation or a segment
        const w3 = drive(wins, {}, 3).events
        expect(w3.every((e) => e.kind === 'release' || e.kind === 'phase')).toBe(true)
        expect(w3.filter((e) => e.kind === 'release' && e.origin !== 'IDLE')).toEqual([])
      }),
      { numRuns: RUNS },
    )
  })
})
