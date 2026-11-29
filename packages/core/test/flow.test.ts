import { describe, expect, it } from 'vitest'
import { RETRACT_MS, SEND_TIMEOUT_MS, SendFlow, UNDO_MS, makeCard, type ChatView, type Clock, type Transport } from '../src'

/** crypto.subtle resolves on a real macrotask, so yield to the event loop as well as microtasks. */
const settle = async () => { for (let i = 0; i < 3; i++) await new Promise((r) => setTimeout(r, 8)) }

class FakeClock implements Clock {
  t = 1_000_000
  private q: { at: number; fn: () => void; id: number }[] = []
  private n = 0
  now() { return this.t }
  setTimeout(fn: () => void, ms: number) { const id = ++this.n; this.q.push({ at: this.t + ms, fn, id }); return id }
  clearTimeout(h: unknown) { this.q = this.q.filter((x) => x.id !== h) }
  async advance(ms: number) {
    const end = this.t + ms
    for (;;) {
      const next = this.q.filter((x) => x.at <= end).sort((a, b) => a.at - b.at)[0]
      if (!next) break
      this.q = this.q.filter((x) => x !== next)
      this.t = next.at
      next.fn()
      await settle()
    }
    this.t = end
    await settle()
  }
}

const shown: ChatView = { chatId: 'dispatch', msgId: 10, lastMsgIdInChat: 10, editDate: null, deleted: false }
class FakeTx implements Transport {
  view: ChatView = { ...shown }
  sent: { text: string; replyTo: number; randomId: string }[] = []
  revoked: number[][] = []
  hang = false
  async getView() { return this.view }
  async send(a: { chatId: string; text: string; replyTo: number; randomId: string }) {
    this.sent.push(a)
    if (this.hang) return new Promise<{ id: number }>(() => {})
    return { id: 8812 }
  }
  async revoke(_c: string, ids: number[]) { this.revoked.push(ids) }
}
const card = () => makeCard({ itemId: 'h1', chatId: 'dispatch', chatTitle: 'Dispatch', msgId: 10, draft: 'Send it to gate 2', shown })

describe('send flow', () => {
  it('tap, 4 s undo, then one threaded send', async () => {
    const clk = new FakeClock(); const tx = new FakeTx(); const f = new SendFlow(tx, clk)
    expect(f.begin(await card())).toBe(true)
    expect(f.state.s).toBe('undo')
    await clk.advance(UNDO_MS - 1)
    expect(tx.sent).toHaveLength(0)
    await clk.advance(2)
    expect(tx.sent).toHaveLength(1)
    expect(tx.sent[0]).toMatchObject({ text: 'Send it to gate 2', replyTo: 10 })
    expect(f.state).toMatchObject({ s: 'sent', sentId: 8812 })
  })
  it('double tap during undo sends nothing', async () => {
    const clk = new FakeClock(); const tx = new FakeTx(); const f = new SendFlow(tx, clk)
    f.begin(await card()); await clk.advance(2000)
    expect(f.cancel()).toBe(true)
    await clk.advance(10_000)
    expect(tx.sent).toHaveLength(0)
    expect(f.state.s).toBe('cancelled')
  })
  it('row 1: a message that lands during the countdown refuses the send and nothing leaves', async () => {
    const clk = new FakeClock(); const tx = new FakeTx(); const f = new SendFlow(tx, clk)
    f.begin(await card()); await clk.advance(1000)
    tx.view = { ...shown, lastMsgIdInChat: 11 }
    await clk.advance(UNDO_MS)
    expect(tx.sent).toHaveLength(0)
    expect(f.state).toMatchObject({ s: 'refused', reason: 'NEW_MESSAGE' })
  })
  it('row 2: edit and delete during the countdown are refused', async () => {
    for (const [v, reason] of [[{ ...shown, editDate: 7 }, 'EDITED'], [{ ...shown, deleted: true }, 'DELETED']] as const) {
      const clk = new FakeClock(); const tx = new FakeTx(); tx.view = v
      const f = new SendFlow(tx, clk); f.begin(await card()); await clk.advance(UNDO_MS + 1)
      expect(tx.sent).toHaveLength(0)
      expect(f.state).toMatchObject({ s: 'refused', reason })
    }
  })
  it('row 11: a card made yesterday (stale digest) is refused', async () => {
    const clk = new FakeClock(); const tx = new FakeTx(); const f = new SendFlow(tx, clk)
    const c = await card()
    f.begin({ ...c, digest: 'f'.repeat(64) }); await clk.advance(UNDO_MS + 1)
    expect(tx.sent).toHaveLength(0)
    expect(f.state).toMatchObject({ s: 'refused', reason: 'DIGEST' })
  })
  it('row 3: a send that never answers becomes Unknown and is never retried', async () => {
    const clk = new FakeClock(); const tx = new FakeTx(); tx.hang = true; const f = new SendFlow(tx, clk)
    f.begin(await card()); await clk.advance(UNDO_MS + 1)
    await clk.advance(SEND_TIMEOUT_MS + 1)
    expect(f.state.s).toBe('unknown')
    await clk.advance(120_000)
    expect(tx.sent).toHaveLength(1) // exactly one attempt, ever
    expect(f.audit.at(-1)).toMatchObject({ kind: 'unknown' })
  })
  it('retract within 60 s deletes for everyone, after 60 s it does not', async () => {
    const clk = new FakeClock(); const tx = new FakeTx(); const f = new SendFlow(tx, clk)
    f.begin(await card()); await clk.advance(UNDO_MS + 1)
    await clk.advance(30_000)
    expect(await f.retract()).toBe(true)
    expect(tx.revoked).toEqual([[8812]])
    expect(f.state.s).toBe('retracted')
    const f2 = new SendFlow(new FakeTx(), clk); const tx2 = (f2 as unknown as { tx: FakeTx }).tx
    f2.begin(await card()); await clk.advance(UNDO_MS + 1); await clk.advance(RETRACT_MS + 1)
    expect(await f2.retract()).toBe(false)
    expect(tx2.revoked).toEqual([])
  })
  it('a second tap while sending does nothing', async () => {
    const clk = new FakeClock(); const tx = new FakeTx(); const f = new SendFlow(tx, clk)
    const c = await card()
    expect(f.begin(c)).toBe(true)
    expect(f.begin(c)).toBe(false)
  })
})
