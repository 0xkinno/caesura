import { describe, expect, it } from 'vitest'
import { getTextWidth } from '@evenrealities/pretext'
import { clean, oneLine, wrapLines, TEXT_W } from '../src/hud/layout'
import { renderFrame, HINT_FULL, HINT_SHORT, maxLines, type CardView } from '../src/hud/screens'
import { PacedWriter } from '../src/hud/writer'
import { TestBridge } from '../src/bridge/test-bridge'
import { baseContainers } from '../src/hud/layout'
import { validateEvenHubPageContainer, TextContainerProperty } from '@evenrealities/even_hub_sdk'

const card = (o: Partial<CardView> = {}): CardView => ({ chatTitle: 'Dispatch', sender: 'Omar', text: 'Truck 4 is at the wrong gate, can you check?', count: 1, ageMin: 0, ...o })

describe('layout against the firmware font model', () => {
  it('every line of every screen fits the width and the card never passes 8 lines', () => {
    const long = 'Please confirm the manifest for truck 4 and 5, the driver says the gate is closed and the customer is waiting at the depot with the paperwork '.repeat(3)
    const screens = [
      renderFrame({ mode: 'card', card: card({ text: long, sender: 'A very long sender name indeed', chatTitle: 'Dispatch operations group Dubai', count: 14, ageMin: 42 }), reply: long, source: 'draft', index: 0, total: 3, held: 9 }),
      renderFrame({ mode: 'after', total: 23, needYou: 2, card: card({ text: long }), reply: long, source: 'quick', index: 1, total2: 3, position: 1, of: 5 }),
      renderFrame({ mode: 'undo', chat: 'Dispatch operations group Dubai', text: long, secondsLeft: 4 }),
      renderFrame({ mode: 'listening', transcript: long, secondsLeft: 3 }),
      renderFrame({ mode: 'transcript', chat: 'Dispatch', text: long, clipped: true }),
    ]
    for (const f of screens) {
      expect(maxLines(f)).toBeLessThanOrEqual(8)
      for (const line of f.card.split('\n')) expect(getTextWidth(line)).toBeLessThanOrEqual(TEXT_W + 1)
    }
  })
  it('the gesture hint fits one line', () => {
    expect(getTextWidth(HINT_FULL)).toBeLessThanOrEqual(TEXT_W)
    expect(getTextWidth(HINT_SHORT)).toBeLessThanOrEqual(TEXT_W)
  })
  it('wrapLines cuts with an ellipsis and never exceeds the line budget', () => {
    const lines = wrapLines('word '.repeat(200), 2)
    expect(lines).toHaveLength(2)
    expect(lines[1]!.endsWith('...')).toBe(true)
    expect(wrapLines('', 2)).toEqual([])
    expect(wrapLines('short', 2)).toEqual(['short'])
  })
  it('a single word wider than a line is cut, not wrapped by the firmware', () => {
    const l = wrapLines('x'.repeat(300), 2)
    for (const x of l) expect(getTextWidth(x)).toBeLessThanOrEqual(TEXT_W + 1)
  })
  it('clean() removes emoji and zero-width marks, normalises quotes and dashes', () => {
    expect(clean('Hi \u{1F600} there “quote” — ok​')).toBe('Hi there "quote" - ok')
    expect(oneLine('x'.repeat(500)).endsWith('...')).toBe(true)
  })
  it('the quiet screen is one dim line and nothing else', () => {
    const f = renderFrame({ mode: 'quiet', held: 3 })
    expect(f).toEqual({ pip: '', card: '', status: '//  3 held' })
    expect(renderFrame({ mode: 'empty' }).status).toBe('//  nothing waiting')
    expect(renderFrame({ mode: 'off' })).toEqual({ pip: '', card: '', status: '' })
  })
  it('the page is valid for the SDK: one capture container, unique ids, names under 16 chars', () => {
    const cs = baseContainers()
    expect(cs.filter((c) => c.capture)).toHaveLength(1)
    expect(new Set(cs.map((c) => c.id)).size).toBe(cs.length)
    expect(cs.every((c) => c.name.length <= 16)).toBe(true)
    const v = validateEvenHubPageContainer({
      textObject: cs.map((c) => new TextContainerProperty({ xPosition: c.x, yPosition: c.y, width: c.w, height: c.h, containerID: c.id, containerName: c.name, content: c.content, isEventCapture: c.capture ? 1 : 0, textColor: c.brightness })),
      menuObject: { menuItems: [{ itemName: 'Mute this chat 1 h', itemID: 1 }] },
    })
    expect(v.valid).toBe(true)
    expect(cs.every((c) => c.x + c.w <= 576 && c.y + c.h <= 288)).toBe(true)
  })
})

describe('paced writer', () => {
  const mk = () => {
    const b = new TestBridge()
    let t = 0
    const slept: number[] = []
    const w = new PacedWriter(b, { minGapMs: 120, now: () => t, sleep: async (ms) => { slept.push(ms); t += ms } })
    w.register(1, 'pip'); w.register(2, 'card'); w.register(3, 'status')
    return { b, w, slept, tick: (ms: number) => { t += ms } }
  }
  it('writes only what changed and coalesces repeats', async () => {
    const { b, w } = mk()
    w.set(2, 'a'); w.set(2, 'b'); w.set(3, 'x'); w.set(3, 'x')
    await w.drained()
    expect(b.writes.map((x) => `${x.id}:${x.content}`)).toEqual(['2:b', '3:x'])
    w.set(2, 'b'); await w.drained()
    expect(b.writes).toHaveLength(2)
  })
  it('never writes faster than the pace', async () => {
    const { b, w, slept } = mk()
    w.set(1, 'a'); w.set(2, 'b'); w.set(3, 'c')
    await w.drained()
    expect(b.writes).toHaveLength(3)
    expect(slept.filter((s) => s > 0).length).toBeGreaterThanOrEqual(2)
  })
  it('a front write jumps the queue so a collapse is one write, not three', async () => {
    const { b, w } = mk()
    w.set(3, 'status'); w.set(1, 'pip'); w.front(2, '')
    w.set(2, 'card text')
    w.front(2, '')
    await w.drained()
    expect(b.writes[0]!.id).toBe(3) // the first write was already in flight when the others were queued
    const order = b.writes.map((x) => x.id)
    expect(order.indexOf(2)).toBeLessThan(order.indexOf(1))
  })
  it('a failed write is retried once and then waits for the next change instead of spinning', async () => {
    const { b, w } = mk()
    let calls = 0
    const real = b.setText.bind(b)
    b.setText = async (id, name, c) => { calls++; return b.failWrites ? false : real(id, name, c) }
    b.failWrites = true
    w.set(2, 'x')
    await w.drained()
    expect(calls).toBe(2) // the first try and exactly one retry
    b.failWrites = false
    w.set(2, 'x')
    await w.drained()
    expect(b.text.get(2)).toBe('x')
  })
})
