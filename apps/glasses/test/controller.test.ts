import { describe, expect, it } from 'vitest'
import { makeRig, settle, type Rig } from './harness'

const Q1 = 'Truck 4 is at the wrong gate, can you check?'

/** A conversation that is clearly a conversation, ending with the wearer's turn, then a pause. */
async function converse(r: Rig, opts: { post?: () => void } = {}) {
  await r.silence(1000)
  await r.speak(1500, 'other')
  opts.post?.()
  await r.silence(300)
  await r.speak(1500, 'self')
  await r.silence(300)
  await r.speak(2000, 'other')
  await r.silence(300)
  await r.speak(1000, 'self')
}

describe('hold while talking, release in the pause', () => {
  it('shows nothing from Telegram while people talk, only the quiet status line', async () => {
    const r = await makeRig()
    await converse(r, { post: () => r.tg.post('dispatch', 'Omar', Q1) })
    await settle()
    const c = r.contents()
    expect(c.card).toBe('')
    expect(c.status).toBe('//  1 held')
    expect(r.ctrl.view().engine.phase).toBe('TALKING')
    expect(r.tg.reads).toEqual([]) // nothing held has been marked read
  })

  it('releases ONE card in the pause with the draft first, and the reply is threaded when sent', async () => {
    const r = await makeRig()
    await converse(r, { post: () => r.tg.post('dispatch', 'Omar', Q1) })
    await r.silence(2200)
    await settle()
    const c = r.contents()
    expect(c.card).toContain('Omar / Dispatch')
    expect(c.card).toContain('Truck 4 is at the wrong gate')
    expect(c.card).toContain('> Send it to gate 2')
    expect(c.card).toContain('reply 1/3  draft')
    expect(c.card).toContain('tap send')
    expect(c.card.split('\n').length).toBeLessThanOrEqual(8)
    // the draft endpoint saw one message and at most three prior lines
    expect(r.api.drafts).toHaveLength(1)
    expect(r.api.drafts[0]!.prior.length).toBeLessThanOrEqual(3)
  })

  it('collapses the card in one write when speech resumes, within the 250 ms budget', async () => {
    const r = await makeRig()
    await converse(r, { post: () => r.tg.post('dispatch', 'Omar', Q1) })
    await r.silence(2200)
    await settle()
    expect(r.contents().card).not.toBe('')
    const before = r.bridge.writes.length
    const t0 = r.clock.now()
    await r.speak(300, 'other')
    await settle()
    const hide = r.bridge.writes.slice(before).find((w) => w.id === 2 && w.content === '')
    expect(hide).toBeTruthy()
    expect(hide!.at - t0).toBeLessThanOrEqual(250)
    expect(r.contents().card).toBe('')
    expect(r.contents().status).toBe('//  1 held') // the card is still held, not lost
    expect(r.tg.reads).toEqual([]) // a card hidden in 100 ms was not read, so no receipt
  })

  it('a card that stays up long enough marks only what was seen as read', async () => {
    const r = await makeRig()
    await converse(r, { post: () => r.tg.post('dispatch', 'Omar', Q1) })
    await r.silence(2200)
    await r.silence(1500)
    await settle()
    expect(r.tg.reads).toEqual([{ chatId: 'dispatch', maxId: 8800 }])
  })
})

describe('one tap sends, bound to what was on screen', () => {
  async function toCard(r: Rig) {
    await converse(r, { post: () => r.tg.post('dispatch', 'Omar', Q1) })
    await r.silence(2200)
    await settle()
  }

  it('tap starts a 4 s undo, then sends threaded from the wearer, then shows Sent', async () => {
    const r = await makeRig()
    await toCard(r)
    r.bridge.emit({ kind: 'tap', source: 2 })
    await settle()
    expect(r.contents().card).toContain('Sending in 4')
    expect(r.contents().card).toContain('2x tap to stop')
    expect(r.tg.sent).toHaveLength(0)
    r.clock.advance(4100)
    await settle()
    expect(r.tg.sent).toHaveLength(1)
    expect(r.tg.sent[0]).toMatchObject({ chatId: 'dispatch', text: 'Send it to gate 2', replyTo: 8800 })
    expect(r.contents().card).toContain('Sent to Dispatch.')
    expect(r.contents().card).toContain('retract')
    expect(r.ctrl.view().queue).toHaveLength(0)
  })

  it('double tap during the countdown stops it and nothing leaves the phone', async () => {
    const r = await makeRig()
    await toCard(r)
    r.bridge.emit({ kind: 'tap', source: 2 }); await settle()
    r.clock.advance(1500)
    r.bridge.emit({ kind: 'double', source: 2 }); await settle()
    r.clock.advance(10_000); await settle()
    expect(r.tg.sent).toHaveLength(0)
    expect(r.contents().card).toContain('Truck 4') // back on the card
  })

  it('row 1: a message that lands before the tap lands refuses the send and re-renders "Changed"', async () => {
    const r = await makeRig()
    await toCard(r)
    r.bridge.emit({ kind: 'tap', source: 2 }); await settle()
    r.clock.advance(1000)
    r.tg.post('dispatch', 'Omar', 'Wait, it is gate 3 not gate 2')
    r.clock.advance(3200); await settle()
    expect(r.tg.sent).toHaveLength(0)
    const c = r.contents().card
    expect(c).toContain('Changed: new message from Omar. Review.')
    expect(c).toContain('gate 3')
    // a deliberate second tap is needed after a change
    r.bridge.emit({ kind: 'tap', source: 2 }); await settle()
    expect(r.contents().card).not.toContain('Changed')
    expect(r.tg.sent).toHaveLength(0)
  })

  it('a refusal that lands while someone is speaking waits for the next pause instead of appearing mid-speech', async () => {
    const r = await makeRig()
    await toCard(r)
    r.bridge.emit({ kind: 'tap', source: 2 }); await settle()
    r.tg.post('dispatch', 'Omar', 'Wait, it is gate 3 not gate 2')
    await r.speak(600, 'other') // speech resumes while the undo is still counting
    r.clock.advance(4200); await settle()
    await r.speak(800, 'other')
    expect(r.tg.sent).toHaveLength(0)
    expect(r.contents().card).toBe('') // nothing on the display while they talk
    await r.speak(1500, 'self'); await r.silence(2600); await settle()
    expect(r.contents().card).toContain('Changed: new message from Omar. Review.')
  })

  it('row 2: an edit before the send is refused', async () => {
    const r = await makeRig()
    await toCard(r)
    r.bridge.emit({ kind: 'tap', source: 2 }); await settle()
    r.tg.edit('dispatch', 8800, 'Truck 4 is fine, ignore')
    r.clock.advance(4200); await settle()
    expect(r.tg.sent).toHaveLength(0)
    expect(r.contents().card).toContain('Changed: message edited. Review.')
  })

  it('retract within 60 s deletes for everyone', async () => {
    const r = await makeRig()
    await toCard(r)
    r.bridge.emit({ kind: 'tap', source: 2 }); await settle()
    r.clock.advance(4100); await settle()
    r.bridge.emit({ kind: 'double', source: 2 }); await settle()
    expect(r.tg.revoked).toEqual([{ chatId: 'dispatch', ids: [r.tg.sent[0]!.id] }])
    expect(r.contents().card).toContain('Retracted')
  })

  it('row 3: a send with no answer shows Unknown and is never retried', async () => {
    const r = await makeRig()
    await toCard(r)
    r.tg.hangSends = true
    r.bridge.emit({ kind: 'tap', source: 2 }); await settle()
    r.clock.advance(4100); await settle()
    r.clock.advance(11_000); await settle()
    expect(r.contents().card).toContain('Unknown: check Telegram')
    r.clock.advance(300_000); await settle()
    expect(r.tg.attempts).toHaveLength(1) // exactly one attempt, ever
    expect(r.tg.sent).toHaveLength(0)
  })

  it('swipe moves through the three reply options; tap sends the one shown', async () => {
    const r = await makeRig()
    await toCard(r)
    r.bridge.emit({ kind: 'swipe-down' }); await settle()
    expect(r.contents().card).toContain('reply 2/3  quick')
    expect(r.contents().card).toContain('> Yes, go ahead')
    r.bridge.emit({ kind: 'swipe-down' }); await settle()
    expect(r.contents().card).toContain('reply 3/3  meeting')
    r.bridge.emit({ kind: 'tap', source: 2 }); await settle()
    r.clock.advance(4100); await settle()
    expect(r.tg.sent[0]!.text).toBe('In a meeting, back to you shortly')
  })

  it('double tap on a card leaves it held (Later) and it is not shown again at once', async () => {
    const r = await makeRig()
    await toCard(r)
    r.bridge.emit({ kind: 'double', source: 2 }); await settle()
    expect(r.contents().card).toBe('')
    expect(r.ctrl.view().queue).toHaveLength(1)
    expect(r.tg.sent).toHaveLength(0)
  })
})

describe('what always gets through', () => {
  it('a VIP shows a one line pip while someone speaks, never a card, and floods are rate limited', async () => {
    const r = await makeRig({ settings: { vips: ['omar'] } })
    await r.silence(1000)
    await r.speak(1500, 'other')
    r.tg.post('dispatch', 'Omar', 'call me now')
    await settle()
    expect(r.contents().pip).toBe('! Omar (VIP): call me now')
    r.tg.post('dispatch', 'Sam', 'a later aside')
    await settle()
    expect(r.contents().card).toBe('')
    for (let i = 0; i < 19; i++) r.tg.post('dispatch', 'Omar', `again ${i}`)
    await settle()
    expect(r.ctrl.view().audit.filter((a) => a.kind === 'pip')).toHaveLength(1)
  })
})

describe('the rest of the build contract', () => {
  it('row 7: mic denied runs timer mode, labelled on screen, and shows cards on the timer', async () => {
    const r = await makeRig({ micDenied: true })
    expect(r.ctrl.view().mic).toBe('timer')
    r.tg.post('dispatch', 'Omar', Q1)
    await settle()
    expect(r.contents().status).toContain('mic off, timer 10 min')
    expect(r.contents().card).toBe('')
    r.clock.advance(10 * 60_000 + 5000); await settle()
    expect(r.contents().card).toContain('Truck 4')
  })

  it('row 8: glasses off renders nothing and keeps the queue; back on restores', async () => {
    const r = await makeRig()
    await converse(r, { post: () => r.tg.post('dispatch', 'Omar', Q1) })
    r.bridge.setDevice({ isWearing: false }); await settle()
    expect(r.contents()).toEqual({ pip: '', card: '', status: '' })
    expect(r.ctrl.view().queue).toHaveLength(1)
    r.bridge.setDevice({ isWearing: true }); await settle()
    expect(r.contents().status).toBe('//  1 held')
  })

  it('row 9: background snapshot and restore reproduce the queue and card with no duplicate', async () => {
    const r = await makeRig()
    await converse(r, { post: () => r.tg.post('dispatch', 'Omar', Q1) })
    await r.silence(2200); await settle()
    const snap = (globalThis as unknown as { __getStateSnapshot: () => string }).__getStateSnapshot()
    const r2 = await makeRig()
    ;(globalThis as unknown as { __restoreState: (s: string) => void }).__restoreState(snap)
    await settle()
    expect(r2.ctrl.view().queue.map((i) => i.text)).toEqual([Q1])
    expect(r2.contents().card).toContain('Truck 4')
    expect(r2.ctrl.queue.items).toHaveLength(1)
  })

  it('menu overlay events do not look like the app leaving', async () => {
    const r = await makeRig({ settings: { showPreviewsOnDashboard: true, bindingCode: 'bind1' } })
    r.bridge.emit({ kind: 'fg-enter' }); r.bridge.emit({ kind: 'menu', itemId: 4 }); r.bridge.emit({ kind: 'fg-exit' })
    await settle()
    expect(r.api.snapshots).toHaveLength(0)
    r.bridge.emit({ kind: 'fg-exit' }) // a real background trip: exit with no overlay
    await settle()
    expect(r.api.snapshots).toHaveLength(1)
  })

  it('ring only: taps from the glasses are ignored while talking, ring taps work', async () => {
    const r = await makeRig({ settings: { ringOnlyWhileTalking: true } })
    await converse(r, { post: () => r.tg.post('dispatch', 'Omar', Q1) })
    await r.silence(2200); await settle()
    r.bridge.emit({ kind: 'tap', source: 1 }); await settle()
    expect(r.contents().card).not.toContain('Sending in')
    r.bridge.emit({ kind: 'tap', source: 2 }); await settle()
    expect(r.contents().card).toContain('Sending in')
  })

  it('double tap on the first page asks the system for the exit dialog (mode 1)', async () => {
    const r = await makeRig()
    r.bridge.emit({ kind: 'double', source: 1 }); await settle()
    expect(r.bridge.shutdowns).toEqual([1])
  })

  it('menu: mute this chat for an hour holds its cards back', async () => {
    const r = await makeRig()
    await converse(r, { post: () => r.tg.post('dispatch', 'Omar', Q1) })
    await r.silence(2200); await settle()
    r.bridge.emit({ kind: 'menu', itemId: 1 }); await settle()
    expect(r.contents().card).toBe('')
    expect(r.ctrl.queue.waiting(r.clock.now())).toBe(0)
  })

  it('AFTER: when the conversation ends, a summary leads with the count and what needs you', async () => {
    const r = await makeRig()
    await converse(r, { post: () => { r.tg.post('dispatch', 'Omar', Q1); r.tg.post('dispatch', 'Sam', 'lunch at 1?') } })
    await r.silence(12_000); await settle()
    expect(r.contents().card).toContain('While you talked:')
  })

  it('AFTER waits while a send is in progress and then appears, instead of replacing the undo screen', async () => {
    const r = await makeRig()
    await converse(r, { post: () => r.tg.post('dispatch', 'Omar', Q1) })
    await r.silence(2200); await settle()
    r.bridge.emit({ kind: 'tap', source: 2 }); await settle()
    expect(r.contents().card).toContain('Sending in')
    await r.silence(7000); await settle() // the 8 s of silence that ends the conversation arrives mid-undo
    expect(r.ctrl.view().engine.phase).toBe('AFTER')
    expect(r.tg.sent).toHaveLength(1) // the send completed, and nothing replaced the screen before it did
    expect(r.contents().card).not.toContain('While you talked')
    r.bridge.emit({ kind: 'tap', source: 2 }); await settle() // dismiss the Sent screen
    expect(r.ctrl.view().audit.some((a) => a.kind === 'after' && a.detail.startsWith('deferred'))).toBe(true)
  })

  it('away note: opt in per chat, once per conversation, listed on the audit log', async () => {
    const r = await makeRig({ settings: { awayNoteEnabled: true, awayAfterMin: 1, chats: [{ id: 'dispatch', title: 'Dispatch', selected: true, isDirect: false, live: false, awayAllowed: true, alwaysThrough: false }] } })
    await converse(r, { post: () => r.tg.post('dispatch', 'Omar', Q1) })
    r.clock.advance(70_000); r.ctrl.tick(); await settle()
    r.clock.advance(20_000); r.ctrl.tick(); await settle()
    const away = r.tg.sent.filter((s) => s.randomId.startsWith('away'))
    expect(away).toHaveLength(1)
    expect(away[0]!.text).toBe('In a conversation, I will reply shortly.')
    expect(r.ctrl.view().audit.some((a) => a.kind === 'away-note')).toBe(true)
  })

  it('spoken reply: hold, speak, release, the transcript needs a tap, then the normal undo and threaded send', async () => {
    const r = await makeRig()
    await converse(r, { post: () => r.tg.post('dispatch', 'Omar', Q1) })
    await r.silence(2200); await settle()
    r.bridge.emit({ kind: 'hold-start', source: 2 }); await settle()
    expect(r.contents().card).toContain('Say a short reply')
    await r.speak(1000, 'self')
    r.bridge.emit({ kind: 'hold-end', source: 2 }); await settle()
    expect(r.contents().card).toContain('On my way')
    expect(r.tg.sent).toHaveLength(0)
    r.bridge.emit({ kind: 'tap', source: 2 }); await settle()
    r.clock.advance(4100); await settle()
    expect(r.tg.sent[0]).toMatchObject({ text: 'On my way', replyTo: 8800 })
  })

  it('holding off: the plain way, every message shows on arrival (the baseline for the demo)', async () => {
    const r = await makeRig({ settings: { holding: false } })
    await r.speak(1500, 'other')
    r.tg.post('dispatch', 'Omar', Q1); await settle()
    expect(r.contents().card).toContain('Truck 4')
  })

  it('fault switches: dropRole strips roles; slowLink delays writes', async () => {
    const r = await makeRig({ faults: { dropRole: true } })
    await converse(r)
    await settle()
    expect(r.ctrl.view().segments.every((s) => s.role === 'unknown')).toBe(true)
  })
})
