import type { OptionSource } from '@caesura/core'
import { clean, oneLine, widthOf, wrapLines, TEXT_W } from './layout'

/** The reply lines carry a prefix, so they wrap a little narrower than a plain line. */
const REPLY_W = TEXT_W - 22

export interface CardView {
  chatTitle: string
  sender: string
  text: string
  count: number
  ageMin: number
}

export type Screen =
  | { mode: 'quiet'; held: number }
  | { mode: 'empty' }
  | { mode: 'card'; card: CardView; reply: string; source: OptionSource; index: number; total: number; notice?: string; held: number; waiting?: boolean }
  | { mode: 'after'; total: number; needYou: number; card: CardView | null; reply: string; source: OptionSource; index: number; total2: number; position: number; of: number }
  | { mode: 'undo'; chat: string; text: string; secondsLeft: number }
  | { mode: 'sent'; chat: string; retractLeft: number }
  | { mode: 'retracted'; chat: string }
  | { mode: 'listening'; transcript: string | null; secondsLeft: number }
  | { mode: 'transcript'; chat: string; text: string; clipped: boolean }
  | { mode: 'unknown' }
  | { mode: 'failed'; detail: string }
  | { mode: 'off' }

export interface Overlay {
  /** One line break-through pip, shown in its own container at the top. */
  pip?: string
  /** Dim status line. When absent it is derived from the screen. */
  status?: string
}

export interface Frame {
  pip: string
  card: string
  status: string
}

export const HINT_FULL = 'tap send   swipe next reply   hold speak'
export const HINT_SHORT = 'tap send  swipe reply  hold speak'

function hint(): string {
  return widthOf(HINT_FULL) <= TEXT_W ? HINT_FULL : HINT_SHORT
}

export function heldLine(held: number): string {
  return held > 0 ? `//  ${held} held` : '//  nothing waiting'
}

function sourceLabel(s: OptionSource): string {
  return s === 'draft' ? 'draft' : s === 'quick' ? 'quick' : 'meeting'
}

function senderLine(c: CardView): string {
  const n = c.count > 1 ? `  x${c.count}` : ''
  const age = c.ageMin >= 1 ? `  ${Math.round(c.ageMin)}m` : ''
  return oneLine(`${c.sender}  /  ${c.chatTitle}${n}${age}`)
}

function cardLines(c: CardView, reply: string, source: OptionSource, index: number, total: number, notice?: string): string[] {
  const out: string[] = [senderLine(c)]
  out.push(...wrapLines(c.text, 2))
  const r = wrapLines(reply, 2, REPLY_W)
  out.push(`> ${r[0] ?? ''}`.replace(/\s+$/, ''))
  if (r[1]) out.push(`  ${r[1]}`)
  out.push(notice ? oneLine(notice) : `reply ${index + 1}/${total}  ${sourceLabel(source)}`)
  return out
}

/** Pure: a screen and an overlay become the three containers' text. Never more than 8 lines in the card. */
export function renderFrame(screen: Screen, overlay: Overlay = {}): Frame {
  const pip = overlay.pip ? oneLine(overlay.pip) : ''
  let card = ''
  let status = overlay.status ?? ''
  switch (screen.mode) {
    case 'off':
      return { pip: '', card: '', status: '' }
    case 'quiet':
      status = status || heldLine(screen.held)
      break
    case 'empty':
      status = status || heldLine(0)
      break
    case 'card': {
      const lines = cardLines(screen.card, screen.reply, screen.source, screen.index, screen.total, screen.notice)
      while (lines.length < 6) lines.push('')
      lines.push(hint())
      card = lines.join('\n')
      status = status || heldLine(Math.max(0, screen.held))
      break
    }
    case 'after': {
      const lines = [oneLine(`While you talked: ${screen.total} messages, ${screen.needYou} need you`)]
      if (screen.card) {
        lines.push(...cardLines(screen.card, screen.reply, screen.source, screen.index, screen.total2))
        lines.push(`${screen.position}/${screen.of}`)
      } else lines.push('Nothing needs a reply.')
      while (lines.length < 7) lines.push('')
      lines.push(screen.card ? hint() : 'double tap to close')
      card = lines.slice(0, 8).join('\n')
      status = status || heldLine(screen.total)
      break
    }
    case 'undo': {
      const dots = '. '.repeat(Math.max(0, screen.secondsLeft)).trim()
      const lines = [oneLine(`Sending in ${screen.secondsLeft}  ${dots}`), ...wrapLines(`to ${screen.chat}: ${screen.text}`, 3), '', '2x tap to stop']
      card = lines.join('\n')
      break
    }
    case 'sent':
      card = [oneLine(`Sent to ${screen.chat}.`), `2x tap within ${screen.retractLeft} s to retract`].join('\n')
      break
    case 'retracted':
      card = [oneLine(`Retracted in ${screen.chat}.`), 'Deleted for everyone. They may have seen a push.'].join('\n')
      break
    case 'listening': {
      const dots = '. '.repeat((screen.secondsLeft % 3) + 1).trim()
      const lines = screen.transcript ? ['Heard:', ...wrapLines(screen.transcript, 3), '', 'tap send   2x tap cancel'] : [`Say a short reply  ${dots}`, '', 'release to stop']
      card = lines.join('\n')
      break
    }
    case 'transcript':
      card = [oneLine(`To ${screen.chat}:`), ...wrapLines(screen.text, 3), screen.clipped ? 'cut at 160 characters' : '', '', 'tap send   2x tap cancel'].join('\n')
      break
    case 'unknown':
      card = ['Unknown: check Telegram', 'It may have been sent. It will not be retried.', '', 'tap to dismiss'].join('\n')
      break
    case 'failed':
      card = [oneLine(`Not sent: ${screen.detail}`), '', 'tap to dismiss'].join('\n')
      break
  }
  return { pip, card, status }
}

export function maxLines(frame: Frame): number {
  return frame.card ? frame.card.split('\n').length : 0
}

export { clean }
