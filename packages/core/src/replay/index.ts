import * as K from '../lull/constants'
import { control, initialState, step, type EngineEvent, type EngineState, type Role, type Win } from '../lull/engine'

/**
 * Replay of real meeting timing against the turn-taking engine.
 * It tests the turn and gap logic on real human timing. It does not test our audio front end.
 * Pure and deterministic: the same meeting, wearer, policy and seed always give the same numbers.
 */
export interface Interval {
  s: number
  e: number
}
export interface Meeting {
  id: string
  durationMs: number
  speakers: Record<string, Interval[]>
}

export type Policy = 'baseline' | 'caesura-role' | 'caesura-role-noisy10' | 'caesura-role-noisy25' | 'caesura-energy'
export const POLICIES: Policy[] = ['baseline', 'caesura-role', 'caesura-role-noisy10', 'caesura-role-noisy25', 'caesura-energy']

/** Model constants stated in docs/FINDINGS.md. */
export const REPLAY = {
  prefixMs: 1_000,
  tailMs: 15_000,
  voicedDb: -28,
  /** Voiced levels swing by this much either way, like syllables do. A constant level would look like a fan. */
  voicedJitterDb: 6,
  silentDb: -62,
  voicedZcr: 0.12,
  silentZcr: 0.01,
  baselineShowMs: 4_000,
  cardMaxMs: 4_000,
  cardReadMs: 2_000,
  displayLatencyMs: 250,
  pipShowMs: 3_000,
  pipMinGapMs: 8_000,
  vipShare: 0.04,
  /** The product merges messages from one chat within this window into one card (section 6.5). */
  mergeMs: 120_000,
  silenceMs: 3_000,
} as const

export function parseRttm(text: string): Meeting[] {
  const by = new Map<string, Meeting>()
  for (const line of text.split('\n')) {
    const p = line.trim().split(/\s+/)
    if (p[0] !== 'SPEAKER' || p.length < 8) continue
    const id = p[1] as string
    const start = Number(p[3]) * 1000
    const dur = Number(p[4]) * 1000
    const spk = p[7] as string
    if (!Number.isFinite(start) || !Number.isFinite(dur) || dur <= 0) continue
    let m = by.get(id)
    if (!m) {
      m = { id, durationMs: 0, speakers: {} }
      by.set(id, m)
    }
    ;(m.speakers[spk] ??= []).push({ s: start, e: start + dur })
    m.durationMs = Math.max(m.durationMs, start + dur)
  }
  for (const m of by.values()) for (const k of Object.keys(m.speakers)) m.speakers[k] = mergeIntervals(m.speakers[k] ?? [])
  return [...by.values()].sort((a, b) => a.id.localeCompare(b.id))
}

export function mergeIntervals(iv: Interval[], gap = 0): Interval[] {
  const a = [...iv].sort((x, y) => x.s - y.s)
  const out: Interval[] = []
  for (const x of a) {
    const last = out[out.length - 1]
    if (last && x.s <= last.e + gap) last.e = Math.max(last.e, x.e)
    else out.push({ s: x.s, e: x.e })
  }
  return out
}

export function hashSeed(str: string): number {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export interface Arrival {
  at: number
  vip: boolean
}
/** Seeded Poisson stream. `perMinute` is the mean rate. Times are meeting milliseconds. */
export function poissonArrivals(rng: () => number, perMinute: number, durationMs: number): Arrival[] {
  const out: Arrival[] = []
  const rate = perMinute / 60_000
  let t = 0
  for (;;) {
    t += -Math.log(1 - rng()) / rate
    if (t >= durationMs) break
    out.push({ at: Math.round(t), vip: rng() < REPLAY.vipShare })
  }
  return out
}

/** Arrival times from a chat export (milliseconds since epoch), spread onto a meeting of the given length. */
export function arrivalsFromTimestamps(stampsMs: number[], durationMs: number, rng: () => number): Arrival[] {
  if (!stampsMs.length) return []
  const s = [...stampsMs].sort((a, b) => a - b)
  const t0 = s[0] as number
  const span = Math.max(1, (s[s.length - 1] as number) - t0)
  // keep the exact spacing; if the export is longer than the meeting, take the densest window that fits
  let best = 0
  let bestN = 0
  for (let i = 0, j = 0; i < s.length; i++) {
    while (j < s.length && (s[j] as number) - (s[i] as number) < durationMs) j++
    if (j - i > bestN) {
      bestN = j - i
      best = i
    }
  }
  const base = span <= durationMs ? t0 : (s[best] as number)
  return s
    .filter((x) => x >= base && x - base < durationMs)
    .map((x) => ({ at: x - base, vip: rng() < REPLAY.vipShare }))
}

function overlapWith(list: Interval[], a: number, b: number): number {
  // list is merged and sorted
  let lo = 0
  let hi = list.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if ((list[mid] as Interval).e <= a) lo = mid + 1
    else hi = mid
  }
  let total = 0
  for (let i = lo; i < list.length; i++) {
    const x = list[i] as Interval
    if (x.s >= b) break
    total += Math.min(x.e, b) - Math.max(x.s, a)
  }
  return total
}

export interface Raw {
  hoursMs: number
  arrivals: number
  vipArrivals: number
  /** Messages that entered the hold queue (everything for the baseline, all but break-through for the rest). */
  heldArrivals: number
  displayMs: number
  overlapAnyMs: number
  overlapOtherMs: number
  delaysMs: number[]
  shownDuringMeeting: number
  /** Messages consumed by a live card (as opposed to the catch-up summary). */
  shownLive: number
  releases: number
  usefulReleases: number
  idleReleases: number
  eligibleSilences: number
  missedSilences: number
  pips: number
  pipMs: number
  pipOverlapMs: number
  pipSuppressed: number
  collapses: number
  /** per-card record, kept so /desk can draw the decision */
  cards: { start: number; end: number; collapsed: boolean; consumed: boolean; origin: 'IDLE' | 'TALKING'; overlapMs: number }[]
}

function emptyRaw(): Raw {
  return {
    hoursMs: 0, arrivals: 0, vipArrivals: 0, heldArrivals: 0, displayMs: 0, overlapAnyMs: 0, overlapOtherMs: 0, delaysMs: [],
    shownDuringMeeting: 0, shownLive: 0, releases: 0, usefulReleases: 0, idleReleases: 0, eligibleSilences: 0, missedSilences: 0,
    pips: 0, pipMs: 0, pipOverlapMs: 0, pipSuppressed: 0, collapses: 0, cards: [],
  }
}

export interface ReplayInput {
  meeting: Meeting
  wearer: string
  policy: Policy
  arrivals: Arrival[]
  seed: number
  keepCards?: boolean
}

interface Labeled extends Interval {
  apparent: Role
}

function label(list: Interval[], truth: Role, errorRate: number, rng: () => number): Labeled[] {
  return list.map((x) => {
    let apparent: Role = truth
    if (errorRate > 0) {
      const r = rng()
      if (r < errorRate) apparent = truth === 'self' ? 'other' : 'self'
      else if (r < 2 * errorRate) apparent = 'unknown'
    }
    return { s: x.s, e: x.e, apparent }
  })
}

export function replayMeeting(inp: ReplayInput): Raw {
  const { meeting, wearer, policy } = inp
  const raw = emptyRaw()
  const P = REPLAY
  const arrivals = inp.arrivals
  const dur = meeting.durationMs
  raw.hoursMs = dur
  raw.arrivals = arrivals.length
  raw.vipArrivals = arrivals.filter((a) => a.vip).length
  raw.heldArrivals = policy === 'baseline' ? arrivals.length : arrivals.length - raw.vipArrivals

  const wearerIv = meeting.speakers[wearer] ?? []
  const othersIv = mergeIntervals(
    Object.entries(meeting.speakers)
      .filter(([k]) => k !== wearer)
      .flatMap(([, v]) => v),
  )
  const anyIv = mergeIntervals([...wearerIv, ...othersIv])
  // everything is shifted by the prefix so the engine can learn the floor
  const shift = (l: Interval[]) => l.map((x) => ({ s: x.s + P.prefixMs, e: x.e + P.prefixMs }))
  const wS = shift(wearerIv)
  const oS = shift(othersIv)
  const aS = shift(anyIv)
  const arrS = arrivals.map((a) => ({ at: a.at + P.prefixMs, vip: a.vip }))

  // --- baseline: every message shown for 4 s on arrival
  if (policy === 'baseline') {
    const disp = mergeIntervals(arrS.map((a) => ({ s: a.at, e: a.at + P.baselineShowMs })))
    for (const d of disp) {
      raw.displayMs += d.e - d.s
      raw.overlapAnyMs += overlapWith(aS, d.s, d.e)
      raw.overlapOtherMs += overlapWith(oS, d.s, d.e)
    }
    raw.delaysMs = arrS.map(() => 0)
    raw.shownDuringMeeting = arrS.length
    raw.shownLive = arrS.length
    return raw
  }

  // --- caesura policies
  const noise = policy === 'caesura-role-noisy10' ? 0.1 : policy === 'caesura-role-noisy25' ? 0.25 : 0
  const rng = mulberry32(inp.seed ^ 0x9e3779b9)
  const levelRng = mulberry32(inp.seed ^ 0x51ed270b)
  const wL = label(wS, 'self', noise, rng)
  const oL = label(oS, 'other', noise, rng)
  const energyOnly = policy === 'caesura-energy'

  // silences >= 3 s inside the meeting, for the missed-pause metric
  const silences: { s: number; e: number; eligible: boolean }[] = []
  for (let i = 0; i + 1 < aS.length; i++) {
    const gs = (aS[i] as Interval).e
    const ge = (aS[i + 1] as Interval).s
    if (ge - gs >= P.silenceMs) silences.push({ s: gs, e: ge, eligible: false })
  }
  let sIdx = 0

  let st: EngineState = initialState()
  /** One entry per card: messages from the same chat within the merge window share a card. */
  const queue: { ats: number[]; lastAt: number }[] = []
  let card: { start: number; limit: number; origin: 'IDLE' | 'TALKING' } | null = null
  let ai = 0
  let wi = 0
  let oi = 0
  let lastPip = -1e12
  const releaseTimes: number[] = []
  const total = dur + P.prefixMs + P.tailMs

  const setWaiting = (t: number) => {
    st = control(st, { type: 'waiting', n: queue.length }, t).state
  }
  const finishCard = (end: number, collapsed: boolean) => {
    if (!card) return
    const c = card
    card = null
    const shown = Math.max(0, end - c.start)
    raw.displayMs += shown
    raw.overlapAnyMs += overlapWith(aS, c.start, end)
    raw.overlapOtherMs += overlapWith(oS, c.start, end)
    const consumed = shown >= P.cardReadMs && queue.length > 0
    if (!collapsed) raw.usefulReleases++
    if (collapsed) raw.collapses++
    if (consumed) {
      const item = queue.shift() as { ats: number[] }
      for (const at of item.ats) {
        raw.delaysMs.push(c.start - at)
        raw.shownDuringMeeting++
        raw.shownLive++
      }
    }
    if (inp.keepCards) raw.cards.push({ start: c.start, end, collapsed, consumed, origin: c.origin, overlapMs: overlapWith(aS, c.start, end) })
    st = control(st, { type: 'card-done' }, end).state
    setWaiting(end)
  }

  for (let t = 0; t < total; t += K.WIN_MS) {
    const tEnd = t + K.WIN_MS
    const mid = t + K.WIN_MS / 2
    let changed = false
    while (ai < arrS.length && (arrS[ai] as { at: number }).at <= tEnd) {
      const a = arrS[ai++] as { at: number; vip: boolean }
      if (a.vip) {
        // named break-through: a one-line pip, rate limited, reported apart
        if (a.at - lastPip >= P.pipMinGapMs) {
          lastPip = a.at
          raw.pips++
          raw.pipMs += P.pipShowMs
          raw.pipOverlapMs += overlapWith(aS, a.at, a.at + P.pipShowMs)
        } else raw.pipSuppressed++
      } else {
        const g = queue[queue.length - 1]
        if (g && a.at - g.lastAt <= P.mergeMs && !(card && queue.length === 1)) {
          g.ats.push(a.at)
          g.lastAt = a.at
        } else queue.push({ ats: [a.at], lastAt: a.at })
        changed = true
      }
    }
    if (card && tEnd >= card.limit) finishCard(card.limit, false)
    if (changed) setWaiting(t)

    // which silences are eligible: items waiting once the silence reaches 3 s
    while (sIdx < silences.length && (silences[sIdx] as { e: number }).e <= t) sIdx++
    for (let k = sIdx; k < silences.length; k++) {
      const sl = silences[k] as { s: number; e: number; eligible: boolean }
      if (sl.s + P.silenceMs > tEnd) break
      if (!sl.eligible && sl.s + P.silenceMs > t && sl.s + P.silenceMs <= tEnd && queue.length > 0) sl.eligible = true
    }

    // window activity at the midpoint
    while (wi < wL.length && (wL[wi] as Labeled).e <= mid) wi++
    while (oi < oL.length && (oL[oi] as Labeled).e <= mid) oi++
    const wl = wi < wL.length && (wL[wi] as Labeled).s <= mid ? (wL[wi] as Labeled) : null
    const ol = oi < oL.length && (oL[oi] as Labeled).s <= mid ? (oL[oi] as Labeled) : null
    const voiced = !!wl || !!ol
    let role: Role = 'unknown'
    if (!energyOnly) {
      if (wl && ol) role = 'unknown'
      else if (wl) role = wl.apparent
      else if (ol) role = ol.apparent
    }
    const w: Win = {
      tMs: t,
      rmsDb: voiced ? P.voicedDb + (levelRng() * 2 - 1) * P.voicedJitterDb : P.silentDb,
      zcr: voiced ? P.voicedZcr : P.silentZcr,
      role,
      direction: null,
    }
    const r = step(st, w)
    st = r.state
    for (const e of r.events as EngineEvent[]) {
      if (e.kind === 'release') {
        raw.releases++
        if (e.origin === 'IDLE') raw.idleReleases++
        releaseTimes.push(e.atMs)
        card = { start: e.atMs, limit: e.atMs + P.cardMaxMs, origin: e.origin }
      } else if (e.kind === 'collapse') {
        if (card) finishCard(Math.min(card.limit, e.atMs + P.displayLatencyMs), true)
      } else if (e.kind === 'phase' && e.to === 'AFTER') {
        // conversation over: the catch-up summary is shown in silence
        for (const it of queue) {
          for (const at of it.ats) {
            raw.delaysMs.push(e.atMs - at)
            // a summary after the last word of the meeting is not "during the meeting"
            if (e.atMs <= dur + P.prefixMs) raw.shownDuringMeeting++
          }
        }
        queue.length = 0
        setWaiting(e.atMs)
      }
    }
  }
  if (card) finishCard(Math.min((card as { limit: number }).limit, total), false)
  for (const it of queue) for (const at of it.ats) raw.delaysMs.push(Math.max(0, dur + P.prefixMs - at))

  for (const sl of silences) {
    if (!sl.eligible) continue
    raw.eligibleSilences++
    if (!releaseTimes.some((rt) => rt > sl.s && rt <= sl.e)) raw.missedSilences++
  }
  return raw
}

export function addRaw(a: Raw, b: Raw): Raw {
  a.hoursMs += b.hoursMs
  a.arrivals += b.arrivals
  a.vipArrivals += b.vipArrivals
  a.heldArrivals += b.heldArrivals
  a.displayMs += b.displayMs
  a.overlapAnyMs += b.overlapAnyMs
  a.overlapOtherMs += b.overlapOtherMs
  for (const d of b.delaysMs) a.delaysMs.push(d)
  a.shownDuringMeeting += b.shownDuringMeeting
  a.shownLive += b.shownLive
  a.releases += b.releases
  a.usefulReleases += b.usefulReleases
  a.idleReleases += b.idleReleases
  a.eligibleSilences += b.eligibleSilences
  a.missedSilences += b.missedSilences
  a.pips += b.pips
  a.pipMs += b.pipMs
  a.pipOverlapMs += b.pipOverlapMs
  a.pipSuppressed += b.pipSuppressed
  a.collapses += b.collapses
  return a
}
export const newRaw = emptyRaw

export interface Metrics {
  hours: number
  messages: number
  displayMinutes: number
  midSpeechDisplayRate: number
  midOtherSpeechRate: number
  /** Seconds per hour of meeting in which something was on the display while anyone spoke. */
  midSpeechSecondsPerHour: number
  displaySecondsPerHour: number
  holdDelayP50s: number
  holdDelayP90s: number
  shownDuringMeetingShare: number
  liveCardShare: number
  releasesPerHour: number
  usefulPauseRate: number
  missedLullRate: number
  eligibleSilences: number
  breakthroughPipsPerHour: number
  pipSpeechOverlapShare: number
}
function pct(a: number[], p: number): number {
  if (!a.length) return 0
  const s = [...a].sort((x, y) => x - y)
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil(p * s.length) - 1))] as number
}
export function toMetrics(r: Raw): Metrics {
  const hours = r.hoursMs / 3_600_000
  const div = (a: number, b: number) => (b > 0 ? a / b : 0)
  return {
    hours,
    messages: r.arrivals,
    displayMinutes: r.displayMs / 60_000,
    midSpeechDisplayRate: div(r.overlapAnyMs, r.displayMs),
    midOtherSpeechRate: div(r.overlapOtherMs, r.displayMs),
    midSpeechSecondsPerHour: div(r.overlapAnyMs / 1000, hours),
    displaySecondsPerHour: div(r.displayMs / 1000, hours),
    holdDelayP50s: pct(r.delaysMs, 0.5) / 1000,
    holdDelayP90s: pct(r.delaysMs, 0.9) / 1000,
    shownDuringMeetingShare: div(r.shownDuringMeeting, r.heldArrivals),
    liveCardShare: div(r.shownLive, r.heldArrivals),
    releasesPerHour: div(r.releases, hours),
    usefulPauseRate: div(r.usefulReleases, r.releases),
    missedLullRate: div(r.missedSilences, r.eligibleSilences),
    eligibleSilences: r.eligibleSilences,
    breakthroughPipsPerHour: div(r.pips, hours),
    pipSpeechOverlapShare: div(r.pipOverlapMs, r.pipMs),
  }
}
