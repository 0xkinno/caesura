export interface ChatView {
  chatId: string
  msgId: number
  lastMsgIdInChat: number
  editDate: number | null
  deleted: boolean
}

function toHex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** sha256 of the chat state on screen plus the draft text. Computed when a card is shown and again at send. */
export async function viewDigest(v: ChatView, draft: string): Promise<string> {
  const s = `${v.chatId}|${v.msgId}|${v.lastMsgIdInChat}|${v.editDate ?? 0}|${v.deleted ? 1 : 0}|${draft}`
  return toHex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))
}

export type SendCheck =
  | { ok: true }
  | { ok: false; reason: 'NEW_MESSAGE' | 'EDITED' | 'DELETED'; detail: string }

/** Three triggers, not one. Never throws; a malformed view is treated as a change. */
export function checkSend(shown: ChatView, now: ChatView | null | undefined): SendCheck {
  if (!now || typeof now !== 'object') return { ok: false, reason: 'DELETED', detail: 'Changed: chat state unavailable. Review.' }
  if (now.deleted) return { ok: false, reason: 'DELETED', detail: 'Changed: the message was deleted. Review.' }
  if ((now.editDate ?? 0) !== (shown.editDate ?? 0)) return { ok: false, reason: 'EDITED', detail: 'Changed: the message was edited. Review.' }
  if (!(now.lastMsgIdInChat <= shown.lastMsgIdInChat)) return { ok: false, reason: 'NEW_MESSAGE', detail: 'Changed: a newer message arrived. Review.' }
  return { ok: true }
}
