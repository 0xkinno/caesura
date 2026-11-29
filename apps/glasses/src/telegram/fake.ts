import type { ChatView } from '@caesura/core'
import type { TelegramAdapter, TgChat, TgMessage, TgState } from './types'

interface FakeMsg { id: number; sender: string; senderKey: string; text: string; date: number; out: boolean; editDate: number | null; deleted: boolean }

/**
 * A scripted Telegram for the desk, for demos and for tests. It behaves like the account adapter at the
 * boundary: threaded sends return ids, edits and deletes change what getView reports, and faults can be switched on.
 */
export class FakeTelegram implements TelegramAdapter {
  readonly kind = 'fake' as const
  private st: TgState = 'ready'
  private stateCbs = new Set<(s: TgState, d?: string) => void>()
  private msgCbs = new Set<(m: TgMessage) => void>()
  private editCbs = new Set<(c: string, m: number, t: string, d: number) => void>()
  private delCbs = new Set<(c: string | null, ids: number[]) => void>()
  chats = new Map<string, { title: string; isDirect: boolean; msgs: FakeMsg[]; nextId: number }>()
  watched = new Set<string>()
  sent: { chatId: string; text: string; replyTo: number; randomId: string; id: number }[] = []
  /** every send call, including ones that never answered */
  attempts: { chatId: string; text: string; replyTo: number; randomId: string }[] = []
  revoked: { chatId: string; ids: number[] }[] = []
  reads: { chatId: string; maxId: number }[] = []
  /** faults */
  hangSends = false
  failSends: string | null = null
  sendDelayMs = 0
  now: () => number = () => Date.now()

  constructor(chats: { id: string; title: string; isDirect?: boolean }[] = [{ id: 'dispatch', title: 'Dispatch' }]) {
    for (const c of chats) this.chats.set(c.id, { title: c.title, isDirect: !!c.isDirect, msgs: [], nextId: 8800 })
    this.watched = new Set(chats.map((c) => c.id))
  }

  state() { return this.st }
  setState(s: TgState, detail?: string) { this.st = s; for (const cb of this.stateCbs) cb(s, detail) }
  onState(cb: (s: TgState, d?: string) => void) { this.stateCbs.add(cb); return () => this.stateCbs.delete(cb) }
  onMessage(cb: (m: TgMessage) => void) { this.msgCbs.add(cb); return () => this.msgCbs.delete(cb) }
  onEdit(cb: (c: string, m: number, t: string, d: number) => void) { this.editCbs.add(cb); return () => this.editCbs.delete(cb) }
  onDelete(cb: (c: string | null, ids: number[]) => void) { this.delCbs.add(cb); return () => this.delCbs.delete(cb) }
  async listChats(): Promise<TgChat[]> { return [...this.chats.entries()].map(([id, c]) => ({ id, title: c.title, isDirect: c.isDirect })) }
  watch(ids: string[]) { this.watched = new Set(ids) }
  async me() { return { id: '1', username: 'layla', name: 'Layla Haddad' } }
  async disconnect() { this.setState('disconnected') }
  async markRead(chatId: string, maxId: number) { this.reads.push({ chatId, maxId }) }

  /** A message arrives from someone else. */
  post(chatId: string, sender: string, text: string, opts: { mentionsMe?: boolean; replyToMine?: boolean; senderKey?: string } = {}): TgMessage {
    const c = this.chats.get(chatId)
    if (!c) throw new Error(`no chat ${chatId}`)
    const id = c.nextId++
    const date = this.now()
    c.msgs.push({ id, sender, senderKey: opts.senderKey ?? sender.toLowerCase(), text, date, out: false, editDate: null, deleted: false })
    const m: TgMessage = {
      chatId, chatTitle: c.title, msgId: id, senderName: sender, senderKey: opts.senderKey ?? sender.toLowerCase(), text, date,
      isDirect: c.isDirect, mentionsMe: !!opts.mentionsMe, replyToMine: !!opts.replyToMine, out: false,
    }
    if (this.watched.has(chatId)) for (const cb of this.msgCbs) cb(m)
    return m
  }
  edit(chatId: string, msgId: number, text: string) {
    const m = this.chats.get(chatId)?.msgs.find((x) => x.id === msgId)
    if (!m) return
    m.text = text
    m.editDate = Math.floor(this.now() / 1000)
    for (const cb of this.editCbs) cb(chatId, msgId, text, m.editDate)
  }
  delete(chatId: string, msgId: number) {
    const m = this.chats.get(chatId)?.msgs.find((x) => x.id === msgId)
    if (!m) return
    m.deleted = true
    for (const cb of this.delCbs) cb(chatId, [msgId])
  }

  async getView(chatId: string, msgId: number): Promise<ChatView> {
    const c = this.chats.get(chatId)
    const m = c?.msgs.find((x) => x.id === msgId)
    const live = c?.msgs.filter((x) => !x.deleted) ?? []
    return { chatId, msgId, lastMsgIdInChat: Math.max(msgId, ...live.map((x) => x.id), 0), editDate: m?.editDate ?? null, deleted: !m || m.deleted }
  }
  async send(a: { chatId: string; text: string; replyTo: number; randomId: string }) {
    this.attempts.push(a)
    if (this.sendDelayMs) await new Promise((r) => setTimeout(r, this.sendDelayMs))
    if (this.hangSends) return new Promise<{ id: number }>(() => {})
    if (this.failSends) throw new Error(this.failSends)
    const c = this.chats.get(a.chatId)
    if (!c) throw new Error('no chat')
    // idempotency: the same randomId never produces a second message
    const dup = this.sent.find((s) => s.randomId === a.randomId)
    if (dup) return { id: dup.id }
    const id = c.nextId++
    c.msgs.push({ id, sender: 'me', senderKey: 'me', text: a.text, date: this.now(), out: true, editDate: null, deleted: false })
    this.sent.push({ ...a, id })
    return { id }
  }
  async revoke(chatId: string, ids: number[]) {
    const c = this.chats.get(chatId)
    for (const id of ids) { const m = c?.msgs.find((x) => x.id === id); if (m) m.deleted = true }
    this.revoked.push({ chatId, ids })
  }
}
