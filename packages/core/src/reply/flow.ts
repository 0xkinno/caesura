import { checkSend, viewDigest, type ChatView } from './binding'

export const UNDO_MS = 4_000
export const SEND_TIMEOUT_MS = 10_000
export const RETRACT_MS = 60_000

export interface Clock {
  now(): number
  setTimeout(fn: () => void, ms: number): unknown
  clearTimeout(h: unknown): void
}
export const realClock: Clock = {
  now: () => Date.now(),
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
}

/** What the flow needs from Telegram. The glasses app implements this with the user's own account. */
export interface Transport {
  /** Current state of the chat as Telegram reports it right now. */
  getView(chatId: string, msgId: number): Promise<ChatView>
  /** Send as the wearer, threaded to replyTo. `randomId` makes one logical send idempotent. */
  send(a: { chatId: string; text: string; replyTo: number; randomId: string }): Promise<{ id: number }>
  /** Delete for everyone. */
  revoke(chatId: string, ids: number[]): Promise<void>
}

export interface Card {
  itemId: string
  chatId: string
  chatTitle: string
  msgId: number
  draft: string
  shown: ChatView
  digest: string
}

export type FlowState =
  | { s: 'idle' }
  | { s: 'undo'; card: Card; untilMs: number }
  | { s: 'sending'; card: Card }
  | { s: 'sent'; card: Card; sentId: number; retractUntilMs: number }
  | { s: 'unknown'; card: Card }
  | { s: 'refused'; card: Card; reason: 'NEW_MESSAGE' | 'EDITED' | 'DELETED' | 'DIGEST'; detail: string }
  | { s: 'cancelled'; card: Card }
  | { s: 'retracted'; card: Card; sentId: number }
  | { s: 'failed'; card: Card; detail: string }

export type AuditEntry =
  | { t: number; kind: 'undo-started'; itemId: string }
  | { t: number; kind: 'undo-cancelled'; itemId: string }
  | { t: number; kind: 'refused'; itemId: string; reason: string }
  | { t: number; kind: 'sent'; itemId: string; sentId: number }
  | { t: number; kind: 'unknown'; itemId: string }
  | { t: number; kind: 'retracted'; itemId: string; sentId: number }
  | { t: number; kind: 'failed'; itemId: string; detail: string }

export async function makeCard(a: {
  itemId: string
  chatId: string
  chatTitle: string
  msgId: number
  draft: string
  shown: ChatView
}): Promise<Card> {
  return { ...a, digest: await viewDigest(a.shown, a.draft) }
}

/**
 * One reply, from tap to Telegram. Order of every step is fixed:
 * local undo, re-read the chat, compare with what was on screen, send once, retract window.
 * A send whose outcome is not known is never retried by this code.
 */
export class SendFlow {
  state: FlowState = { s: 'idle' }
  readonly audit: AuditEntry[] = []
  private timer: unknown = null
  private seq = 0

  constructor(
    private readonly tx: Transport,
    private readonly clock: Clock = realClock,
    private readonly onChange: (s: FlowState) => void = () => {},
    private readonly newRandomId: () => string = () => `${Date.now()}${Math.floor(Math.random() * 1e9)}`,
  ) {}

  private set(s: FlowState) {
    this.state = s
    this.onChange(s)
  }
  private log(e: AuditEntry) {
    this.audit.push(e)
  }
  private clear() {
    if (this.timer !== null) this.clock.clearTimeout(this.timer)
    this.timer = null
  }

  /** Tap on a shown card: starts the 4 second local countdown. Nothing has left the phone. */
  begin(card: Card): boolean {
    if (this.state.s === 'undo' || this.state.s === 'sending') return false
    this.clear()
    const untilMs = this.clock.now() + UNDO_MS
    this.set({ s: 'undo', card, untilMs })
    this.log({ t: this.clock.now(), kind: 'undo-started', itemId: card.itemId })
    this.timer = this.clock.setTimeout(() => void this.fire(card), UNDO_MS)
    return true
  }

  /** Double tap during the countdown. */
  cancel(): boolean {
    if (this.state.s !== 'undo') return false
    const card = this.state.card
    this.clear()
    this.set({ s: 'cancelled', card })
    this.log({ t: this.clock.now(), kind: 'undo-cancelled', itemId: card.itemId })
    return true
  }

  private async fire(card: Card) {
    if (this.state.s !== 'undo') return
    this.timer = null
    const id = ++this.seq
    this.set({ s: 'sending', card })
    let now: ChatView
    try {
      now = await this.withTimeout(this.tx.getView(card.chatId, card.msgId))
    } catch {
      this.refuse(card, 'NEW_MESSAGE', 'Changed: chat state unavailable. Review.')
      return
    }
    const chk = checkSend(card.shown, now)
    if (!chk.ok) {
      this.refuse(card, chk.reason, chk.detail)
      return
    }
    const fresh = await viewDigest(now, card.draft)
    if (fresh !== card.digest) {
      this.refuse(card, 'DIGEST', 'Changed: this card is out of date. Review.')
      return
    }
    try {
      const res = await this.withTimeout(
        this.tx.send({ chatId: card.chatId, text: card.draft, replyTo: card.msgId, randomId: this.newRandomId() }),
      )
      if (id !== this.seq) return
      const retractUntilMs = this.clock.now() + RETRACT_MS
      this.set({ s: 'sent', card, sentId: res.id, retractUntilMs })
      this.log({ t: this.clock.now(), kind: 'sent', itemId: card.itemId, sentId: res.id })
    } catch (e) {
      if (e instanceof TimeoutError) {
        // Outcome unknown: the message may have been delivered. Never retried blindly.
        this.set({ s: 'unknown', card })
        this.log({ t: this.clock.now(), kind: 'unknown', itemId: card.itemId })
      } else {
        const detail = e instanceof Error ? e.message : String(e)
        this.set({ s: 'failed', card, detail })
        this.log({ t: this.clock.now(), kind: 'failed', itemId: card.itemId, detail })
      }
    }
  }

  private refuse(card: Card, reason: 'NEW_MESSAGE' | 'EDITED' | 'DELETED' | 'DIGEST', detail: string) {
    this.set({ s: 'refused', card, reason, detail })
    this.log({ t: this.clock.now(), kind: 'refused', itemId: card.itemId, reason })
  }

  /** Double tap within 60 s of a send: Telegram delete for everyone. The recipient may already have a push. */
  async retract(): Promise<boolean> {
    if (this.state.s !== 'sent') return false
    const st = this.state
    if (this.clock.now() > st.retractUntilMs) return false
    try {
      await this.withTimeout(this.tx.revoke(st.card.chatId, [st.sentId]))
    } catch {
      return false
    }
    this.set({ s: 'retracted', card: st.card, sentId: st.sentId })
    this.log({ t: this.clock.now(), kind: 'retracted', itemId: st.card.itemId, sentId: st.sentId })
    return true
  }

  reset() {
    this.clear()
    this.set({ s: 'idle' })
  }

  private withTimeout<T>(p: Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const h = this.clock.setTimeout(() => reject(new TimeoutError()), SEND_TIMEOUT_MS)
      p.then(
        (v) => {
          this.clock.clearTimeout(h)
          resolve(v)
        },
        (e) => {
          this.clock.clearTimeout(h)
          reject(e)
        },
      )
    })
  }
}

export class TimeoutError extends Error {
  constructor() {
    super('timeout')
    this.name = 'TimeoutError'
  }
}
