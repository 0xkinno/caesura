import { describe, expect, it } from 'vitest'
import { SendFlow, makeCard, type ChatView } from '@caesura/core'
import { AccountAdapter, type GramLike, type LoginUi } from '../src/telegram/account'
import { TelegramHub } from '../src/telegram/hub'
import { BridgeSessionStore } from '../src/telegram/session-store'
import { TestBridge } from '../src/bridge/test-bridge'
import { FakeClock, settle } from './harness'

class FakeGram implements GramLike {
  session = { save: () => 'SESSION-STRING' }
  handlers: ((e: any) => void | Promise<void>)[] = []
  builders: unknown[] = []
  calls: { fn: string; args: unknown[] }[] = []
  msgs = new Map<number, any>()
  tip = 100
  hang = false
  startUi: { phone?: string; code?: string; pw?: string } = {}
  failConnect = false
  async connect() { if (this.failConnect) throw new Error('wss blocked'); this.calls.push({ fn: 'connect', args: [] }) }
  async start(o: Parameters<GramLike['start']>[0]) {
    this.startUi.phone = await o.phoneNumber(); this.startUi.code = await o.phoneCode(); this.startUi.pw = await o.password()
  }
  async disconnect() { this.calls.push({ fn: 'disconnect', args: [] }) }
  async getMe() { return { id: 1n, username: 'layla' } }
  async getDialogs() { return [{ id: 555n, title: 'Dispatch', isUser: false, inputEntity: { peer: 'dispatch' } }, { id: 777n, title: 'Omar', isUser: true, inputEntity: { peer: 'omar' } }] }
  addEventHandler(cb: (e: any) => void | Promise<void>, b: unknown) { this.handlers.push(cb); this.builders.push(b) }
  async sendMessage(entity: unknown, o: { message: string; replyTo?: number }) {
    this.calls.push({ fn: 'sendMessage', args: [entity, o] })
    if (this.hang) return new Promise<any>(() => {})
    return { id: 9001 }
  }
  async deleteMessages(entity: unknown, ids: number[], o: { revoke?: boolean }) { this.calls.push({ fn: 'deleteMessages', args: [entity, ids, o] }) }
  async markAsRead(entity: unknown, m?: number) { this.calls.push({ fn: 'markAsRead', args: [entity, m] }) }
  async getMessages(_e: unknown, o: { ids?: number[]; limit?: number }) {
    if (o.ids) return o.ids.map((i) => this.msgs.get(i) ?? { className: 'MessageEmpty', id: i })
    return [{ id: this.tip }]
  }
}

const ui: LoginUi = { ask: async (k) => ({ phone: '+971500000000', code: '12345', '2fa': 'pw' })[k], error: () => undefined }

async function mk() {
  const gram = new FakeGram()
  const b = new TestBridge()
  const store = new BridgeSessionStore(b)
  const a = new AccountAdapter({ apiId: 1, apiHash: 'h', store, ui, factory: () => gram })
  await a.connect()
  await a.listChats()
  a.watch(['555'])
  return { gram, a, store, b }
}
const newEvent = (o: any) => ({ message: { id: 5, chatId: 555n, message: 'hello', date: 1_700_000_000, out: false, mentioned: false, isPrivate: false, getSender: async () => ({ firstName: 'Omar', lastName: 'K', username: 'OmarK', id: 2n }), ...o } })

describe('account adapter contract', () => {
  it('logs in with what the wearer typed, saves the session to SDK storage only, and subscribes to three event kinds', async () => {
    const { gram, a, b } = await mk()
    expect(gram.startUi).toEqual({ phone: '+971500000000', code: '12345', pw: 'pw' })
    expect(a.state()).toBe('ready')
    expect(gram.handlers).toHaveLength(3)
    expect([...b.storage.keys()].some((k) => k.startsWith('caesura.tg.session'))).toBe(true)
  })

  it('a failed connection is an error state with a reason, not a crash', async () => {
    const gram = new FakeGram(); gram.failConnect = true
    const a = new AccountAdapter({ apiId: 1, apiHash: 'h', store: new BridgeSessionStore(new TestBridge()), ui, factory: () => gram })
    const states: string[] = []
    a.onState((s, d) => states.push(`${s}${d ? ':' + d : ''}`))
    await expect(a.connect()).rejects.toThrow('wss blocked')
    expect(states).toEqual(['connecting', 'error:wss blocked'])
  })

  it('maps a Telegram message, and drops updates from chats the wearer did not select before reading them', async () => {
    const { gram, a } = await mk()
    const got: any[] = []
    a.onMessage((m) => got.push(m))
    await gram.handlers[0]!(newEvent({}))
    expect(got).toHaveLength(1)
    expect(got[0]).toMatchObject({ chatId: '555', chatTitle: 'Dispatch', msgId: 5, senderName: 'Omar K', senderKey: 'omark', text: 'hello', date: 1_700_000_000_000, out: false, isDirect: false })
    let peeked = false
    await gram.handlers[0]!(newEvent({ chatId: 777n, getSender: async () => { peeked = true; return {} } }))
    expect(got).toHaveLength(1)
    expect(peeked).toBe(false) // an unselected chat's sender was never even looked up
  })

  it('mentions, replies to the wearer, own messages, and media-only messages', async () => {
    const { gram, a } = await mk()
    const got: any[] = []
    a.onMessage((m) => got.push(m))
    await gram.handlers[0]!(newEvent({ mentioned: true }))
    await gram.handlers[0]!(newEvent({ id: 6, replyToMsgId: 4, getReplyMessage: async () => ({ out: true }) }))
    await gram.handlers[0]!(newEvent({ id: 7, out: true }))
    await gram.handlers[0]!(newEvent({ id: 8, message: '' }))
    expect(got.map((m) => [m.mentionsMe, m.replyToMine, m.out])).toEqual([[true, false, false], [false, true, false], [false, false, true]])
  })

  it('edit and delete events reach the listener for selected chats only', async () => {
    const { gram, a } = await mk()
    const edits: any[] = []; const dels: any[] = []
    a.onEdit((c, m, t, d) => edits.push([c, m, t, d])); a.onDelete((c, ids) => dels.push([c, ids]))
    await gram.handlers[1]!({ message: { id: 5, chatId: 555n, message: 'new text', editDate: 1_700_000_100 } })
    await gram.handlers[1]!({ message: { id: 5, chatId: 777n, message: 'x', editDate: 1 } })
    await gram.handlers[2]!({ deletedIds: [5], chatId: 555n })
    await gram.handlers[2]!({ deletedIds: [6], chatId: 777n })
    expect(edits).toEqual([['555', 5, 'new text', 1_700_000_100]])
    expect(dels).toEqual([['555', [5]]])
  })

  it('getView reports edit date, deletion and the chat tip for the send binding', async () => {
    const { gram, a } = await mk()
    gram.msgs.set(5, { id: 5, editDate: 1_700_000_100 })
    expect(await a.getView('555', 5)).toEqual({ chatId: '555', msgId: 5, lastMsgIdInChat: 100, editDate: 1_700_000_100, deleted: false })
    expect((await a.getView('555', 6)).deleted).toBe(true)
    gram.tip = 120
    expect((await a.getView('555', 5)).lastMsgIdInChat).toBe(120)
  })

  it('send is threaded to the message, revoke deletes for everyone, read receipts go to the stated id only', async () => {
    const { gram, a } = await mk()
    expect(await a.send({ chatId: '555', text: 'Send it to gate 2', replyTo: 5, randomId: 'r' })).toEqual({ id: 9001 })
    await a.revoke('555', [9001])
    await a.markRead('555', 5)
    expect(gram.calls.find((c) => c.fn === 'sendMessage')!.args).toEqual([{ peer: 'dispatch' }, { message: 'Send it to gate 2', replyTo: 5 }])
    expect(gram.calls.find((c) => c.fn === 'deleteMessages')!.args).toEqual([{ peer: 'dispatch' }, [9001], { revoke: true }])
    expect(gram.calls.find((c) => c.fn === 'markAsRead')!.args).toEqual([{ peer: 'dispatch' }, 5])
  })

  it('a plain message (replyTo 0) is sent without a reply header', async () => {
    const { gram, a } = await mk()
    await a.send({ chatId: '555', text: 'hi', replyTo: 0, randomId: 'r' })
    expect(gram.calls.find((c) => c.fn === 'sendMessage')!.args[1]).toEqual({ message: 'hi' })
  })

  it('row 3 on the real adapter: a send that never answers becomes Unknown and is never retried', async () => {
    const { gram, a } = await mk()
    gram.hang = true
    const clock = new FakeClock()
    const flow = new SendFlow(a, clock, () => undefined, () => 'rid')
    const shown: ChatView = { chatId: '555', msgId: 5, lastMsgIdInChat: 100, editDate: null, deleted: false }
    gram.msgs.set(5, { id: 5 })
    flow.begin(await makeCard({ itemId: 'h1', chatId: '555', chatTitle: 'Dispatch', msgId: 5, draft: 'ok', shown }))
    clock.advance(4100); await settle()
    clock.advance(10_500); await settle()
    clock.advance(600_000); await settle()
    expect(flow.state.s).toBe('unknown')
    expect(gram.calls.filter((c) => c.fn === 'sendMessage')).toHaveLength(1)
  })
})

describe('hub', () => {
  it('forwards events from whatever adapter is attached, and refuses to send before one is', async () => {
    const hub = new TelegramHub()
    expect(hub.state()).toBe('disconnected')
    await expect(hub.send({ chatId: '1', text: 'x', replyTo: 1, randomId: 'r' })).rejects.toThrow('not connected')
    await hub.markRead('1', 1) // harmless before connection
    const { a, gram } = await mk()
    const got: string[] = []
    hub.onMessage((m) => got.push(m.text))
    hub.watch(['555'])
    hub.attach(a)
    await gram.handlers[0]!(newEvent({ message: 'via hub' }))
    expect(got).toEqual(['via hub'])
    expect(hub.state()).toBe('ready')
  })
})
