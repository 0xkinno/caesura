import { TelegramClient } from 'telegram'
import { StringSession } from 'telegram/sessions'
import { NewMessage } from 'telegram/events'
import { EditedMessage } from 'telegram/events/EditedMessage'
import { DeletedMessage } from 'telegram/events/DeletedMessage'
import type { ChatView } from '@caesura/core'
import type { TelegramAdapter, TgChat, TgMessage, TgState } from './types'

/** The slice of GramJS the adapter uses, so the contract can be tested without a network. */
export interface GramLike {
  connect(): Promise<unknown>
  start(opts: { phoneNumber: () => Promise<string>; phoneCode: () => Promise<string>; password: () => Promise<string>; onError: (e: Error) => void | Promise<boolean> }): Promise<unknown>
  disconnect(): Promise<unknown>
  checkAuthorization?(): Promise<boolean>
  session: { save(): string }
  getMe(): Promise<any>
  getDialogs(opts: { limit?: number }): Promise<any[]>
  addEventHandler(cb: (e: any) => void | Promise<void>, builder: unknown): void
  sendMessage(entity: unknown, opts: { message: string; replyTo?: number }): Promise<any>
  deleteMessages(entity: unknown, ids: number[], opts: { revoke?: boolean }): Promise<unknown>
  markAsRead(entity: unknown, message?: number): Promise<unknown>
  getMessages(entity: unknown, opts: { ids?: number[]; limit?: number }): Promise<any[]>
}

export interface SessionStore {
  load(): Promise<string>
  save(session: string): Promise<void>
}

export interface LoginUi {
  ask(kind: 'phone' | 'code' | '2fa'): Promise<string>
  error(e: Error): void
}

export interface AccountOptions {
  apiId: number
  apiHash: string
  store: SessionStore
  ui: LoginUi
  /** For tests. Production builds a real TelegramClient. */
  factory?: (session: string) => GramLike
}

export function realFactory(apiId: number, apiHash: string): (session: string) => GramLike {
  return (saved) =>
    new TelegramClient(new StringSession(saved), apiId, apiHash, {
      // MTProto over WebSocket straight from the WebView to Telegram. No message server exists.
      connectionRetries: 5,
      useWSS: true,
      autoReconnect: true,
    }) as unknown as GramLike
}

const idStr = (v: unknown): string => (v === undefined || v === null ? '' : String(v))
const name = (e: any): string => {
  if (!e) return ''
  const full = [e.firstName, e.lastName].filter(Boolean).join(' ').trim()
  return full || e.title || e.username || idStr(e.id)
}

/**
 * The wearer's own Telegram account. Updates from chats the wearer did not select are dropped before their
 * text is read: Telegram pushes every update to a logged in client, so the filter is ours, and nothing from
 * a chat that is not selected is stored or looked at.
 */
export class AccountAdapter implements TelegramAdapter {
  readonly kind = 'account' as const
  private client: GramLike
  private st: TgState = 'disconnected'
  private watched = new Set<string>()
  private inputs = new Map<string, unknown>()
  private titles = new Map<string, TgChat>()
  private meId = ''
  private meUsername: string | null = null
  private stateCbs = new Set<(s: TgState, d?: string) => void>()
  private msgCbs = new Set<(m: TgMessage) => void>()
  private editCbs = new Set<(c: string, m: number, t: string, d: number) => void>()
  private delCbs = new Set<(c: string | null, ids: number[]) => void>()

  constructor(private readonly opts: AccountOptions) {
    const f = opts.factory ?? realFactory(opts.apiId, opts.apiHash)
    this.client = undefined as unknown as GramLike
    this.factory = f
  }
  private factory: (session: string) => GramLike

  state() { return this.st }
  private setState(s: TgState, d?: string) { this.st = s; for (const cb of this.stateCbs) cb(s, d) }
  onState(cb: (s: TgState, d?: string) => void) { this.stateCbs.add(cb); return () => this.stateCbs.delete(cb) }
  onMessage(cb: (m: TgMessage) => void) { this.msgCbs.add(cb); return () => this.msgCbs.delete(cb) }
  onEdit(cb: (c: string, m: number, t: string, d: number) => void) { this.editCbs.add(cb); return () => this.editCbs.delete(cb) }
  onDelete(cb: (c: string | null, ids: number[]) => void) { this.delCbs.add(cb); return () => this.delCbs.delete(cb) }
  watch(ids: string[]) { this.watched = new Set(ids) }

  /** Log in (phone, code, 2FA typed by the wearer) or resume from the saved session. Nothing goes to our server. */
  async connect(): Promise<void> {
    this.setState('connecting')
    const saved = await this.opts.store.load()
    this.client = this.factory(saved)
    try {
      await this.client.connect()
      await this.client.start({
        phoneNumber: () => this.opts.ui.ask('phone'),
        phoneCode: () => this.opts.ui.ask('code'),
        password: () => this.opts.ui.ask('2fa'),
        onError: (e) => { this.opts.ui.error(e) },
      })
      await this.opts.store.save(this.client.session.save())
      const me = await this.client.getMe()
      this.meId = idStr(me?.id)
      this.meUsername = me?.username ?? null
      this.attach()
      this.setState('ready')
    } catch (e) {
      this.setState('error', e instanceof Error ? e.message : String(e))
      throw e
    }
  }

  private attach() {
    this.client.addEventHandler((e) => this.onNew(e), new NewMessage({}))
    this.client.addEventHandler((e) => this.onEdited(e), new EditedMessage({}))
    this.client.addEventHandler((e) => this.onDeleted(e), new DeletedMessage({}))
  }

  private async onNew(event: any) {
    const m = event?.message
    if (!m) return
    const chatId = idStr(m.chatId ?? event.chatId)
    // not selected: dropped here, unread
    if (!this.watched.has(chatId)) return
    const out = !!m.out
    let senderName = 'Me'
    let senderKey = 'me'
    if (!out) {
      const s = await Promise.resolve(m.getSender?.()).catch(() => undefined)
      senderName = name(s)
      senderKey = String(s?.username ?? senderName).toLowerCase()
    }
    let replyToMine = false
    if (!out && m.replyToMsgId) {
      const rm = await Promise.resolve(m.getReplyMessage?.()).catch(() => undefined)
      replyToMine = !!rm?.out
    }
    const info = this.titles.get(chatId)
    const tg: TgMessage = {
      chatId,
      chatTitle: info?.title ?? name(await Promise.resolve(m.getChat?.()).catch(() => undefined)),
      msgId: Number(m.id),
      senderName,
      senderKey,
      text: String(m.message ?? ''),
      date: Number(m.date) * 1000,
      isDirect: info?.isDirect ?? !!m.isPrivate,
      mentionsMe: !!m.mentioned,
      replyToMine,
      out,
    }
    if (!tg.text) return // media only: nothing to hold or show
    for (const cb of this.msgCbs) cb(tg)
  }

  private async onEdited(event: any) {
    const m = event?.message
    if (!m) return
    const chatId = idStr(m.chatId ?? event.chatId)
    if (!this.watched.has(chatId)) return
    for (const cb of this.editCbs) cb(chatId, Number(m.id), String(m.message ?? ''), Number(m.editDate ?? Math.floor(Date.now() / 1000)))
  }

  private onDeleted(event: any) {
    const ids: number[] = (event?.deletedIds ?? []).map(Number)
    const chat = event?.chatId !== undefined ? idStr(event.chatId) : null
    if (chat && !this.watched.has(chat)) return
    for (const cb of this.delCbs) cb(chat, ids)
  }

  async listChats(): Promise<TgChat[]> {
    const dialogs = await this.client.getDialogs({ limit: 80 })
    const out: TgChat[] = []
    for (const d of dialogs) {
      const id = idStr(d.id)
      const c: TgChat = { id, title: String(d.title ?? name(d.entity)), isDirect: !!d.isUser }
      this.inputs.set(id, d.inputEntity ?? d.entity)
      this.titles.set(id, c)
      out.push(c)
    }
    return out
  }

  private async peer(chatId: string): Promise<unknown> {
    const hit = this.inputs.get(chatId)
    if (hit) return hit
    await this.listChats()
    const again = this.inputs.get(chatId)
    if (!again) throw new Error(`unknown chat ${chatId}`)
    return again
  }

  async me() {
    return { id: this.meId, username: this.meUsername, name: this.meUsername ?? this.meId }
  }

  /** Current state of the chat as Telegram reports it now, for the send binding. */
  async getView(chatId: string, msgId: number): Promise<ChatView> {
    const peer = await this.peer(chatId)
    const [msgs, tip] = await Promise.all([this.client.getMessages(peer, { ids: [msgId] }), this.client.getMessages(peer, { limit: 1 })])
    const m = msgs?.[0]
    // a missing or empty message is a deleted one
    const gone = !m || m.className === 'MessageEmpty' || m.id === undefined
    return {
      chatId,
      msgId,
      lastMsgIdInChat: Math.max(msgId, Number(tip?.[0]?.id ?? 0)),
      editDate: gone ? null : m.editDate ? Number(m.editDate) : null,
      deleted: gone,
    }
  }

  async send(a: { chatId: string; text: string; replyTo: number; randomId: string }): Promise<{ id: number }> {
    const peer = await this.peer(a.chatId)
    // replyTo 0 means a plain message (used by the setup page's test send)
    const sent = await this.client.sendMessage(peer, a.replyTo ? { message: a.text, replyTo: a.replyTo } : { message: a.text })
    return { id: Number(sent.id) }
  }

  async revoke(chatId: string, ids: number[]): Promise<void> {
    await this.client.deleteMessages(await this.peer(chatId), ids, { revoke: true })
  }

  async markRead(chatId: string, maxId: number): Promise<void> {
    await this.client.markAsRead(await this.peer(chatId), maxId)
  }

  async disconnect(): Promise<void> {
    try { await this.client?.disconnect() } finally { this.setState('disconnected') }
  }
}
