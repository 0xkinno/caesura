import type { ChatView, Transport } from '@caesura/core'

export interface TgChat {
  id: string
  title: string
  isDirect: boolean
}
export interface TgMessage {
  chatId: string
  chatTitle: string
  msgId: number
  senderName: string
  senderKey: string
  text: string
  /** epoch ms */
  date: number
  isDirect: boolean
  mentionsMe: boolean
  replyToMine: boolean
  /** sent by the wearer from any device */
  out: boolean
}
export type TgState = 'disconnected' | 'connecting' | 'ready' | 'error'

/** The wearer's own Telegram account. Implements the send flow's transport so one object serves both. */
export interface TelegramAdapter extends Transport {
  readonly kind: 'account' | 'bot' | 'fake'
  state(): TgState
  onState(cb: (s: TgState, detail?: string) => void): () => void
  onMessage(cb: (m: TgMessage) => void): () => void
  onEdit(cb: (chatId: string, msgId: number, text: string, editDate: number) => void): () => void
  onDelete(cb: (chatId: string | null, msgIds: number[]) => void): () => void
  listChats(): Promise<TgChat[]>
  /** Only these chats are subscribed. Never every dialog. */
  watch(chatIds: string[]): void
  /** Read receipt. Called only for what the wearer actually saw or acted on. */
  markRead(chatId: string, maxId: number): Promise<void>
  me(): Promise<{ id: string; username: string | null; name: string }>
  disconnect(): Promise<void>
}

export type { ChatView }
