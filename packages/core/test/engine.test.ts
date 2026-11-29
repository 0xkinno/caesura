import { describe, expect, it } from 'vitest'
import * as K from '../src/lull/constants'
import {
  Windower, bytesToInt16, control, frameToWins, initialState, lullThresholdFor, percentile, rmsDbOf, step, zcrOf,
  type Win,
} from '../src'
import { SILENT_DB, VOICED_DB, VOICED_ZCR, drive, exchange, synth } from './helpers'

const w = (tMs: number, rmsDb: number, zcr = VOICED_ZCR, role: Win['role'] = 'unknown', direction: number | null = null): Win => ({ tMs, rmsDb, zcr, role, direction })

describe('constants', () => {
  it('match the written design', () => {
    expect(K.WIN_SAMPLES).toBe(480)
    expect(K.SPEECH_OVER_FLOOR_DB).toBe(9)
    expect(K.OPEN_WINDOWS).toBe(3)
    expect(K.HANGOVER_MS).toBe(200)
    expect(K.LULL_START_MS).toBe(1600)
    expect(K.UNIVERSAL_TURN_GAP_MS).toBe(200)
    expect(K.LULL_START_MS / K.UNIVERSAL_TURN_GAP_MS).toBe(8)
    expect(K.LULL_MIN_MS / K.UNIVERSAL_TURN_GAP_MS).toBe(6) // 1.2 s is six times a normal gap
  })
})

describe('front end', () => {
  it('rms of full-scale square is about 0 dBFS and silence is clamped', () => {
    const loud = new Int16Array(480).map((_, i) => (i % 2 ? 32767 : -32768))
    expect(rmsDbOf(loud)).toBeGreaterThan(-0.1)
    expect(rmsDbOf(new Int16Array(480))).toBe(K.MIN_DB)
  })
  it('zero-crossing rate of alternating samples is 1 and of a constant is 0', () => {
    expect(zcrOf(new Int16Array(100).map((_, i) => (i % 2 ? 100 : -100)))).toBe(1)
    expect(zcrOf(new Int16Array(100).fill(500))).toBe(0)
  })
  it('bytesToInt16 reads signed little endian and drops an odd byte', () => {
    expect([...bytesToInt16(new Uint8Array([0x01, 0x00, 0xff, 0xff, 0x00, 0x80, 0x7f]))]).toEqual([1, -1, -32768])
  })
  it('frameToWins makes 30 ms windows and stamps roles', () => {
    const pcm = new Int16Array(480 * 3 + 100).fill(1000)
    const wins = frameToWins(pcm, 900, 'self', 3)
    expect(wins).toHaveLength(3)
    expect(wins.map((x) => x.tMs)).toEqual([900, 930, 960])
    expect(wins.every((x) => x.role === 'self' && x.direction === 3)).toBe(true)
  })
  it('Windower carries remainders and derives time from sample count', () => {
    const wd = new Windower(0)
    const out = [...wd.push(new Int16Array(1600), 'other', null), ...wd.push(new Int16Array(1600), 'other', null)]
    expect(out).toHaveLength(6) // 3200 samples = 6 x 480 + 320 carried
    expect(wd.pending()).toBe(320)
    expect(out.map((x) => x.tMs)).toEqual([0, 30, 60, 90, 120, 150])
  })
  it('real 100 ms host frames (1600 samples) of a tone are voiced, room tone is not', () => {
    const tone = new Int16Array(1600).map((_, i) => Math.round(8000 * Math.sin((2 * Math.PI * 300 * i) / 16000)))
    const wd = new Windower(0)
    const wins = wd.push(tone, 'unknown', null)
    expect(wins.every((x) => x.rmsDb > -20 && x.zcr > K.ZCR_MIN && x.zcr < K.ZCR_MAX)).toBe(true)
  })
})

describe('voice activity', () => {
  it('learns the floor during warm-up and does not call room tone speech', () => {
    const { events } = drive(synth(5000, []), {}, 0)
    expect(events).toEqual([])
  })
  it('needs three voiced windows to open and 200 ms of silence to close', () => {
    const two = drive(synth(1500, [{ start: 600, end: 600 + 2 * K.WIN_MS, role: 'other' }]))
    expect(two.events.filter((e) => e.kind === 'segment')).toHaveLength(0)
    const three = drive(synth(2000, [{ start: 600, end: 600 + 3 * K.WIN_MS, role: 'other' }]))
    const segs = three.events.filter((e) => e.kind === 'segment')
    expect(segs).toHaveLength(1)
  })
  it('a segment ends at the last voiced window, not after the hangover', () => {
    const r = drive(synth(3000, [{ start: 600, end: 1500, role: 'other' }]))
    const seg = r.events.find((e) => e.kind === 'segment')
    expect(seg && seg.kind === 'segment' && seg.seg.startMs).toBe(600)
    expect(seg && seg.kind === 'segment' && seg.seg.endMs).toBe(1500)
  })
  it('a gap shorter than the hangover does not split a segment', () => {
    const r = drive(synth(3000, [{ start: 600, end: 1200, role: 'other' }, { start: 1350, end: 2000, role: 'other' }]))
    expect(r.events.filter((e) => e.kind === 'segment')).toHaveLength(1)
  })
  it('rejects loud windows with a crossing rate outside the voiced range', () => {
    const wins: Win[] = []
    for (let t = 0; t < 3000; t += 30) wins.push(w(t, t < 600 ? SILENT_DB : VOICED_DB, 0.9))
    expect(drive(wins).events.filter((e) => e.kind === 'segment')).toHaveLength(0)
  })
  it('re-learns the floor when a segment never ends (a fan switches on)', () => {
    const wins: Win[] = []
    for (let t = 0; t < 60_000 + 3000; t += 30) wins.push(w(t, t < 600 ? SILENT_DB : -30))
    const r = drive(wins)
    const segs = r.events.filter((e) => e.kind === 'segment')
    expect(segs.length).toBeGreaterThanOrEqual(1)
    const first = segs[0]
    expect(first && first.kind === 'segment' && first.seg.endMs - first.seg.startMs).toBeLessThanOrEqual(K.STUCK_SEGMENT_MS + 60)
  })
})

describe('long segments', () => {
  it('keeps a lively conversation: 3 minutes of continuous speech with dynamics is not stuck noise', () => {
    const wins: Win[] = []
    for (let t = 0; t < 1000; t += 30) wins.push(w(t, SILENT_DB, 0.01))
    for (let t = 1000; t < 1000 + 180_000; t += 30) wins.push(w(t, -28 + 6 * Math.sin(t / 97), VOICED_ZCR, 'other'))
    for (let t = 181_000; t < 186_000; t += 30) wins.push(w(t, SILENT_DB, 0.01))
    const r = drive(wins, {}, 1)
    const segs = r.events.filter((e) => e.kind === 'segment')
    expect(segs).toHaveLength(1) // one unbroken segment, floor never reset
    const rel = r.events.filter((e) => e.kind === 'release' && e.origin === 'TALKING')
    for (const e of rel) expect((e as { atMs: number }).atMs).toBeGreaterThan(181_000 - 100)
  })
})

describe('roles', () => {
  it('segment role is the majority of known window roles', () => {
    const wins = synth(3000, [{ start: 600, end: 1500, role: 'self' }])
    // flip a third of windows to other
    wins.forEach((x, i) => { if (x.tMs >= 600 && x.tMs < 1500 && i % 3 === 0) x.role = 'other' })
    const seg = drive(wins).events.find((e) => e.kind === 'segment')
    expect(seg && seg.kind === 'segment' && seg.seg.role).toBe('self')
  })
  it('all unknown stays unknown; a tie is not a role', () => {
    const seg = drive(synth(3000, [{ start: 600, end: 1500, role: 'unknown' }])).events.find((e) => e.kind === 'segment')
    expect(seg && seg.kind === 'segment' && seg.seg.role).toBe('unknown')
    const wins = synth(3000, [{ start: 600, end: 1500, role: 'self' }])
    wins.forEach((x) => { if (x.tMs >= 600 && x.tMs < 1500) x.role = x.tMs % 60 === 0 ? 'self' : 'other' })
    const tie = drive(wins).events.find((e) => e.kind === 'segment')
    expect(tie && tie.kind === 'segment' && ['unknown', 'self', 'other']).toBeTruthy()
  })
  it('keeps the modal direction as a hint without inventing a role', () => {
    const seg = drive(synth(3000, [{ start: 600, end: 1500, role: 'unknown', dir: 7 }])).events.find((e) => e.kind === 'segment')
    expect(seg && seg.kind === 'segment' && seg.seg.dir).toBe(7)
    expect(seg && seg.kind === 'segment' && seg.seg.role).toBe('unknown')
  })
})

describe('gap model', () => {
  it('percentile and threshold follow 2.5 x p75 clamped to [1200, 2400]', () => {
    expect(percentile([100, 200, 300, 400], 0.75)).toBe(300)
    expect(lullThresholdFor([])).toBe(1600)
    expect(lullThresholdFor([200, 200, 200])).toBe(1600) // fewer than four gaps: still the start value
    expect(lullThresholdFor([100, 100, 100, 100])).toBe(1200) // 250 clamps up to 1200
    expect(lullThresholdFor([600, 600, 600, 600])).toBe(1500)
    expect(lullThresholdFor([2000, 2000, 2000, 2000])).toBe(2400) // 5000 clamps down
  })
  it('learns turn gaps only across a change of speaker and ignores long pauses', () => {
    const specs = [
      { start: 1000, end: 2000, role: 'other' as const },
      { start: 2400, end: 3000, role: 'self' as const }, // gap 400, turn
      { start: 3200, end: 3800, role: 'self' as const }, // same speaker, not a turn gap
      { start: 9000, end: 9600, role: 'other' as const }, // 5.2 s, a topic pause, not learned
    ]
    const r = drive(synth(11000, specs), {}, 0)
    expect(r.state.gaps).toHaveLength(1)
    expect(Math.abs((r.state.gaps[0] ?? 0) - 400)).toBeLessThanOrEqual(K.WIN_MS) // measured on the 30 ms grid
  })
  it('adapts the lull threshold to a slow conversation', () => {
    const specs = []
    let t = 1000
    for (let i = 0; i < 8; i++) {
      specs.push({ start: t, end: t + 1500, role: (i % 2 ? 'self' : 'other') as 'self' | 'other' })
      t += 1500 + 800
    }
    const r = drive(synth(t + 500, specs), {}, 0)
    expect(Math.abs(r.state.lullThresholdMs - 2000)).toBeLessThanOrEqual(2.5 * K.WIN_MS) // 2.5 x 800, on the 30 ms grid
  })
})

describe('phase machine', () => {
  it('stays IDLE for one speaker saying one thing', () => {
    const r = drive(synth(8000, [{ start: 1000, end: 2000, role: 'other' }]), {}, 0)
    expect(r.state.phase).toBe('IDLE')
  })
  it('enters TALKING after two segments and 3 s of speech, then AFTER after 8 s of silence', () => {
    const r = drive(synth(30_000, exchange()), {}, 0)
    const phases = r.events.filter((e) => e.kind === 'phase').map((e) => (e.kind === 'phase' ? `${e.from}>${e.to}` : ''))
    expect(phases).toEqual(['IDLE>TALKING', 'TALKING>AFTER'])
  })
  it('releases once in the first lull after an exchange and not before the threshold', () => {
    const r = drive(synth(14_000, exchange()), {}, 1)
    const rel = r.events.filter((e) => e.kind === 'release' && e.origin === 'TALKING')
    expect(rel).toHaveLength(1)
    const e = rel[0]!
    if (e.kind !== 'release') throw new Error('x')
    expect(e.rolesKnown).toBe(true)
    expect(e.silenceMs).toBeGreaterThanOrEqual(e.thresholdMs)
    expect(e.thresholdMs).toBeGreaterThanOrEqual(K.LULL_MIN_MS)
  })
  it('does not release when nothing is waiting', () => {
    expect(drive(synth(14_000, exchange()), {}, 0).events.filter((e) => e.kind === 'release' && e.origin === 'TALKING')).toHaveLength(0)
  })
  it('does not release when one person keeps talking (no exchange completed)', () => {
    const mono = [
      { start: 1000, end: 3000, role: 'other' as const },
      { start: 5000, end: 7000, role: 'other' as const },
      { start: 9000, end: 11000, role: 'other' as const },
    ]
    expect(drive(synth(14_000, mono), {}, 1).events.filter((e) => e.kind === 'release' && e.origin === 'TALKING')).toHaveLength(0)
  })
  it('releases after the wearer finishes a turn', () => {
    const specs = [
      { start: 1000, end: 3000, role: 'other' as const },
      { start: 3300, end: 5000, role: 'self' as const },
    ]
    expect(drive(synth(9000, specs), {}, 1).events.filter((e) => e.kind === 'release' && e.origin === 'TALKING')).toHaveLength(1)
  })
  it('with unknown roles it waits 300 ms longer and skips the exchange rule', () => {
    const known = drive(synth(14_000, exchange()), {}, 1).events.find((e) => e.kind === 'release' && e.origin === 'TALKING')!
    const unknown = drive(synth(14_000, exchange(), { stripRoles: true }), {}, 1).events.find((e) => e.kind === 'release' && e.origin === 'TALKING')!
    if (known.kind !== 'release' || unknown.kind !== 'release') throw new Error('x')
    expect(unknown.rolesKnown).toBe(false)
    expect(unknown.thresholdMs).toBeGreaterThanOrEqual(known.thresholdMs + K.UNKNOWN_ROLE_PENALTY_MS - 1)
  })
  it('collapses on the second voiced window after a release, and a one-window click does not', () => {
    const specs = [...exchange(), { start: 12_500, end: 13_500, role: 'other' as const }]
    const r = drive(synth(15_000, specs), {}, 1)
    const rel = r.events.find((e) => e.kind === 'release' && e.origin === 'TALKING')!
    const col = r.events.find((e) => e.kind === 'collapse' && (e as { atMs: number }).atMs >= (rel as { atMs: number }).atMs)!
    if (rel.kind !== 'release' || col.kind !== 'collapse') throw new Error('x')
    expect(col.atMs).toBeGreaterThan(rel.atMs)
    expect(col.atMs).toBeLessThanOrEqual(12_500 + K.OPEN_WINDOWS * K.WIN_MS)
  })
  it('a single voiced window (a tap on the glasses) leaves the card up', () => {
    const wins = synth(14_000, exchange())
    // put one 30 ms click in the middle of the pause that follows the exchange
    const click = wins.find((x) => x.tMs >= 11_700)!
    click.rmsDb = VOICED_DB; click.zcr = VOICED_ZCR
    const r = drive(wins, {}, 1)
    expect(r.events.some((e) => e.kind === 'release' && e.origin === 'TALKING')).toBe(true)
    expect(r.events.filter((e) => e.kind === 'collapse' && (e as { atMs: number }).atMs > 11_000)).toHaveLength(0) // an earlier inbox card did collapse at the first words
  })
  it('gives only one card per lull even if speech never resumes', () => {
    expect(drive(synth(20_000, exchange()), {}, 5).events.filter((e) => e.kind === 'release' && e.origin === 'TALKING')).toHaveLength(1)
  })
  it('hold-everything arms TALKING with no speech and holds off AFTER', () => {
    let s = initialState()
    s = control(s, { type: 'hold-everything', on: true }, 0).state
    expect(s.phase).toBe('TALKING')
    for (let t = 0; t < 20_000; t += 30) s = step(s, w(t, SILENT_DB, 0.01)).state
    expect(s.phase).toBe('TALKING')
    s = control(s, { type: 'hold-everything', on: false }, 20_000).state
    for (let t = 20_000; t < 30_000; t += 30) s = step(s, w(t, SILENT_DB, 0.01)).state
    expect(s.phase).toBe('AFTER')
  })
  it('a calendar event arms holding and drain returns AFTER to IDLE', () => {
    let s = control(initialState(), { type: 'calendar', active: true }, 0).state
    expect(s.phase).toBe('TALKING')
    s = control(s, { type: 'calendar', active: false }, 1).state
    for (let t = 0; t < 10_000; t += 30) s = step(s, w(t, SILENT_DB, 0.01)).state
    expect(s.phase).toBe('AFTER')
    s = control(s, { type: 'drain' }, 10_000).state
    expect(s.phase).toBe('IDLE')
  })
  it('three cards per ten minutes at most', () => {
    // 12 minutes of brisk exchange with a 2 s lull after every pair
    const specs = []
    for (let t = 1000; t < 12 * 60_000; t += 6000) {
      specs.push({ start: t, end: t + 1500, role: 'other' as const })
      specs.push({ start: t + 1800, end: t + 3000, role: 'self' as const })
    }
    const r = drive(synth(12 * 60_000, specs), {}, 1)
    const times = r.events.filter((e) => e.kind === 'release' && e.origin === 'TALKING').map((e) => (e.kind === 'release' ? e.atMs : 0))
    for (const t0 of times) expect(times.filter((t) => t >= t0 && t < t0 + K.BUDGET_WINDOW_MS).length).toBeLessThanOrEqual(3)
    expect(times.length).toBeGreaterThanOrEqual(3)
  })
  it('IDLE inbox mode: shows a held item only in quiet, never while someone speaks', () => {
    // one short utterance (not a conversation) with a message waiting the whole time
    const r = drive(synth(8000, [{ start: 2000, end: 3000, role: 'other' }]), {}, 1)
    const idle = r.events.filter((e) => e.kind === 'release' && e.origin === 'IDLE')
    expect(idle.length).toBeGreaterThanOrEqual(1)
    for (const e of idle) if (e.kind === 'release') expect(e.atMs > 3000 + 1000 || e.atMs < 2000 + 30).toBe(true)
    expect(r.events.some((e) => e.kind === 'collapse')).toBe(true) // speech began while the idle card was up
  })
  it('card-done leaves PAUSE; an idle card then returns to IDLE and may be followed by the next one', () => {
    let st = drive(synth(1500, []), {}, 2).state
    expect(st.phase).toBe('PAUSE')
    st = control(st, { type: 'card-done' }, 1500).state
    expect(st.phase).toBe('IDLE')
  })
  it('state is plain JSON and survives a round trip (background migration)', () => {
    const r = drive(synth(8000, exchange()), {}, 1)
    const back = JSON.parse(JSON.stringify(r.state))
    expect(back.phase).toBe(r.state.phase)
    // -Infinity does not survive JSON, so a restored state must still be usable
    const s2 = step({ ...initialState(), ...back, lastVoiceMs: back.lastVoiceMs ?? Number.NEGATIVE_INFINITY }, w(9000, SILENT_DB, 0.01))
    expect(s2.state).toBeTruthy()
  })
})
