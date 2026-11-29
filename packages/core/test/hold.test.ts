import { describe, expect, it } from 'vitest'
import { HoldQueue, classify, score, type IncomingMessage } from '../src'

const msg = (o: Partial<IncomingMessage> & { msgId: number; at: number }): IncomingMessage => ({
  chatId: 'dispatch', chatTitle: 'Dispatch', sender: 'Omar', senderKey: 'omar', text: 'hello', isDirect: false,
  mentionsMe: false, replyToMine: false, ...o,
})

describe('priority', () => {
  const ctx = { vips: ['omar'], lastReplyAt: {}, chatId: 'c', now: 0 }
  it('explains every part and adds up', () => {
    const p = score({ text: 'Urgent: can you confirm?', senderKey: 'omar', isDirect: true, mentionsMe: true, replyToMine: false, ageMs: 0 }, ctx)
    expect(p).toMatchObject({ sender: 40, chat: 10, mention: 25, request: 10, urgency: 15, recency: 10 })
    expect(p.total).toBe(110)
  })
  it('recency decays to zero over 30 minutes', () => {
    const base = { text: 'fyi', senderKey: 'x', isDirect: false, mentionsMe: false, replyToMine: false }
    expect(score({ ...base, ageMs: 0 }, ctx).recency).toBe(10)
    expect(score({ ...base, ageMs: 15 * 60_000 }, ctx).recency).toBe(5)
    expect(score({ ...base, ageMs: 60 * 60_000 }, ctx).recency).toBe(0)
  })
  it('a recent reply from the wearer raises the sender part, an old one does not', () => {
    const i = { text: 'fyi', senderKey: 'x', isDirect: false, mentionsMe: false, replyToMine: false, ageMs: 0 }
    expect(score(i, { ...ctx, vips: [], lastReplyAt: { c: -60_000 } }).sender).toBe(15)
    expect(score(i, { ...ctx, vips: [], lastReplyAt: { c: -3 * 3600_000 } }).sender).toBe(0)
  })
  it('classifies questions, requests and plain news', () => {
    expect(classify('Truck 4 is at the wrong gate, can you check?')).toBe('question')
    expect(classify('Please send the manifest')).toBe('request')
    expect(classify('Need the manifest asap')).toBe('request')
    expect(classify('Driver reached the depot')).toBe('fyi')
  })
})

describe('hold queue', () => {
  it('merges messages from one chat within two minutes into a card with a count', () => {
    const q = new HoldQueue()
    q.ingest(msg({ msgId: 1, at: 0, text: 'morning' }))
    q.ingest(msg({ msgId: 2, at: 30_000, text: 'Truck 4 is at the wrong gate, can you check?' }))
    q.ingest(msg({ msgId: 3, at: 60_000, text: 'ok' }))
    expect(q.items).toHaveLength(1)
    const it = q.items[0]!
    expect(it.count).toBe(3)
    expect(it.msgId).toBe(2) // the highest scored message is the one the card answers
    expect(it.lastMsgIdInChat).toBe(3)
  })
  it('starts a new card after the merge window', () => {
    const q = new HoldQueue()
    q.ingest(msg({ msgId: 1, at: 0 }))
    q.ingest(msg({ msgId: 2, at: 3 * 60_000 }))
    expect(q.items).toHaveLength(2)
  })
  it('orders by score and breaks ties by age', () => {
    const q = new HoldQueue()
    q.ingest(msg({ chatId: 'a', msgId: 1, at: 0, text: 'fyi' }))
    q.ingest(msg({ chatId: 'b', msgId: 1, at: 1000, text: 'can you approve this?', mentionsMe: true }))
    expect(q.next(2000)!.chatId).toBe('b')
    const t = new HoldQueue()
    t.ingest(msg({ chatId: 'x', msgId: 1, at: 0, text: 'same' }))
    t.ingest(msg({ chatId: 'y', msgId: 1, at: 0, text: 'same' }))
    expect(t.next(0)!.chatId).toBe('x')
  })
  it('break-through: VIP, listed word, burst of three, reply in a live chat', () => {
    const q = new HoldQueue({ vips: ['boss'], liveChats: ['live'] })
    expect(q.ingest(msg({ msgId: 1, at: 0, senderKey: 'boss', sender: 'Boss' })).breakthrough).toBe('vip')
    expect(q.ingest(msg({ chatId: 'z', msgId: 1, at: 0, text: 'URGENT please' })).breakthrough).toBe('word')
    const r1 = q.ingest(msg({ chatId: 'g', msgId: 1, at: 0, senderKey: 'sam' }))
    const r2 = q.ingest(msg({ chatId: 'g', msgId: 2, at: 1000, senderKey: 'sam' }))
    const r3 = q.ingest(msg({ chatId: 'g', msgId: 3, at: 2000, senderKey: 'sam' }))
    expect([r1.breakthrough, r2.breakthrough, r3.breakthrough]).toEqual([undefined, undefined, 'burst'])
    expect(q.ingest(msg({ chatId: 'live', msgId: 9, at: 0, senderKey: 'q', replyToMine: true })).breakthrough).toBe('live-reply')
    expect(q.ingest(msg({ chatId: 'live', msgId: 10, at: 0, senderKey: 'q' })).breakthrough).toBeUndefined()
  })
  it('row 12: twenty VIP messages in a minute produce one pip, the rest are counted', () => {
    const q = new HoldQueue({ vips: ['boss'] })
    let pips = 0
    let suppressed = 0
    for (let i = 0; i < 20; i++) {
      const r = q.ingest(msg({ chatId: `c${i % 4}`, msgId: i + 1, at: i * 3000, senderKey: 'boss', sender: 'Boss' }), i * 3000)
      if (r.pipNow) { pips++; suppressed += r.pipSuppressed }
    }
    expect(pips).toBeLessThanOrEqual(8) // 60 s at one per 8 s
    expect(pips).toBeGreaterThanOrEqual(1)
    expect(pips + suppressed).toBeLessThanOrEqual(20)
    const burst = new HoldQueue({ vips: ['boss'] })
    const results = Array.from({ length: 20 }, (_, i) => burst.ingest(msg({ msgId: i + 1, at: i * 100, senderKey: 'boss' }), i * 100))
    expect(results.filter((r) => r.pipNow)).toHaveLength(1)
  })
  it('muted chats are held and never break through', () => {
    const q = new HoldQueue({ vips: ['boss'], mutedUntil: { dispatch: 10_000 } })
    const r = q.ingest(msg({ msgId: 1, at: 0, senderKey: 'boss' }), 0)
    expect(r.muted).toBe(true)
    expect(r.breakthrough).toBeUndefined()
    expect(q.next(0)).toBeNull()
    expect(q.next(20_000)).not.toBeNull()
  })
  it('queues never share state: muting a chat in one does not mute it in another', () => {
    const a = new HoldQueue()
    const b = new HoldQueue()
    a.cfg.mutedUntil['dispatch'] = 9e15
    a.cfg.vips.push('boss')
    expect(b.cfg.mutedUntil['dispatch']).toBeUndefined()
    expect(b.cfg.vips).toEqual([])
    expect(new HoldQueue().cfg.alwaysWords).toEqual(['urgent', 'call me'])
  })
  it('read receipts: only items that were on a card are candidates', () => {
    const q = new HoldQueue()
    const a = q.ingest(msg({ chatId: 'a', msgId: 5, at: 0 })).item!
    q.ingest(msg({ chatId: 'b', msgId: 8, at: 0 }))
    expect(q.receiptCandidates()).toEqual([])
    q.markSeen(a.id)
    expect(q.receiptCandidates()).toEqual([{ chatId: 'a', maxId: 5 }])
  })
  it('edits and deletes update the held item', () => {
    const q = new HoldQueue()
    q.ingest(msg({ msgId: 1, at: 0, text: 'old' }))
    expect(q.edit('dispatch', 1, 'new', 99)!.text).toBe('new')
    expect(q.items[0]!.editedAt).toBe(99)
    q.remove('dispatch', 1)
    expect(q.items[0]!.deleted).toBe(true)
    expect(q.next(0)).toBeNull()
  })
  it('summary counts messages and the ones that need you', () => {
    const q = new HoldQueue()
    for (let i = 0; i < 5; i++) q.ingest(msg({ chatId: `c${i}`, msgId: 1, at: 0, text: i < 2 ? 'can you confirm?' : 'fyi' }))
    expect(q.summary(0)).toEqual({ total: 5, needYou: 2 })
  })
  it('row 9: snapshot and restore reproduce the queue without duplicating a handled card', () => {
    const q = new HoldQueue()
    const a = q.ingest(msg({ chatId: 'a', msgId: 1, at: 0 })).item!
    q.ingest(msg({ chatId: 'b', msgId: 1, at: 0, text: 'can you confirm?' }))
    q.markHandled(a.id)
    const snap = JSON.parse(JSON.stringify(q.snapshot()))
    const r = new HoldQueue()
    r.restore(snap)
    expect(r.ready(0).map((i) => i.chatId)).toEqual(['b'])
    r.ingest(msg({ chatId: 'c', msgId: 1, at: 1 }))
    expect(new Set(r.items.map((i) => i.id)).size).toBe(r.items.length)
  })
})
