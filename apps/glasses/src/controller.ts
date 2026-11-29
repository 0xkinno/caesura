import {
  filterDraft, HoldQueue, SendFlow, Windower, buildOptions, bytesToInt16, control, initialState, makeCard, realClock, step, WIN_MS,
  type ChatView, type Clock, type EngineEvent, type EngineState, type FlowState, type HeldItem, type ReplyOption, type Role, type Segment, type Win,
} from '@caesura/core'
import { EVENT_SOURCE, type GlassesBridge, type HubEvent } from './bridge/types'
import { Hud } from './hud/hud'
import { renderFrame, heldLine, type CardView, type Frame, type Screen } from './hud/screens'
import { Lifecycle } from './lifecycle'
import { registerBackgroundState } from './background'
import { SettingsStore, type Settings } from './settings'
import type { Api, Snapshot } from './api'
import type { TelegramAdapter, TgMessage } from './telegram/types'

export interface Faults {
  /** Strip the role label from every frame, as if the host never classified speakers. */
  dropRole: boolean
  /** Add this many milliseconds to every glasses write. */
  slowLinkMs: number
}

export interface AuditRecord {
  t: number
  kind: string
  detail: string
}

type Ui =
  | { k: 'none' }
  | { k: 'card'; itemId: string; opts: ReplyOption[]; idx: number; shown: ChatView; notice?: string; override?: { text: string; sender: string; msgId: number }; since: number; touched: boolean }
  | { k: 'after'; ids: string[]; pos: number; idx: number; opts: ReplyOption[]; shown: ChatView | null; total: number; needYou: number; touched: boolean }
  | { k: 'listening'; frames: Int16Array[]; samples: number; target: { itemId: string | null; chatId: string; chatTitle: string; msgId: number; shown: ChatView } | null; transcript: string | null }
  | { k: 'transcript'; text: string; clipped: boolean; target: { itemId: string | null; chatId: string; chatTitle: string; msgId: number; shown: ChatView } }
  | { k: 'result'; screen: Screen; until: number }

export interface ControllerDeps {
  bridge: GlassesBridge
  tg: TelegramAdapter
  api: Api
  clock?: Clock
  faults?: Partial<Faults>
  random?: () => string
  /** Called for every audit record (the simulator console and the desk both listen). */
  onLog?: (a: AuditRecord) => void
  /** Writer pacing. Production uses the defaults; tests run unpaced. */
  hud?: { minGapMs?: number; now?: () => number; sleep?: (ms: number) => Promise<void> }
}

export interface ControllerView {
  frame: Frame
  mode: string
  visible: boolean
  engine: { phase: string; floorDb: number; lullThresholdMs: number; inSpeech: boolean; waiting: number; armed: boolean; pauseOrigin: string }
  nowMs: number
  segments: Segment[]
  marks: { kind: 'release' | 'collapse'; atMs: number }[]
  queue: HeldItem[]
  audit: AuditRecord[]
  flow: FlowState['s']
  tg: string
  mic: 'glasses' | 'phone' | 'timer' | 'off'
  wearing: boolean | null
  ringOnly: boolean
  collapseMs: number[]
  holding: boolean
}

const SPOKEN_MAX_MS = 8_000
const SPOKEN_MAX_CHARS = 160
const SEEN_DWELL_MS = 1_200
const RESULT_MS = 4_000
const SNOOZE_MS = 5 * 60_000
const PIP_MS = 3_000
const AWAY_TEXT = 'In a conversation, I will reply shortly.'
const AWAY_PER_DAY = 5

export const MENU = [
  { id: 1, label: 'Mute this chat 1 h' },
  { id: 2, label: 'Always let through' },
  { id: 3, label: 'Mark read' },
  { id: 4, label: 'Toggle holding' },
  { id: 5, label: 'Toggle away note' },
  { id: 6, label: 'Toggle ring only' },
] as const

export class Controller {
  readonly bridge: GlassesBridge
  readonly tg: TelegramAdapter
  readonly api: Api
  readonly clock: Clock
  readonly settings: SettingsStore
  readonly hud: Hud
  readonly queue = new HoldQueue()
  readonly flow: SendFlow
  readonly lifecycle = new Lifecycle()
  readonly faults: Faults

  engine: EngineState = initialState()
  audit: AuditRecord[] = []
  private ui: Ui = { k: 'none' }
  private visible = false
  private explicitOpen = false
  private windower = new Windower(0)
  private audioMs = 0
  private segments: Segment[] = []
  private marks: { kind: 'release' | 'collapse'; atMs: number }[] = []
  private collapseMs: number[] = []
  private subs = new Set<(v: ControllerView) => void>()
  private unsubs: (() => void)[] = []
  private micMode: 'glasses' | 'phone' | 'timer' | 'off' = 'off'
  private wearing: boolean | null = true
  private chatTip = new Map<string, number>()
  private chatLines = new Map<string, string[]>()
  private drafts = new Map<string, { text: string | null; done: boolean }>()
  private snooze = new Map<string, number>()
  private pip = ''
  private pipTimer: unknown = null
  private pipMsgs = 0
  private tickTimer: unknown = null
  private seenTimer: unknown = null
  private lastCollapseAtWall = 0
  private awaySent = new Set<string>()
  private calendarEnd: number | null = null
  private timerLast = 0
  private started = false
  private lastHeldWhileHolding = 0
  private resultTimer: unknown = null
  /** A Sent or Retracted confirmation that completed while the screen was hidden; shown in the next pause. */
  private pendingResult: Screen | null = null
  /** The conversation ended while the wearer was mid-send or speaking a reply: the summary waits its turn. */
  private afterPending = false
  /** A refused send re-renders its card, but not while someone is speaking: it waits for the next pause. */
  private queuedUi: Ui | null = null
  /** audio wall time of the most recent window, to time collapses */
  private lastWindowWall = 0

  constructor(private readonly d: ControllerDeps) {
    this.bridge = d.bridge
    this.tg = d.tg
    this.api = d.api
    this.clock = d.clock ?? realClock
    this.faults = { dropRole: false, slowLinkMs: 0, ...d.faults }
    this.settings = new SettingsStore(d.bridge)
    const faults = this.faults
    const slowed = new Proxy(d.bridge, {
      get: (t, p, r) => {
        if (p === 'setText') {
          return async (id: number, name: string, content: string) => {
            if (faults.slowLinkMs > 0) await new Promise((res) => setTimeout(res, faults.slowLinkMs))
            return t.setText(id, name, content)
          }
        }
        const v = Reflect.get(t, p, r)
        return typeof v === 'function' ? v.bind(t) : v
      },
    }) as GlassesBridge
    this.hud = new Hud(slowed, d.hud)
    this.flow = new SendFlow(d.tg, this.clock, (s) => this.onFlow(s), d.random)
  }

  // ---------------------------------------------------------------- boot

  async start(): Promise<void> {
    if (this.started) return
    this.started = true
    const s = await this.settings.load()
    if (!s.bindingCode) {
      // the Widget finds this plugin's snapshot through a random code kept in SDK storage
      const code = (this.d.random ?? (() => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`))() + Math.random().toString(36).slice(2, 8)
      this.settings.update({ bindingCode: code })
    }
    void this.bridge.setStorage('caesura.binding', this.settings.value.bindingCode)
    this.applySettings(this.settings.value)
    this.settings.subscribe((n) => this.applySettings(n))
    registerBackgroundState('caesura', () => this.exportState(), (saved) => this.restoreState(saved))
    await this.hud.start([...MENU])
    this.unsubs.push(this.bridge.onEvent((e) => this.handle(e)))
    this.unsubs.push(this.bridge.onDevice((dev) => this.onDevice(dev.isWearing)))
    this.unsubs.push(this.tg.onMessage((m) => this.onTgMessage(m)))
    this.unsubs.push(this.tg.onEdit((c, id, text, date) => this.onTgEdit(c, id, text, date)))
    this.unsubs.push(this.tg.onDelete((c, ids) => this.onTgDelete(c, ids)))
    this.unsubs.push(this.tg.onState((st, detail) => this.log('telegram', detail ? `${st}: ${detail}` : st)))
    const dev = await this.bridge.getDevice()
    this.wearing = dev.isWearing
    await this.startMic()
    this.watchChats()
    this.scheduleTick()
    this.render()
    this.log('boot', `bridge ${this.bridge.kind}, mic ${this.micMode}`)
  }

  stop() {
    for (const u of this.unsubs.splice(0)) u()
    if (this.tickTimer) this.clock.clearTimeout(this.tickTimer)
    void this.bridge.audioControl(false, 'glasses')
    this.started = false
  }

  private applySettings(s: Settings) {
    this.queue.setConfig({
      vips: s.vips,
      alwaysWords: s.alwaysWords,
      liveChats: s.chats.filter((c) => c.live).map((c) => c.id),
      alwaysThroughChats: s.chats.filter((c) => c.alwaysThrough).map((c) => c.id),
    })
    this.watchChats()
    this.render()
  }

  private watchChats() {
    const ids = this.settings.value.chats.filter((c) => c.selected).map((c) => c.id)
    // when nothing is chosen yet, the adapter's own default selection stands
    if (ids.length) this.tg.watch(ids)
  }

  private async startMic() {
    const want = this.settings.value.micSource
    let ok = false
    try { ok = await this.bridge.audioControl(true, want) } catch { ok = false }
    if (ok) {
      this.micMode = want
      this.engine = control(this.engine, { type: 'waiting', n: this.engine.waiting }, 0).state
    } else {
      // mic denied or unavailable: timer mode, labelled on screen, never silent
      this.micMode = 'timer'
      this.timerLast = this.clock.now()
      this.log('mic', 'unavailable: timer mode, cards every ' + this.settings.value.timerFallbackMin + ' min')
    }
  }

  // ---------------------------------------------------------------- audio and engine

  private onAudio(e: Extract<HubEvent, { kind: 'audio' }>) {
    const pcm = bytesToInt16(e.pcm)
    if (this.ui.k === 'listening' && this.ui.samples < 16_000 * (SPOKEN_MAX_MS / 1000)) {
      this.ui.frames.push(pcm)
      this.ui.samples += pcm.length
    }
    const role: Role = this.faults.dropRole ? 'unknown' : e.role
    const wins = this.windower.push(pcm, role, this.faults.dropRole ? null : e.direction)
    this.lastWindowWall = this.clock.now()
    for (const w of wins) this.onWindow(w)
  }

  /** Public so the desk, tests and the replay can drive the same path. */
  onWindow(w: Win) {
    this.audioMs = w.tMs + WIN_MS
    const r = step(this.engine, w)
    this.engine = r.state
    for (const ev of r.events) this.onEngineEvent(ev)
    this.trim()
  }

  private trim() {
    const from = this.audioMs - 60_000
    if (this.segments.length && (this.segments[0] as Segment).endMs < from) this.segments = this.segments.filter((s) => s.endMs >= from)
    if (this.marks.length && (this.marks[0] as { atMs: number }).atMs < from) this.marks = this.marks.filter((m) => m.atMs >= from)
  }

  private onEngineEvent(ev: EngineEvent) {
    switch (ev.kind) {
      case 'segment':
        this.segments.push(ev.seg)
        this.d.onLog?.({ t: this.clock.now(), kind: 'segment', detail: `${(ev.seg.startMs / 1000).toFixed(2)}-${(ev.seg.endMs / 1000).toFixed(2)} ${ev.seg.role}` })
        break
      case 'release':
        this.marks.push({ kind: 'release', atMs: ev.atMs })
        this.log('release', `${ev.origin} silence ${Math.round(ev.silenceMs)} ms, threshold ${Math.round(ev.thresholdMs)} ms, roles ${ev.rolesKnown ? 'known' : 'unknown'}`)
        this.onRelease()
        break
      case 'collapse':
        this.marks.push({ kind: 'collapse', atMs: ev.atMs })
        this.onCollapse()
        break
      case 'phase':
        this.log('phase', `${ev.from} to ${ev.to}`)
        if (ev.to === 'AFTER') this.onAfter()
        if (ev.from === 'AFTER' && ev.to === 'TALKING') this.awaySent.clear()
        this.syncWaiting()
        break
    }
  }

  private syncWaiting() {
    const n = this.settings.value.holding ? this.queue.waiting(this.clock.now()) : 0
    if (n !== this.engine.waiting) this.engine = control(this.engine, { type: 'waiting', n }, this.audioMs).state
    this.prefetchDraft()
  }

  // ---------------------------------------------------------------- hold queue and Telegram

  private onTgMessage(m: TgMessage) {
    const prev = this.chatTip.get(m.chatId) ?? 0
    if (m.msgId > prev) this.chatTip.set(m.chatId, m.msgId)
    const lines = this.chatLines.get(m.chatId) ?? []
    if (m.out) {
      this.queue.noteChatTip(m.chatId, m.msgId)
      this.queue.recordReply(m.chatId, m.date)
      lines.push(`Me: ${m.text}`)
      this.chatLines.set(m.chatId, lines.slice(-6))
      return
    }
    const s = this.settings.value
    if (s.chats.length && !s.chats.some((c) => c.id === m.chatId && c.selected)) return
    const res = this.queue.ingest(
      { chatId: m.chatId, chatTitle: m.chatTitle, msgId: m.msgId, sender: m.senderName, senderKey: m.senderKey, text: m.text, at: m.date, isDirect: m.isDirect, mentionsMe: m.mentionsMe, replyToMine: m.replyToMine },
      this.clock.now(),
    )
    lines.push(`${m.senderName}: ${m.text}`)
    this.chatLines.set(m.chatId, lines.slice(-6))
    this.api.count('held')
    this.log('held', `${m.senderName} in ${m.chatTitle}`)
    if (!s.holding) {
      // holding is off: the plain way, every message on arrival
      this.openItem(res.item, false)
      return
    }
    if (res.breakthrough && res.pipNow && !res.muted) this.showPip(res.item, res.pipSuppressed, m)
    this.syncWaiting()
    this.render()
  }

  private onTgEdit(chatId: string, msgId: number, text: string, editDate: number) {
    const it = this.queue.edit(chatId, msgId, text, editDate)
    if (it) this.log('edited', `${it.sender} in ${it.chatTitle}`)
  }
  private onTgDelete(chatId: string | null, ids: number[]) {
    for (const id of ids) {
      if (chatId) {
        const it = this.queue.remove(chatId, id)
        if (it) this.log('deleted', `${it.sender} in ${it.chatTitle}`)
      } else for (const c of this.queue.items) this.queue.remove(c.chatId, id)
    }
    this.syncWaiting()
  }

  private showPip(item: HeldItem | null, suppressed: number, m: TgMessage) {
    if (!item) return
    const tag = item.breakthrough === 'vip' ? ' (VIP)' : ''
    // the pip shows the message that just arrived, not the best message of the merged card
    this.pip = suppressed > 0 ? `! ${suppressed + 1} priority messages` : `! ${m.senderName}${tag}: ${m.text}`
    this.pipMsgs++
    this.log('pip', this.pip)
    if (this.pipTimer) this.clock.clearTimeout(this.pipTimer)
    this.pipTimer = this.clock.setTimeout(() => { this.pip = ''; this.render() }, PIP_MS)
  }

  // ---------------------------------------------------------------- cards

  private cardView(i: HeldItem): CardView {
    return { chatTitle: i.chatTitle, sender: i.sender, text: i.text, count: i.count, ageMin: (this.clock.now() - i.firstAt) / 60_000 }
  }
  private shownView(i: HeldItem): ChatView {
    return { chatId: i.chatId, msgId: i.msgId, lastMsgIdInChat: Math.max(this.chatTip.get(i.chatId) ?? 0, i.lastMsgIdInChat, i.msgId), editDate: i.editedAt ?? null, deleted: false }
  }
  /** A draft belongs to the message being answered, so a merged card whose best message changes gets a fresh one. */
  private draftKey(i: HeldItem): string { return `${i.id}:${i.msgId}` }
  private optionsFor(i: HeldItem): ReplyOption[] {
    const dr = this.drafts.get(this.draftKey(i))
    return buildOptions({ messageText: i.text, draft: dr?.text ?? null, calendarEndHHMM: this.calendarEndLabel() }).options
  }
  private calendarEndLabel(): string | null {
    if (!this.calendarEnd || this.calendarEnd < this.clock.now()) return null
    const d = new Date(this.calendarEnd)
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  }

  private prefetchDraft() {
    const ph = this.engine.phase
    if (ph !== 'TALKING' && ph !== 'PAUSE') return
    const it = this.pickNext()
    if (!it || this.drafts.has(this.draftKey(it))) return
    const key = this.draftKey(it)
    this.drafts.set(key, { text: null, done: false })
    const prior = (this.chatLines.get(it.chatId) ?? []).slice(0, -1).slice(-3)
    void this.api.draft({ message: it.text, prior }).then((r) => {
      this.drafts.set(key, { text: r.text, done: true })
      if (r.text) {
        const f = filterDraft(r.text)
        if (!f.ok) this.log('draft-filtered', `model draft dropped (${f.reason}); the quick reply is used`)
      }
      if (this.ui.k === 'card' && this.ui.itemId === it.id && !this.ui.touched && it.msgId === (this.queue.items.find((x) => x.id === it.id)?.msgId ?? -1)) {
        this.ui = { ...this.ui, opts: this.optionsFor(it) }
        this.render()
      }
    })
  }

  private pickNext(): HeldItem | null {
    const now = this.clock.now()
    return this.queue.ready(now).find((i) => (this.snooze.get(i.id) ?? 0) <= now) ?? null
  }

  private onRelease() {
    if (!this.settings.value.holding) return
    if (this.queuedUi) {
      const q = this.queuedUi
      this.queuedUi = null
      this.ui = q
      this.visible = true
      this.render()
      return
    }
    if (this.pendingResult) {
      const r = this.pendingResult
      this.pendingResult = null
      this.showResult(r)
      return
    }
    const it = this.pickNext()
    if (!it) {
      this.engine = control(this.engine, { type: 'card-done' }, this.audioMs).state
      return
    }
    this.openItem(it, false)
  }

  private openItem(it: HeldItem | null, explicit: boolean) {
    if (!it) return
    this.explicitOpen = explicit
    this.ui = { k: 'card', itemId: it.id, opts: this.optionsFor(it), idx: 0, shown: this.shownView(it), since: this.clock.now(), touched: false }
    this.visible = true
    this.api.count('released')
    this.render()
    this.armSeen(it)
  }

  /** A read receipt follows only a card that stayed in front of the wearer long enough to be read. */
  private armSeen(it: HeldItem) {
    if (this.seenTimer) this.clock.clearTimeout(this.seenTimer)
    this.seenTimer = this.clock.setTimeout(() => {
      if (this.visible && this.ui.k === 'card' && this.ui.itemId === it.id) this.markSeen(it, this.ui.override?.msgId ?? it.msgId)
    }, SEEN_DWELL_MS)
  }
  private markSeen(it: HeldItem, msgId: number = it.msgId) {
    if (it.seen) return
    this.queue.markSeen(it.id)
    void this.tg.markRead(it.chatId, msgId).catch(() => undefined)
    this.log('read-receipt', `${it.sender} in ${it.chatTitle}, up to ${msgId}`)
  }

  private onCollapse() {
    if (!this.visible) return
    // the wearer is holding the ring to speak to the glasses on purpose: their own voice is not the conversation resuming
    if (this.ui.k === 'listening') return
    // an in-progress send keeps going underneath; only the screen is hidden
    const t0 = this.lastWindowWall || this.clock.now()
    this.visible = false
    this.explicitOpen = false
    this.hud.collapse(this.frame())
    this.api.count('collapsed')
    void this.hud.writer.drained().then(() => {
      const last = this.hud.writer.stats[this.hud.writer.stats.length - 1]
      const ms = Math.max(0, this.clock.now() - t0) + (last ? 0 : 0)
      this.collapseMs.push(ms)
      if (this.collapseMs.length > 100) this.collapseMs.shift()
    })
    if (this.seenTimer) this.clock.clearTimeout(this.seenTimer)
    this.notify()
  }

  private onAfter() {
    const busy = this.ui.k === 'result' || this.ui.k === 'listening' || this.ui.k === 'transcript'
    if (busy && this.visible) {
      this.afterPending = true
      this.log('after', 'deferred: a send or a reply is in progress')
      return
    }
    this.afterPending = false
    const sum = this.queue.summary(this.clock.now())
    const ready = this.queue.ready(this.clock.now())
    const away = this.audit.filter((a) => a.kind === 'away-note' && a.t >= this.clock.now() - 3_600_000).length
    if (sum.total === 0) {
      this.log('after', 'nothing held')
      return
    }
    const ordered = ready.map((i) => i.id)
    const first = ready[0] ?? null
    this.ui = {
      k: 'after', ids: ordered, pos: 0, idx: 0, opts: first ? this.optionsFor(first) : [], shown: first ? this.shownView(first) : null,
      total: sum.total, needYou: sum.needYou, touched: false,
    }
    this.visible = true
    this.log('after', `${sum.total} messages, ${sum.needYou} need you${away ? `, ${away} away note sent` : ''}`)
    this.render()
    if (first) this.armSeenAfter(first)
  }
  private armSeenAfter(it: HeldItem) {
    if (this.seenTimer) this.clock.clearTimeout(this.seenTimer)
    this.seenTimer = this.clock.setTimeout(() => {
      if (this.visible && this.ui.k === 'after' && this.ui.ids[this.ui.pos] === it.id) this.markSeen(it)
    }, SEEN_DWELL_MS)
  }

  // ---------------------------------------------------------------- rendering

  private screen(): Screen {
    const now = this.clock.now()
    if (this.wearing === false) return { mode: 'off' }
    const held = this.queue.waiting(now)
    if (!this.visible) return held > 0 || this.engine.phase !== 'IDLE' ? { mode: 'quiet', held } : { mode: 'empty' }
    const u = this.ui
    switch (u.k) {
      case 'card': {
        const it = this.queue.items.find((i) => i.id === u.itemId)
        if (!it) return { mode: 'quiet', held }
        const o = u.opts[u.idx] ?? u.opts[0]
        const cv = this.cardView(it)
        if (u.override) { cv.text = u.override.text; cv.sender = u.override.sender }
        return { mode: 'card', card: cv, reply: o?.text ?? '', source: o?.source ?? 'quick', index: u.idx, total: u.opts.length, held, ...(u.notice ? { notice: u.notice } : {}) }
      }
      case 'after': {
        const it = this.queue.items.find((i) => i.id === u.ids[u.pos]) ?? null
        const o = u.opts[u.idx] ?? u.opts[0]
        return { mode: 'after', total: u.total, needYou: u.needYou, card: it ? this.cardView(it) : null, reply: o?.text ?? '', source: o?.source ?? 'quick', index: u.idx, total2: u.opts.length, position: u.pos + 1, of: u.ids.length }
      }
      case 'listening': {
        return { mode: 'listening', transcript: u.transcript, secondsLeft: Math.max(0, Math.round((SPOKEN_MAX_MS - (u.samples / 16_000) * 1000) / 1000)) }
      }
      case 'transcript':
        return { mode: 'transcript', chat: u.target.chatTitle, text: u.text, clipped: u.clipped }
      case 'result':
        return u.screen
      default:
        return held > 0 ? { mode: 'quiet', held } : { mode: 'empty' }
    }
  }

  private statusOverride(): string | undefined {
    if (this.micMode === 'timer') return `${heldLine(this.queue.waiting(this.clock.now()))}   mic off, timer ${this.settings.value.timerFallbackMin} min`
    if (!this.settings.value.holding) return '//  holding off'
    return undefined
  }

  frame(): Frame {
    const s = this.screen()
    const status = this.statusOverride()
    return renderFrame(s, { ...(this.pip && this.wearing !== false ? { pip: this.pip } : {}), ...(status ? { status } : {}) })
  }

  private render() {
    this.hud.show(this.frame())
    this.notify()
  }

  // ---------------------------------------------------------------- gestures

  private inConversation(): boolean {
    const p = this.engine.phase
    return p === 'TALKING' || p === 'PAUSE'
  }

  handle(e: HubEvent) {
    if (e.kind === 'audio') { this.onAudio(e); return }
    const lc = this.lifecycle.next(e)
    if (lc === 'background') { void this.onBackground(); return }
    if (lc === 'resume') { this.render(); return }
    if (lc === 'exit') { this.onExit(); return }
    if (lc === 'overlay-open' || lc === 'overlay-close') return
    if (e.kind === 'menu') { this.onMenu(e.itemId); return }

    if ((e.kind === 'tap' || e.kind === 'double' || e.kind === 'hold-start' || e.kind === 'hold-end') && this.settings.value.ringOnlyWhileTalking && this.inConversation()) {
      // a thumb on a ring is invisible, a hand on your glasses is not. Known temple sources are ignored.
      if (e.source === EVENT_SOURCE.glassesRight || e.source === EVENT_SOURCE.glassesLeft) {
        this.log('ignored', `${e.kind} from the glasses while talking (ring only)`)
        return
      }
    }
    if (this.wearing === false) return

    switch (e.kind) {
      case 'tap': this.onTap(); break
      case 'double': this.onDouble(); break
      case 'swipe-down': this.onSwipe(1); break
      case 'swipe-up': this.onSwipe(-1); break
      case 'hold-start': this.onHoldStart(); break
      case 'hold-end': void this.onHoldEnd(); break
    }
  }

  private onTap() {
    const u = this.ui
    if (!this.visible) {
      // explicit peek: the wearer asked, so the newest held card opens
      const it = this.pickNext()
      if (it) this.openItem(it, true)
      else if (this.flow.state.s === 'unknown' || this.flow.state.s === 'failed') this.flow.reset()
      return
    }
    switch (u.k) {
      case 'card': {
        const it = this.queue.items.find((i) => i.id === u.itemId)
        if (!it) return
        if (u.notice) {
          // "Changed ... Review." needs a deliberate second tap: the first only acknowledges what changed
          const { notice: _n, ...rest } = u
          this.ui = { ...rest, touched: true }
          this.render()
          return
        }
        const text = (u.opts[u.idx] ?? u.opts[0])?.text
        if (!text) return
        void this.startSend({ itemId: it.id, chatId: it.chatId, chatTitle: it.chatTitle, msgId: u.override?.msgId ?? it.msgId, shown: u.shown }, text)
        break
      }
      case 'after': {
        const it = this.queue.items.find((i) => i.id === u.ids[u.pos])
        if (!it) return
        const text = (u.opts[u.idx] ?? u.opts[0])?.text
        if (!text) return
        void this.startSend({ itemId: it.id, chatId: it.chatId, chatTitle: it.chatTitle, msgId: it.msgId, shown: this.shownView(it) }, text)
        break
      }
      case 'transcript':
        void this.startSend(u.target, u.text)
        break
      case 'result':
        this.dismissResult()
        break
      case 'listening':
        if (u.transcript) this.ui = { k: 'transcript', text: u.transcript, clipped: false, target: u.target ?? { itemId: null, chatId: '', chatTitle: '', msgId: 0, shown: { chatId: '', msgId: 0, lastMsgIdInChat: 0, editDate: null, deleted: false } } }
        this.render()
        break
      default:
        break
    }
  }

  private async startSend(target: { itemId: string | null; chatId: string; chatTitle: string; msgId: number; shown: ChatView }, text: string) {
    const card = await makeCard({ itemId: target.itemId ?? 'spoken', chatId: target.chatId, chatTitle: target.chatTitle, msgId: target.msgId, draft: text, shown: target.shown })
    if (this.flow.begin(card)) this.log('undo', `sending to ${target.chatTitle} in 4 s: ${text}`)
  }

  private onDouble() {
    const fs = this.flow.state
    if (fs.s === 'undo') { this.flow.cancel(); return }
    if (fs.s === 'sent' && (this.ui.k === 'result' || !this.visible)) { void this.flow.retract(); return }
    const u = this.ui
    if (this.visible && (u.k === 'card' || u.k === 'after')) {
      if (u.k === 'card') {
        // leave it held: it comes back after a while
        this.snooze.set(u.itemId, this.clock.now() + SNOOZE_MS)
        this.log('later', u.itemId)
        this.visible = false
        this.ui = { k: 'none' }
        this.engine = control(this.engine, { type: 'card-done' }, this.audioMs).state
        this.syncWaiting()
        this.render()
      } else {
        this.visible = false
        this.ui = { k: 'none' }
        this.engine = control(this.engine, { type: 'drain' }, this.audioMs).state
        this.render()
      }
      return
    }
    if (this.visible && (u.k === 'listening' || u.k === 'transcript' || u.k === 'result')) {
      this.visible = false
      this.ui = { k: 'none' }
      this.render()
      return
    }
    if (this.engine.phase === 'IDLE' && !this.visible) {
      // first page: the system exit dialog, as the platform requires
      void this.bridge.shutDown(1)
    }
  }

  private onSwipe(dir: 1 | -1) {
    const u = this.ui
    if (!this.visible) {
      return
    }
    if (u.k === 'card') {
      const n = u.opts.length
      if (!n) return
      this.ui = { ...u, idx: (u.idx + dir + n) % n, touched: true }
      this.render()
    } else if (u.k === 'after') {
      // swipe moves between replies on a card; next card is the next swipe past the last reply
      const n = u.opts.length
      if (n && u.idx + dir >= 0 && u.idx + dir < n) this.ui = { ...u, idx: u.idx + dir, touched: true }
      else {
        const pos = Math.min(Math.max(0, u.pos + dir), Math.max(0, u.ids.length - 1))
        const it = this.queue.items.find((i) => i.id === u.ids[pos])
        this.ui = { ...u, pos, idx: 0, opts: it ? this.optionsFor(it) : [], shown: it ? this.shownView(it) : null, touched: true }
        if (it) this.armSeenAfter(it)
      }
      this.render()
    }
  }

  // ---------------------------------------------------------------- spoken reply and commands

  private onHoldStart() {
    if (this.flow.state.s === 'undo') return
    let target = null as null | { itemId: string | null; chatId: string; chatTitle: string; msgId: number; shown: ChatView }
    const u = this.ui
    if (this.visible && u.k === 'card') {
      const it = this.queue.items.find((i) => i.id === u.itemId)
      if (it) target = { itemId: it.id, chatId: it.chatId, chatTitle: it.chatTitle, msgId: u.override?.msgId ?? it.msgId, shown: u.shown }
    } else if (this.visible && u.k === 'after') {
      const it = this.queue.items.find((i) => i.id === u.ids[u.pos])
      if (it) target = { itemId: it.id, chatId: it.chatId, chatTitle: it.chatTitle, msgId: it.msgId, shown: this.shownView(it) }
    }
    this.ui = { k: 'listening', frames: [], samples: 0, target, transcript: null }
    this.visible = true
    this.log('listening', target ? `reply to ${target.chatTitle}` : 'command')
    this.render()
  }

  private async onHoldEnd() {
    const u = this.ui
    if (u.k !== 'listening') return
    const total = u.samples
    if (total < 16_000 * 0.4) {
      this.visible = false
      this.ui = { k: 'none' }
      this.render()
      return
    }
    const pcm = new Int16Array(total)
    let o = 0
    for (const f of u.frames) { pcm.set(f, o); o += f.length }
    u.frames = []
    let text = ''
    try {
      text = (await this.api.stt({ pcm })).text.trim()
    } catch (err) {
      this.showResult({ mode: 'failed', detail: 'speech service unreachable' })
      this.log('stt', err instanceof Error ? err.message : 'error')
      return
    }
    if (!text) { this.visible = false; this.ui = { k: 'none' }; this.render(); return }
    if (!u.target) { this.runCommand(text); return }
    const clipped = text.length > SPOKEN_MAX_CHARS
    this.ui = { k: 'transcript', text: clipped ? text.slice(0, SPOKEN_MAX_CHARS) : text, clipped, target: u.target }
    this.log('stt', `heard ${text.length} characters`)
    this.render()
  }

  private runCommand(text: string) {
    const t = text.toLowerCase()
    if (/hold everything|hold all|quiet mode|stop showing/.test(t)) {
      this.engine = control(this.engine, { type: 'hold-everything', on: true }, this.audioMs).state
      this.log('command', 'hold everything')
      this.visible = false
      this.ui = { k: 'none' }
    } else if (/resume|release|stop holding|show me/.test(t)) {
      this.engine = control(this.engine, { type: 'hold-everything', on: false }, this.audioMs).state
      this.log('command', 'resume')
      this.visible = false
      this.ui = { k: 'none' }
    } else if (/who is waiting|what.?s waiting|who.?s waiting|anything waiting/.test(t)) {
      this.log('command', 'who is waiting')
      this.engine = control(this.engine, { type: 'drain' }, this.audioMs).state
      this.onAfter()
      if (this.ui.k !== 'after') this.showResult({ mode: 'empty' })
      return
    } else {
      this.showResult({ mode: 'failed', detail: `no command: ${text.slice(0, 60)}` })
      return
    }
    this.render()
  }

  // ---------------------------------------------------------------- send flow

  private onFlow(s: FlowState) {
    switch (s.s) {
      case 'undo':
        this.ui = { k: 'result', screen: { mode: 'undo', chat: s.card.chatTitle, text: s.card.draft, secondsLeft: Math.ceil((s.untilMs - this.clock.now()) / 1000) }, until: Number.POSITIVE_INFINITY }
        this.visible = true
        break
      case 'cancelled':
        this.log('undo', 'stopped, nothing was sent')
        this.restoreCardFor(s.card.itemId)
        return
      case 'sending':
        break
      case 'sent': {
        this.log('sent', `to ${s.card.chatTitle}, message ${s.sentId}`)
        this.api.count('sent')
        const it = this.queue.items.find((i) => i.id === s.card.itemId)
        if (it) {
          this.markSeen(it)
          this.queue.markHandled(it.id)
        }
        void this.tg.markRead(s.card.chatId, s.card.msgId).catch(() => undefined)
        this.queue.recordReply(s.card.chatId, this.clock.now())
        this.engine = control(this.engine, { type: 'card-done' }, this.audioMs).state
        this.syncWaiting()
        this.showResult({ mode: 'sent', chat: s.card.chatTitle, retractLeft: Math.ceil((s.retractUntilMs - this.clock.now()) / 1000) })
        return
      }
      case 'refused': {
        this.log('refused', `${s.reason}: ${s.detail}`)
        this.api.count('refused')
        this.reRenderAfterRefusal(s)
        return
      }
      case 'unknown':
        this.log('unknown', `send to ${s.card.chatTitle} has no confirmed outcome`)
        this.showResult({ mode: 'unknown' }, Number.POSITIVE_INFINITY)
        return
      case 'failed':
        this.log('failed', s.detail)
        this.showResult({ mode: 'failed', detail: s.detail.slice(0, 60) }, Number.POSITIVE_INFINITY)
        return
      case 'retracted':
        this.log('retracted', `message ${s.sentId} deleted for everyone`)
        this.api.count('retracted')
        this.showResult({ mode: 'retracted', chat: s.card.chatTitle })
        return
      case 'idle':
        return
    }
    this.render()
  }

  private reRenderAfterRefusal(s: Extract<FlowState, { s: 'refused' }>) {
    const now = this.clock.now()
    const item = this.queue.items.find((i) => i.id === s.card.itemId)
    // the refusal re-renders with what changed: the newest message in that chat, or the edited text
    let target: HeldItem | undefined = item
    if (s.reason === 'NEW_MESSAGE') target = this.queue.ready(now).filter((i) => i.chatId === s.card.chatId).sort((a, b) => b.lastAt - a.lastAt)[0] ?? item
    if (!target) { this.visible = false; this.ui = { k: 'none' }; this.render(); return }
    const who = s.reason === 'NEW_MESSAGE' ? target.lastSender : target.sender
    const override = s.reason === 'NEW_MESSAGE' ? { text: target.lastText, sender: target.lastSender, msgId: target.lastMsgId } : undefined
    const notice = s.reason === 'NEW_MESSAGE' ? `Changed: new message from ${who}. Review.` : s.reason === 'EDITED' ? 'Changed: message edited. Review.' : s.reason === 'DELETED' ? 'Changed: message deleted. Review.' : 'Changed: card out of date. Review.'
    const opts = override ? buildOptions({ messageText: override.text, draft: null, calendarEndHHMM: this.calendarEndLabel() }).options : this.optionsFor(target)
    const shown: ChatView = override ? { ...this.shownView(target), msgId: override.msgId } : this.shownView(target)
    const next: Ui = { k: 'card', itemId: target.id, opts, idx: 0, shown, notice, ...(override ? { override } : {}), since: now, touched: false }
    if (this.engine.inSpeech || this.engine.openCount > 0 || (!this.visible && this.engine.phase === 'TALKING')) {
      this.queuedUi = next
      this.visible = false
      this.ui = { k: 'none' }
      this.log('refused', 'the changed card waits for the next pause')
      this.render()
      return
    }
    this.ui = next
    this.visible = true
    this.render()
    this.armSeen(target)
  }

  private restoreCardFor(itemId: string) {
    const it = this.queue.items.find((i) => i.id === itemId)
    if (it && !it.handled) {
      this.ui = { k: 'card', itemId: it.id, opts: this.optionsFor(it), idx: 0, shown: this.shownView(it), since: this.clock.now(), touched: false }
      this.visible = true
    } else { this.visible = false; this.ui = { k: 'none' } }
    this.render()
  }

  private showResult(screen: Screen, ms: number = RESULT_MS) {
    // never put a confirmation in the wearer's eye while a conversation is going; keep it for the next pause
    if (!this.visible && this.inConversation() && (screen.mode === 'sent' || screen.mode === 'retracted')) {
      this.pendingResult = screen
      this.render()
      return
    }
    this.ui = { k: 'result', screen, until: this.clock.now() + ms }
    this.visible = true
    if (this.resultTimer) this.clock.clearTimeout(this.resultTimer)
    if (Number.isFinite(ms)) this.resultTimer = this.clock.setTimeout(() => this.dismissResult(), ms)
    this.render()
  }
  private dismissResult() {
    if (this.ui.k !== 'result') return
    const fs = this.flow.state.s
    if (fs === 'unknown' || fs === 'failed') this.flow.reset()
    this.ui = { k: 'none' }
    this.visible = false
    this.render()
    if (this.afterPending && this.engine.phase === 'AFTER') this.onAfter()
  }

  // ---------------------------------------------------------------- menu

  private onMenu(id: number) {
    const s = this.settings.value
    const target = this.ui.k === 'card' ? this.queue.items.find((i) => i.id === (this.ui as { itemId: string }).itemId) : this.pickNext()
    switch (id) {
      case 1:
        if (target) {
          this.queue.cfg.mutedUntil[target.chatId] = this.clock.now() + 3_600_000
          this.log('menu', `muted ${target.chatTitle} for 1 h`)
          this.visible = false; this.ui = { k: 'none' }
          this.engine = control(this.engine, { type: 'card-done' }, this.audioMs).state
          this.syncWaiting()
        }
        break
      case 2:
        if (target) {
          const chats = s.chats.some((c) => c.id === target.chatId)
            ? s.chats.map((c) => (c.id === target.chatId ? { ...c, alwaysThrough: true } : c))
            : [...s.chats, { id: target.chatId, title: target.chatTitle, selected: true, isDirect: false, live: false, awayAllowed: false, alwaysThrough: true }]
          this.settings.update({ chats })
          this.log('menu', `${target.chatTitle} always gets through`)
        }
        break
      case 3:
        if (target) {
          this.markSeen(target)
          this.queue.markHandled(target.id)
          this.log('menu', `marked ${target.chatTitle} read`)
          this.visible = false; this.ui = { k: 'none' }
          this.engine = control(this.engine, { type: 'card-done' }, this.audioMs).state
          this.syncWaiting()
        }
        break
      case 4: this.settings.update({ holding: !s.holding }); this.log('menu', `holding ${!s.holding ? 'on' : 'off'}`); break
      case 5: this.settings.update({ awayNoteEnabled: !s.awayNoteEnabled }); this.log('menu', `away note ${!s.awayNoteEnabled ? 'on' : 'off'}`); break
      case 6: this.settings.update({ ringOnlyWhileTalking: !s.ringOnlyWhileTalking }); this.log('menu', `ring only ${!s.ringOnlyWhileTalking ? 'on' : 'off'}`); break
      default: break
    }
    this.render()
  }

  // ---------------------------------------------------------------- device, background, timers

  private onDevice(isWearing: boolean | null) {
    this.wearing = isWearing
    this.log('device', isWearing === false ? 'glasses taken off: nothing is rendered, the queue is kept' : 'glasses on')
    this.render()
  }

  private async onBackground() {
    await this.postSnapshot()
    await this.settings.flush()
  }
  private onExit() {
    void this.postSnapshot()
    void this.settings.flush()
    void this.bridge.audioControl(false, 'glasses')
  }

  private async postSnapshot() {
    const s = this.settings.value
    if (!s.bindingCode) return
    const now = this.clock.now()
    const ready = this.queue.ready(now)
    const sum = this.queue.summary(now)
    const snap: Snapshot = {
      held: sum.total,
      needYou: sum.needYou,
      items: ready.slice(0, 5).map((i) => ({ name: i.sender, preview: i.text.slice(0, 40), waitingMin: Math.round((now - i.firstAt) / 60_000) })),
      at: now,
    }
    await this.api.snapshot({ binding: s.bindingCode, snap, previews: s.showPreviewsOnDashboard })
  }

  private scheduleTick() {
    if (this.tickTimer) this.clock.clearTimeout(this.tickTimer)
    const busy = this.ui.k === 'result' || this.ui.k === 'listening'
    this.tickTimer = this.clock.setTimeout(() => { this.tick(); this.scheduleTick() }, busy ? 250 : 4000)
  }

  /** Public so tests can step time deterministically. */
  tick() {
    const now = this.clock.now()
    const fs = this.flow.state
    if (this.ui.k === 'result' && fs.s === 'undo') {
      this.ui = { k: 'result', screen: { mode: 'undo', chat: fs.card.chatTitle, text: fs.card.draft, secondsLeft: Math.max(0, Math.ceil((fs.untilMs - now) / 1000)) }, until: Number.POSITIVE_INFINITY }
      if (this.visible) this.render()
    } else if (this.ui.k === 'listening' && this.visible) this.render()
    if (this.micMode === 'timer' && this.settings.value.holding && now - this.timerLast >= this.settings.value.timerFallbackMin * 60_000) {
      this.timerLast = now
      const it = this.pickNext()
      if (it) this.openItem(it, false)
    }
    this.checkAwayNotes()
    void this.checkCalendar()
  }

  private lastCal = 0
  private async checkCalendar() {
    const url = this.settings.value.calendarUrl
    const now = this.clock.now()
    if (!url || now - this.lastCal < 5 * 60_000) return
    this.lastCal = now
    try {
      const r = await this.api.calendar(url)
      this.calendarEnd = r.active ? r.endsAt : null
      this.engine = control(this.engine, { type: 'calendar', active: r.active }, this.audioMs).state
      this.log('calendar', r.active ? `event active${r.title ? `: ${r.title}` : ''}` : 'no event now')
      this.syncWaiting()
    } catch { /* calendar is optional */ }
  }

  /** The unattended loop: opt in per chat, once per chat per conversation, five a day, always on the audit log. */
  private checkAwayNotes() {
    const s = this.settings.value
    if (!s.awayNoteEnabled || !(this.engine.phase === 'TALKING' || this.engine.phase === 'PAUSE')) return
    const now = this.clock.now()
    const today = new Date(now).toISOString().slice(0, 10)
    const sentToday = this.audit.filter((a) => a.kind === 'away-note' && new Date(a.t).toISOString().slice(0, 10) === today).length
    if (sentToday >= AWAY_PER_DAY) return
    for (const it of this.queue.ready(now)) {
      const chat = s.chats.find((c) => c.id === it.chatId)
      if (!chat?.awayAllowed || this.awaySent.has(it.chatId)) continue
      if (now - it.firstAt < s.awayAfterMin * 60_000) continue
      this.awaySent.add(it.chatId)
      const end = this.calendarEndLabel()
      const text = end ? `In a meeting until ${end}. I will reply after.` : AWAY_TEXT
      void this.tg.send({ chatId: it.chatId, text, replyTo: it.msgId, randomId: `away-${it.chatId}-${now}` }).then(
        (r) => this.log('away-note', `to ${it.chatTitle}, message ${r.id}`),
        (e) => this.log('away-note-failed', e instanceof Error ? e.message : 'error'),
      )
      return
    }
  }

  // ---------------------------------------------------------------- state, audit, view

  private exportState() {
    return {
      queue: this.queue.snapshot(),
      engine: { ...this.engine, lastVoiceMs: this.engine.lastVoiceMs },
      ui: this.ui.k === 'card' ? { k: 'card', itemId: this.ui.itemId, idx: this.ui.idx } : { k: 'none' },
      visible: this.visible,
      chatTip: Object.fromEntries(this.chatTip),
      awaySent: [...this.awaySent],
      audioMs: this.audioMs,
    }
  }
  private restoreState(saved: Record<string, unknown>) {
    const s = saved as { queue?: Parameters<HoldQueue['restore']>[0]; engine?: EngineState; ui?: { k: string; itemId?: string; idx?: number }; visible?: boolean; chatTip?: Record<string, number>; awaySent?: string[]; audioMs?: number }
    this.queue.restore(s.queue)
    if (s.engine) this.engine = { ...initialState(), ...s.engine }
    for (const [k, v] of Object.entries(s.chatTip ?? {})) this.chatTip.set(k, v)
    this.awaySent = new Set(s.awaySent ?? [])
    this.audioMs = s.audioMs ?? this.audioMs
    if (s.ui?.k === 'card' && s.ui.itemId && s.visible) {
      // restore the card the wearer was looking at, once, without re-showing one already handled
      const it = this.queue.items.find((i) => i.id === s.ui!.itemId)
      if (it && !it.handled) {
        this.ui = { k: 'card', itemId: it.id, opts: this.optionsFor(it), idx: s.ui.idx ?? 0, shown: this.shownView(it), since: this.clock.now(), touched: true }
        this.visible = true
      }
    }
    this.log('restore', 'state restored after background migration')
    this.render()
  }

  log(kind: string, detail: string) {
    const rec = { t: this.clock.now(), kind, detail }
    this.d.onLog?.(rec)
    this.audit.push(rec)
    if (this.audit.length > 400) this.audit.shift()
    this.notify()
  }

  subscribe(cb: (v: ControllerView) => void) { this.subs.add(cb); return () => this.subs.delete(cb) }
  private notify() { if (!this.subs.size) return; const v = this.view(); for (const cb of this.subs) cb(v) }

  view(): ControllerView {
    const now = this.clock.now()
    return {
      frame: this.hud.current(),
      mode: this.visible ? this.ui.k : 'quiet',
      visible: this.visible,
      engine: {
        phase: this.engine.phase, floorDb: this.engine.floorDb, lullThresholdMs: this.engine.lullThresholdMs, inSpeech: this.engine.inSpeech,
        waiting: this.engine.waiting, armed: this.engine.armedByCalendar || this.engine.armedByVoice, pauseOrigin: this.engine.pauseOrigin,
      },
      nowMs: this.audioMs,
      segments: this.segments,
      marks: this.marks,
      queue: this.queue.ready(now),
      audit: this.audit.slice(-60),
      flow: this.flow.state.s,
      tg: this.tg.state(),
      mic: this.micMode,
      wearing: this.wearing,
      ringOnly: this.settings.value.ringOnlyWhileTalking,
      collapseMs: this.collapseMs,
      holding: this.settings.value.holding,
    }
  }
}
