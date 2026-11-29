import * as K from './constants'

export type Role = 'self' | 'other' | 'unknown'
/** One 30 ms window: level, crossing rate and the host's role label. Never any audio samples. */
export interface Win {
  tMs: number
  rmsDb: number
  zcr: number
  role: Role
  direction: number | null
}
/** Stand-in for "no voice yet" that survives JSON (-Infinity does not). */
export const NEVER = -1e12
export type Phase = 'IDLE' | 'TALKING' | 'PAUSE' | 'AFTER'
export interface Segment {
  startMs: number
  endMs: number
  role: Role
  /** Most common raw direction tag in the segment, or null. A hint for turns, never a role. */
  dir: number | null
}

export interface EngineConfig {
  cardsPerLull: number
  cardsPer10Min: number
  /** Tests and ablations only: freezes the adaptive threshold. */
  fixedLullMs: number | null
}
export const DEFAULT_CONFIG: EngineConfig = {
  cardsPerLull: K.CARDS_PER_LULL,
  cardsPer10Min: K.CARDS_PER_10_MIN,
  fixedLullMs: null,
}

/** Plain JSON only (no Map, no Set, no class) so it can be snapshotted across a background migration. */
export interface EngineState {
  cfg: EngineConfig
  phase: Phase
  /** Where a PAUSE came from, so a collapsed card returns to the right phase. */
  pauseOrigin: 'IDLE' | 'TALKING'
  floorDb: number
  warmup: number
  openCount: number
  candidateStartMs: number
  inSpeech: boolean
  speechStartMs: number
  lastVoiceMs: number
  /** Level range of the current speech segment, to tell stationary noise from speech. */
  segMinDb: number
  segMaxDb: number
  votes: { self: number; other: number; unknown: number }
  dirVotes: Record<string, number>
  segments: Segment[]
  lastSeg: Segment | null
  prevSeg: Segment | null
  gaps: number[]
  lullThresholdMs: number
  releasesThisLull: number
  releaseTimes: number[]
  armedByCalendar: boolean
  armedByVoice: boolean
  /** Items the hold queue has ready to show. A release is only useful when this is above zero. */
  waiting: number
}

export type EngineEvent =
  | { kind: 'segment'; seg: Segment }
  | { kind: 'phase'; from: Phase; to: Phase; atMs: number }
  /** The HUD may show ONE card. Carries the evidence so the desk can show the decision. */
  | { kind: 'release'; atMs: number; silenceMs: number; thresholdMs: number; rolesKnown: boolean; origin: 'IDLE' | 'TALKING' }
  /** Speech resumed: hide the card now. */
  | { kind: 'collapse'; atMs: number }

export type Control =
  | { type: 'hold-everything'; on: boolean }
  | { type: 'calendar'; active: boolean }
  | { type: 'waiting'; n: number }
  | { type: 'drain' }
  /** The card was read, answered or left: leave PAUSE without waiting for speech. */
  | { type: 'card-done' }

export function initialState(cfg: Partial<EngineConfig> = {}): EngineState {
  return {
    cfg: { ...DEFAULT_CONFIG, ...cfg },
    phase: 'IDLE',
    pauseOrigin: 'TALKING',
    floorDb: K.FLOOR_INITIAL_DB,
    warmup: K.WARMUP_WINDOWS,
    openCount: 0,
    candidateStartMs: 0,
    inSpeech: false,
    speechStartMs: 0,
    lastVoiceMs: NEVER,
    segMinDb: 0,
    segMaxDb: 0,
    votes: { self: 0, other: 0, unknown: 0 },
    dirVotes: {},
    segments: [],
    lastSeg: null,
    prevSeg: null,
    gaps: [],
    lullThresholdMs: K.LULL_START_MS,
    releasesThisLull: 0,
    releaseTimes: [],
    armedByCalendar: false,
    armedByVoice: false,
    waiting: 0,
  }
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

export function percentile(values: number[], p: number): number {
  if (!values.length) return 0
  const a = [...values].sort((x, y) => x - y)
  const idx = Math.min(a.length - 1, Math.max(0, Math.ceil(p * a.length) - 1))
  return a[idx] ?? 0
}

/** G = clamp(2.5 x p75(gaps), 1200, 2400); starts at 1600 until enough gaps are known. */
export function lullThresholdFor(gaps: number[]): number {
  if (gaps.length < K.MIN_GAPS_FOR_MODEL) return K.LULL_START_MS
  return clamp(K.LULL_GAP_MULTIPLIER * percentile(gaps, K.LULL_PERCENTILE), K.LULL_MIN_MS, K.LULL_MAX_MS)
}

function segmentRole(v: EngineState['votes']): Role {
  if (v.self === 0 && v.other === 0) return 'unknown'
  if (v.self > v.other) return 'self'
  if (v.other > v.self) return 'other'
  return 'unknown' // a tie is not a role; never invent one
}

function modalDirection(d: Record<string, number>): number | null {
  let best: string | null = null
  let n = 0
  for (const k of Object.keys(d)) {
    const c = d[k] ?? 0
    if (c > n) {
      n = c
      best = k
    }
  }
  return best === null ? null : Number(best)
}

function speechMsInLookback(s: EngineState, now: number): number {
  const from = now - K.TALKING_SPEECH_LOOKBACK_MS
  let total = 0
  for (const g of s.segments) {
    const a = Math.max(g.startMs, from)
    const b = Math.min(g.endMs, now)
    if (b > a) total += b - a
  }
  if (s.inSpeech) total += Math.max(0, now - Math.max(s.speechStartMs, from))
  return total
}

/** The conversation rule, section 6.4 step 4. */
export function conversationEvidence(s: EngineState, now: number): boolean {
  if (s.armedByCalendar || s.armedByVoice) return true
  const from = now - K.TALKING_WINDOW_MS
  let n = s.inSpeech ? 1 : 0
  for (const g of s.segments) if (g.endMs >= from) n++
  return n >= K.TALKING_MIN_SEGMENTS && speechMsInLookback(s, now) >= K.TALKING_MIN_SPEECH_MS
}

function budgetAllows(s: EngineState, now: number): boolean {
  let n = 0
  for (const t of s.releaseTimes) if (now - t < K.BUDGET_WINDOW_MS) n++
  return n < s.cfg.cardsPer10Min
}

function exchangeCompleted(s: EngineState): boolean {
  const last = s.lastSeg
  if (!last) return false
  if (last.role === 'unknown') return true // skipped when roles are unknown; the +300 ms penalty applies instead
  if (last.role === 'self') return true // the wearer's own turn just ended
  const prev = s.prevSeg
  return !!prev && prev.role !== 'unknown' && prev.role !== last.role
}

function setPhase(s: EngineState, to: Phase, atMs: number, events: EngineEvent[]) {
  if (s.phase === to) return
  events.push({ kind: 'phase', from: s.phase, to, atMs })
  s.phase = to
}

function enterAfter(s: EngineState, atMs: number, events: EngineEvent[]) {
  setPhase(s, 'AFTER', atMs, events)
  // A new conversation needs fresh evidence and a fresh gap model.
  s.segments = []
  s.gaps = []
  s.lastSeg = null
  s.prevSeg = null
  s.lullThresholdMs = K.LULL_START_MS
}

function closeSegment(s: EngineState, endMs: number, events: EngineEvent[]) {
  const seg: Segment = {
    startMs: s.speechStartMs,
    endMs,
    role: segmentRole(s.votes),
    dir: modalDirection(s.dirVotes),
  }
  const prev = s.lastSeg
  if (prev) {
    const gap = seg.startMs - prev.endMs
    const turnBoundary =
      seg.role === 'unknown' || prev.role === 'unknown' ? true : seg.role !== prev.role
    if (turnBoundary && gap >= 0 && gap <= K.MAX_TURN_GAP_MS) {
      s.gaps = [...s.gaps, gap].slice(-K.MAX_GAPS_KEPT)
    }
  }
  s.segments = [...s.segments, seg].filter((g) => g.endMs >= endMs - K.TALKING_SPEECH_LOOKBACK_MS)
  s.prevSeg = s.lastSeg
  s.lastSeg = seg
  s.inSpeech = false
  s.openCount = 0
  s.votes = { self: 0, other: 0, unknown: 0 }
  s.dirVotes = {}
  s.lullThresholdMs = s.cfg.fixedLullMs ?? lullThresholdFor(s.gaps)
  events.push({ kind: 'segment', seg })
}

function addVote(s: EngineState, w: Win) {
  s.votes = { ...s.votes, [w.role]: s.votes[w.role] + 1 }
  if (w.direction !== null) {
    const k = String(w.direction)
    s.dirVotes = { ...s.dirVotes, [k]: (s.dirVotes[k] ?? 0) + 1 }
  }
}

/** Pure. No clocks, no I/O. Same input, same output, everywhere. */
export function step(prev: EngineState, w: Win): { state: EngineState; events: EngineEvent[] } {
  const s: EngineState = { ...prev }
  const events: EngineEvent[] = []
  const tEnd = w.tMs + K.WIN_MS

  // 1. Noise floor: a slow minimum follower. Learned from scratch during warm-up.
  let learning = false
  if (s.warmup > 0) {
    s.floorDb = s.warmup === K.WARMUP_WINDOWS ? w.rmsDb : Math.min(s.floorDb, w.rmsDb)
    s.warmup--
    learning = true
  } else if (w.rmsDb < s.floorDb) {
    s.floorDb = w.rmsDb
  } else if (!s.inSpeech && s.openCount === 0) {
    s.floorDb = Math.min(w.rmsDb, s.floorDb + (K.FLOOR_RISE_DB_PER_S * K.WIN_MS) / 1000)
  }

  // A segment that never ends AND never changes level means the floor is wrong (a fan, a step in room
  // noise). Re-learn. Long segments with speech dynamics are just a lively conversation and are kept.
  let stuck = false
  if (s.inSpeech && tEnd - s.speechStartMs > K.STUCK_SEGMENT_MS && s.segMaxDb - s.segMinDb < K.STUCK_RANGE_DB) {
    closeSegment(s, w.tMs, events)
    s.floorDb = w.rmsDb
    stuck = true
  }

  // 2. Voiced test.
  const voiced =
    !learning && !stuck && w.rmsDb > s.floorDb + K.SPEECH_OVER_FLOOR_DB && w.zcr >= K.ZCR_MIN && w.zcr <= K.ZCR_MAX

  if (voiced) {
    s.lastVoiceMs = tEnd
    if (!s.inSpeech) {
      if (s.openCount === 0) {
        s.candidateStartMs = w.tMs
        s.votes = { self: 0, other: 0, unknown: 0 }
        s.dirVotes = {}
        s.segMinDb = w.rmsDb
        s.segMaxDb = w.rmsDb
      } else {
        s.segMinDb = Math.min(s.segMinDb, w.rmsDb)
        s.segMaxDb = Math.max(s.segMaxDb, w.rmsDb)
      }
      s.openCount++
      addVote(s, w)
      // Never fight the conversation: two voiced windows in a row hide a shown card (a lone click does not).
      if (s.phase === 'PAUSE' && s.openCount >= K.COLLAPSE_WINDOWS) {
        events.push({ kind: 'collapse', atMs: w.tMs })
        setPhase(s, s.pauseOrigin, w.tMs, events)
      }
      if (s.openCount >= K.OPEN_WINDOWS) {
        s.inSpeech = true
        s.speechStartMs = s.candidateStartMs
        s.releasesThisLull = 0 // a new lull begins after this speech
      }
    } else {
      addVote(s, w)
      s.segMinDb = Math.min(s.segMinDb, w.rmsDb)
      s.segMaxDb = Math.max(s.segMaxDb, w.rmsDb)
    }
  } else if (!s.inSpeech) {
    s.openCount = 0
  } else if (tEnd - s.lastVoiceMs >= K.HANGOVER_MS) {
    closeSegment(s, s.lastVoiceMs, events)
  }

  // 3. Phase machine.
  const armed = s.armedByCalendar || s.armedByVoice
  const silence = s.inSpeech ? 0 : tEnd - s.lastVoiceMs
  switch (s.phase) {
    case 'IDLE':
      if (conversationEvidence(s, tEnd)) {
        setPhase(s, 'TALKING', w.tMs, events)
      } else if (
        // Inbox mode: nobody is talking to the wearer, so a held item may show, but only in quiet.
        s.warmup === 0 &&
        s.waiting > 0 &&
        !s.inSpeech &&
        s.openCount === 0 &&
        silence >= K.LULL_MIN_MS
      ) {
        s.pauseOrigin = 'IDLE'
        events.push({ kind: 'release', atMs: tEnd, silenceMs: silence, thresholdMs: K.LULL_MIN_MS, rolesKnown: !!s.lastSeg && s.lastSeg.role !== 'unknown', origin: 'IDLE' })
        setPhase(s, 'PAUSE', tEnd, events)
      }
      break
    case 'AFTER':
      if (conversationEvidence(s, tEnd)) setPhase(s, 'TALKING', w.tMs, events)
      break
    case 'TALKING': {
      const rolesKnown = !!s.lastSeg && s.lastSeg.role !== 'unknown'
      const thr = (s.cfg.fixedLullMs ?? s.lullThresholdMs) + (rolesKnown ? 0 : K.UNKNOWN_ROLE_PENALTY_MS)
      if (
        !s.inSpeech &&
        s.openCount === 0 &&
        s.lastSeg &&
        silence >= thr &&
        exchangeCompleted(s) &&
        s.waiting > 0 &&
        s.releasesThisLull < s.cfg.cardsPerLull &&
        budgetAllows(s, tEnd)
      ) {
        s.releasesThisLull++
        s.releaseTimes = [...s.releaseTimes.filter((t) => tEnd - t < K.BUDGET_WINDOW_MS), tEnd]
        s.pauseOrigin = 'TALKING'
        events.push({ kind: 'release', atMs: tEnd, silenceMs: silence, thresholdMs: thr, rolesKnown, origin: 'TALKING' })
        setPhase(s, 'PAUSE', tEnd, events)
      } else if (!armed && !s.inSpeech && silence >= K.END_OF_CONVERSATION_MS) {
        enterAfter(s, tEnd, events)
      }
      break
    }
    case 'PAUSE':
      if (s.pauseOrigin === 'TALKING' && !armed && !s.inSpeech && silence >= K.END_OF_CONVERSATION_MS) enterAfter(s, tEnd, events)
      break
  }
  return { state: s, events }
}

/** Out-of-band commands: the wearer's words, the calendar, the queue. Still pure. */
export function control(prev: EngineState, c: Control, atMs: number): { state: EngineState; events: EngineEvent[] } {
  const s: EngineState = { ...prev }
  const events: EngineEvent[] = []
  switch (c.type) {
    case 'hold-everything':
      s.armedByVoice = c.on
      if (c.on && (s.phase === 'IDLE' || s.phase === 'AFTER')) setPhase(s, 'TALKING', atMs, events)
      break
    case 'calendar':
      s.armedByCalendar = c.active
      if (c.active && (s.phase === 'IDLE' || s.phase === 'AFTER')) setPhase(s, 'TALKING', atMs, events)
      break
    case 'waiting':
      s.waiting = Math.max(0, Math.floor(c.n))
      break
    case 'drain':
      if (s.phase === 'AFTER') setPhase(s, 'IDLE', atMs, events)
      break
    case 'card-done':
      if (s.phase === 'PAUSE') setPhase(s, s.pauseOrigin, atMs, events)
      break
  }
  return { state: s, events }
}

/** Convenience for replays and tests: run a list of windows, collect every event. */
export function run(
  state: EngineState,
  wins: Win[],
): { state: EngineState; events: EngineEvent[] } {
  let st = state
  const all: EngineEvent[] = []
  for (const w of wins) {
    const r = step(st, w)
    st = r.state
    for (const e of r.events) all.push(e)
  }
  return { state: st, events: all }
}
