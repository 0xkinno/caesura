import { classify, score, type ScoreParts } from './priority'

export interface IncomingMessage {
  chatId: string
  chatTitle: string
  msgId: number
  sender: string
  senderKey: string
  text: string
  at: number
  isDirect: boolean
  mentionsMe: boolean
  replyToMine: boolean
}

export type BreakReason = 'vip' | 'word' | 'burst' | 'live-reply'

export interface HeldItem {
  id: string
  chatId: string
  chatTitle: string
  /** The message the card answers: the highest scored one in the merged group. */
  msgId: number
  sender: string
  senderKey: string
  text: string
  at: number
  firstAt: number
  lastAt: number
  count: number
  msgIds: number[]
  /** The newest message in the group, whatever its score. A refused send re-renders with this one. */
  lastMsgId: number
  lastText: string
  lastSender: string
  lastMsgIdInChat: number
  score: number
  parts: ScoreParts
  editedAt?: number
  deleted?: boolean
  kind: 'question' | 'request' | 'fyi'
  breakthrough?: BreakReason
  /** True once the text was on a card in front of the wearer. Read receipts follow this and only this. */
  seen: boolean
  handled: boolean
}

export interface HoldConfig {
  vips: string[]
  alwaysWords: string[]
  liveChats: string[]
  mutedUntil: Record<string, number>
  alwaysThroughChats: string[]
  mergeWindowMs: number
  burstCount: number
  burstWindowMs: number
  pipMinGapMs: number
}
export const DEFAULT_HOLD: HoldConfig = {
  vips: [],
  alwaysWords: ['urgent', 'call me'],
  liveChats: [],
  mutedUntil: {},
  alwaysThroughChats: [],
  mergeWindowMs: 2 * 60_000,
  burstCount: 3,
  burstWindowMs: 2 * 60_000,
  pipMinGapMs: 8_000,
}

export interface IngestResult {
  item: HeldItem | null
  /** Why this message may show a one-line pip while someone speaks. */
  breakthrough?: BreakReason
  /** Whether a pip may render right now (rate limited). */
  pipNow: boolean
  /** Break-through messages swallowed by the rate limit since the last pip. */
  pipSuppressed: number
  muted: boolean
}

interface Recent {
  chatId: string
  senderKey: string
  at: number
}

export interface QueueSnapshot {
  items: HeldItem[]
  recent: Recent[]
  lastReplyAt: Record<string, number>
  lastPipAt: number
  pipSuppressed: number
  seq: number
}

export class HoldQueue {
  items: HeldItem[] = []
  private recent: Recent[] = []
  private lastReplyAt: Record<string, number> = {}
  private lastPipAt = Number.NEGATIVE_INFINITY
  private pipSuppressed = 0
  private seq = 0
  cfg: HoldConfig

  constructor(cfg: Partial<HoldConfig> = {}) {
    // deep copy: the defaults hold arrays and an object that must never be shared between queues
    const base = JSON.parse(JSON.stringify(DEFAULT_HOLD)) as HoldConfig
    this.cfg = { ...base, ...cfg, mutedUntil: { ...base.mutedUntil, ...(cfg.mutedUntil ?? {}) } }
  }

  setConfig(cfg: Partial<HoldConfig>) {
    this.cfg = { ...this.cfg, ...cfg }
  }

  recordReply(chatId: string, at: number) {
    this.lastReplyAt[chatId] = at
  }

  private breakReason(m: IncomingMessage, now: number): BreakReason | undefined {
    const key = m.senderKey.toLowerCase()
    const display = m.sender.toLowerCase()
    if (this.cfg.vips.some((v) => v && (v.toLowerCase() === key || v.toLowerCase() === display))) return 'vip'
    if (this.cfg.alwaysThroughChats.includes(m.chatId)) return 'vip'
    const t = m.text.toLowerCase()
    if (this.cfg.alwaysWords.some((w) => w && t.includes(w.toLowerCase()))) return 'word'
    const burst = this.recent.filter(
      (r) => r.chatId === m.chatId && r.senderKey.toLowerCase() === key && now - r.at <= this.cfg.burstWindowMs,
    ).length
    if (burst >= this.cfg.burstCount) return 'burst'
    if (this.cfg.liveChats.includes(m.chatId) && m.replyToMine) return 'live-reply'
    return undefined
  }

  /** A Telegram message arrived from a selected chat. It is held. Nothing is shown and nothing is marked read. */
  ingest(m: IncomingMessage, now: number = m.at): IngestResult {
    const muted = (this.cfg.mutedUntil[m.chatId] ?? 0) > now
    this.recent.push({ chatId: m.chatId, senderKey: m.senderKey, at: now })
    this.recent = this.recent.filter((r) => now - r.at <= Math.max(this.cfg.burstWindowMs, 60_000))
    const reason = muted ? undefined : this.breakReason(m, now)

    const parts = score(
      { text: m.text, senderKey: m.senderKey, isDirect: m.isDirect, mentionsMe: m.mentionsMe, replyToMine: m.replyToMine, ageMs: 0 },
      { vips: this.cfg.vips, lastReplyAt: this.lastReplyAt, chatId: m.chatId, now },
    )

    const open = this.items.find(
      (i) => i.chatId === m.chatId && !i.handled && now - i.lastAt <= this.cfg.mergeWindowMs && !i.seen,
    )
    let item: HeldItem
    if (open) {
      open.count += 1
      open.msgIds = [...open.msgIds, m.msgId]
      open.lastAt = m.at
      open.lastMsgId = m.msgId
      open.lastText = m.text
      open.lastSender = m.sender
      open.lastMsgIdInChat = Math.max(open.lastMsgIdInChat, m.msgId)
      if (parts.total >= open.parts.total) {
        open.msgId = m.msgId
        open.sender = m.sender
        open.senderKey = m.senderKey
        open.text = m.text
        open.at = m.at
        open.parts = parts
        open.score = parts.total
        open.kind = classify(m.text)
        delete open.editedAt
      }
      if (reason && !open.breakthrough) open.breakthrough = reason
      item = open
    } else {
      item = {
        id: `h${++this.seq}`,
        chatId: m.chatId,
        chatTitle: m.chatTitle,
        msgId: m.msgId,
        sender: m.sender,
        senderKey: m.senderKey,
        text: m.text,
        at: m.at,
        firstAt: m.at,
        lastAt: m.at,
        count: 1,
        msgIds: [m.msgId],
        lastMsgId: m.msgId,
        lastText: m.text,
        lastSender: m.sender,
        lastMsgIdInChat: m.msgId,
        score: parts.total,
        parts,
        kind: classify(m.text),
        seen: false,
        handled: false,
      }
      if (reason) item.breakthrough = reason
      this.items.push(item)
    }

    let pipNow = false
    let suppressed = 0
    if (reason) {
      if (now - this.lastPipAt >= this.cfg.pipMinGapMs) {
        pipNow = true
        suppressed = this.pipSuppressed
        this.pipSuppressed = 0
        this.lastPipAt = now
      } else {
        this.pipSuppressed += 1
      }
    }
    const res: IngestResult = { item, pipNow, pipSuppressed: suppressed, muted }
    if (reason) res.breakthrough = reason
    return res
  }

  /** The chat moved on without a new message to hold (the wearer's own message, a service message). */
  noteChatTip(chatId: string, msgId: number) {
    for (const i of this.items) if (i.chatId === chatId && msgId > i.lastMsgIdInChat) i.lastMsgIdInChat = msgId
  }

  edit(chatId: string, msgId: number, text: string, editDate: number): HeldItem | null {
    const i = this.items.find((x) => x.chatId === chatId && x.msgIds.includes(msgId))
    if (!i) return null
    if (i.msgId === msgId) i.text = text
    if (i.lastMsgId === msgId) i.lastText = text
    i.editedAt = editDate
    return i
  }

  remove(chatId: string, msgId: number): HeldItem | null {
    const i = this.items.find((x) => x.chatId === chatId && x.msgIds.includes(msgId))
    if (!i) return null
    i.msgIds = i.msgIds.filter((m) => m !== msgId)
    i.count = Math.max(0, i.count - 1)
    if (i.msgId === msgId) i.deleted = true
    if (i.count === 0) i.handled = true
    return i
  }

  /** Items ready for a card, best first. Ties go to the one that has waited longest. */
  ready(now: number): HeldItem[] {
    return this.items
      .filter((i) => !i.handled && !i.deleted && (this.cfg.mutedUntil[i.chatId] ?? 0) <= now)
      .map((i) => ({ i, s: this.liveScore(i, now) }))
      .sort((a, b) => b.s - a.s || a.i.at - b.i.at)
      .map((x) => x.i)
  }

  private liveScore(i: HeldItem, now: number): number {
    const parts = score(
      { text: i.text, senderKey: i.senderKey, isDirect: i.parts.chat > 0, mentionsMe: i.parts.mention > 0, replyToMine: false, ageMs: now - i.at },
      { vips: this.cfg.vips, lastReplyAt: this.lastReplyAt, chatId: i.chatId, now },
    )
    // keep mention weight from the stored parts: mention flags are not stored separately
    const total = parts.total - parts.mention + i.parts.mention
    return Math.round(total * 10) / 10
  }

  waiting(now: number): number {
    return this.ready(now).length
  }

  next(now: number): HeldItem | null {
    return this.ready(now)[0] ?? null
  }

  markSeen(id: string) {
    const i = this.items.find((x) => x.id === id)
    if (i) i.seen = true
  }

  markHandled(id: string) {
    const i = this.items.find((x) => x.id === id)
    if (i) {
      i.handled = true
      i.seen = true
    }
  }

  /** The only message ids a read receipt may cover: ones that were on a card or acted on. */
  receiptCandidates(): { chatId: string; maxId: number }[] {
    const by = new Map<string, number>()
    for (const i of this.items) if (i.seen) by.set(i.chatId, Math.max(by.get(i.chatId) ?? 0, ...i.msgIds, i.msgId))
    return [...by.entries()].map(([chatId, maxId]) => ({ chatId, maxId }))
  }

  summary(now: number): { total: number; needYou: number } {
    const r = this.ready(now)
    const total = r.reduce((n, i) => n + i.count, 0)
    const needYou = r.filter((i) => i.parts.mention > 0 || i.parts.request > 0 || i.parts.urgency > 0 || !!i.breakthrough).length
    return { total, needYou }
  }

  snapshot(): QueueSnapshot {
    return JSON.parse(
      JSON.stringify({
        items: this.items,
        recent: this.recent,
        lastReplyAt: this.lastReplyAt,
        lastPipAt: Number.isFinite(this.lastPipAt) ? this.lastPipAt : null,
        pipSuppressed: this.pipSuppressed,
        seq: this.seq,
      }),
    ) as QueueSnapshot
  }

  restore(s: Partial<QueueSnapshot> | null | undefined) {
    if (!s) return
    this.items = Array.isArray(s.items) ? s.items : this.items
    this.recent = Array.isArray(s.recent) ? s.recent : this.recent
    this.lastReplyAt = s.lastReplyAt ?? this.lastReplyAt
    this.lastPipAt = typeof s.lastPipAt === 'number' ? s.lastPipAt : this.lastPipAt
    this.pipSuppressed = s.pipSuppressed ?? this.pipSuppressed
    this.seq = s.seq ?? this.seq
  }
}
