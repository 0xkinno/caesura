import { getTextWidth, pxTruncate } from '@evenrealities/pretext'
import { IDS, CONTAINER_NAMES, SCREEN_W, type ContainerSpec } from '../bridge/types'

/** One line is 27 px. Everything is measured with the firmware font model before it is written. */
export const LINE_H = 27
/** A little under the full width so the firmware never has to wrap or clip. */
export const TEXT_W = 560

export const BRIGHTNESS = { dim: 1, normal: 4 } as const

export function baseContainers(): ContainerSpec[] {
  return [
    { id: IDS.pip, name: CONTAINER_NAMES.pip, x: 0, y: 0, w: SCREEN_W, h: LINE_H, content: '', brightness: BRIGHTNESS.normal },
    { id: IDS.card, name: CONTAINER_NAMES.card, x: 0, y: LINE_H, w: SCREEN_W, h: 8 * LINE_H + 13, content: '', capture: true, brightness: BRIGHTNESS.normal },
    { id: IDS.status, name: CONTAINER_NAMES.status, x: 0, y: 256, w: SCREEN_W, h: 32, content: '', brightness: BRIGHTNESS.dim },
  ]
}

/** The firmware font has no emoji and silently skips what it lacks. Remove it first so measuring matches. */
export function clean(text: string): string {
  return text
    .replace(/[‘’‚‛]/g, "'")
    .replace(/[“”„‟]/g, '"')
    .replace(/[\u2013\u2014\u2015]/g, '-')
    .replace(/…/g, '...')
    .replace(/[\u{10000}-\u{10FFFF}]/gu, '')
    .replace(/[​-‏‪-‮⁠️]/g, '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

export function oneLine(text: string, px = TEXT_W): string {
  return pxTruncate(clean(text), px)
}

/** Greedy word wrap into at most `maxLines` lines, each fitting `px`. The last line ends with "..." if cut. */
export function wrapLines(text: string, maxLines: number, px = TEXT_W): string[] {
  const words = clean(text).split(' ').filter(Boolean)
  const lines: string[] = []
  let cur = ''
  let i = 0
  for (; i < words.length; i++) {
    const w = words[i] as string
    const cand = cur ? `${cur} ${w}` : w
    if (getTextWidth(cand) <= px) {
      cur = cand
      continue
    }
    if (!cur) {
      // one word wider than a line: cut it
      lines.push(pxTruncate(w, px))
      cur = ''
      if (lines.length === maxLines) return finishCut(lines, words.slice(i + 1).length > 0, px)
      continue
    }
    lines.push(cur)
    cur = w
    if (lines.length === maxLines) {
      // out of room: the rest is cut
      lines[maxLines - 1] = pxTruncate(`${lines[maxLines - 1]} ${w} ${words.slice(i + 1).join(' ')}`.trim(), px)
      return lines
    }
  }
  if (cur) lines.push(cur)
  if (lines.length > maxLines) {
    const head = lines.slice(0, maxLines)
    head[maxLines - 1] = pxTruncate(lines.slice(maxLines - 1).join(' '), px)
    return head
  }
  return lines
}

function finishCut(lines: string[], more: boolean, px: number): string[] {
  if (more) lines[lines.length - 1] = pxTruncate(`${lines[lines.length - 1]}...`, px)
  return lines
}

export function widthOf(text: string): number {
  return getTextWidth(clean(text))
}
