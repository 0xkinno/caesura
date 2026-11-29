import type { ChatView } from '@caesura/core'
import type { TelegramAdapter, TgChat, TgMessage, TgState } from './types'

/**
 * A stable adapter for the controller to hold while the real account connects later (login happens on the plugin
 * page). Before an adapter is attached it reports disconnected and refuses to send.
 */
export class TelegramHub implements TelegramAdapter {
  readonly kind = 'account' as const
  private cur: TelegramAdapter | null = null
  private offs: (() => void)[] = []
  private stateCbs = new Set<(s: TgState, d?: string) => void>()
  private msgCbs = new Set<(m: TgMessage) => void>()
  private editCbs = new Set<(c: string, m: number, t: string, d: number) => void>()
  private delCbs = new Set<(c: string | null, ids: number[]) => void>()
  private watched: string[] = []

  attach(a: TelegramAdapter) {
    for (const o of this.offs.splice(0)) o()
    this.cur = a
    this.offs.push(
      a.onState((s, d) => { for (const cb of this.stateCbs) cb(s, d) }),
      a.onMessage((m) => { for (const cb of this.msgCbs) cb(m) }),
      a.onEdit((c, m, t, d) => { for (const cb of this.editCbs) cb(c, m, t, d) }),
      a.onDelete((c, ids) => { for (const cb of this.delCbs) cb(c, ids) }),
    )
    a.watch(this.watched)
    for (const cb of this.stateCbs) cb(a.state())
  }
  get adapter() { return this.cur }

  state(): TgState { return this.cur?.state() ?? 'disconnected' }
  onState(cb: (s: TgState, d?: string) => void) { this.stateCbs.add(cb); return () => this.stateCbs.delete(cb) }
  onMessage(cb: (m: TgMessage) => void) { this.msgCbs.add(cb); return () => this.msgCbs.delete(cb) }
  onEdit(cb: (c: string, m: number, t: string, d: number) => void) { this.editCbs.add(cb); return () => this.editCbs.delete(cb) }
  onDelete(cb: (c: string | null, ids: number[]) => void) { this.delCbs.add(cb); return () => this.delCbs.delete(cb) }
  watch(ids: string[]) { this.watched = ids; this.cur?.watch(ids) }

  /** A rejected promise, never a synchronous throw, so callers can treat "not connected" like any failed call. */
  private async need(): Promise<TelegramAdapter> {
    if (!this.cur) throw new Error('Telegram is not connected')
    return this.cur
  }
  listChats(): Promise<TgChat[]> { return this.cur ? this.cur.listChats() : Promise.resolve([]) }
  async me() { return (await this.need()).me() }
  async getView(chatId: string, msgId: number): Promise<ChatView> { return (await this.need()).getView(chatId, msgId) }
  async send(a: { chatId: string; text: string; replyTo: number; randomId: string }) { return (await this.need()).send(a) }
  async revoke(chatId: string, ids: number[]) { return (await this.need()).revoke(chatId, ids) }
  markRead(chatId: string, maxId: number) { return this.cur ? this.cur.markRead(chatId, maxId) : Promise.resolve() }
  async disconnect() { await this.cur?.disconnect() }
}
