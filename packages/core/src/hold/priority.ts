/** Deterministic priority. Every part is shown in /desk; there is no hidden number. */
export interface PriorityInput {
  text: string
  senderKey: string
  isDirect: boolean
  mentionsMe: boolean
  replyToMine: boolean
  ageMs: number
}
export interface PriorityContext {
  vips: string[]
  /** Chats where the wearer replied recently (chatId -> epoch ms of the last reply). */
  lastReplyAt: Record<string, number>
  chatId: string
  now: number
}
export interface ScoreParts {
  sender: number
  chat: number
  mention: number
  request: number
  urgency: number
  recency: number
  total: number
}

export const WEIGHTS = {
  vip: 40,
  recentReply: 15,
  direct: 10,
  mention: 25,
  request: 10,
  urgency: 15,
  recencyMax: 10,
  recencyHorizonMs: 30 * 60_000,
  recentReplyWindowMs: 2 * 60 * 60_000,
} as const

const REQUEST_RE =
  /(\?|\b(please|pls|can you|could you|would you|need you|need to|kindly|confirm|approve|send me|review|check|call me|reply|let me know|are you)\b|؟|ممكن|مطلوب)/i
const URGENCY_RE =
  /\b(urgent|asap|immediately|right now|emergency|deadline|problem|wrong|stuck|blocked|late|delayed|critical|now)\b|عاجل|ضروري|الآن/i

export function isRequest(text: string): boolean {
  return REQUEST_RE.test(text)
}
export function isUrgent(text: string): boolean {
  return URGENCY_RE.test(text)
}

export function score(i: PriorityInput, c: PriorityContext): ScoreParts {
  const vip = c.vips.some((v) => v && i.senderKey.toLowerCase() === v.toLowerCase())
  const lr = c.lastReplyAt[c.chatId]
  const recentReply = lr !== undefined && c.now - lr <= WEIGHTS.recentReplyWindowMs
  const sender = (vip ? WEIGHTS.vip : 0) + (recentReply ? WEIGHTS.recentReply : 0)
  const chat = i.isDirect ? WEIGHTS.direct : 0
  const mention = i.mentionsMe || i.replyToMine ? WEIGHTS.mention : 0
  const request = isRequest(i.text) ? WEIGHTS.request : 0
  const urgency = isUrgent(i.text) ? WEIGHTS.urgency : 0
  const recency = Math.round(WEIGHTS.recencyMax * Math.max(0, 1 - i.ageMs / WEIGHTS.recencyHorizonMs) * 10) / 10
  const total = Math.round((sender + chat + mention + request + urgency + recency) * 10) / 10
  return { sender, chat, mention, request, urgency, recency, total }
}

export type MessageKind = 'question' | 'request' | 'fyi'
export function classify(text: string): MessageKind {
  if (/\?|؟/.test(text) || /\b(are you|can you|could you|do you|will you|is it ok|ok to|shall)\b/i.test(text)) return 'question'
  if (isRequest(text) || isUrgent(text)) return 'request'
  return 'fyi'
}
