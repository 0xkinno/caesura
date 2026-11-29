import { describe, expect, it } from 'vitest'
import { AudioEvent, AudioSpeakerRole, EventSourceType, MenuItemClickEvent, OsEventTypeList, Sys_ItemEvent, Text_ItemEvent, type EvenHubEvent } from '@evenrealities/even_hub_sdk'
import { normalizeEvent } from '../src/bridge/real'
import { Lifecycle } from '../src/lifecycle'
import { SettingsStore, readChunked, writeChunked } from '../src/settings'
import { TestBridge } from '../src/bridge/test-bridge'
import { installHostContract, registerBackgroundState, resetBackgroundState } from '../src/background'

const ev = (o: Partial<EvenHubEvent>): EvenHubEvent => o as EvenHubEvent

describe('SDK event normalisation', () => {
  it('a bare sysEvent with no type is a tap (protobuf drops zero), source kept', () => {
    expect(normalizeEvent(ev({ sysEvent: new Sys_ItemEvent({ eventSource: EventSourceType.TOUCH_EVENT_FROM_RING }) }))).toEqual([{ kind: 'tap', source: 2 }])
  })
  it('double, long press and release carry their source', () => {
    expect(normalizeEvent(ev({ sysEvent: new Sys_ItemEvent({ eventType: OsEventTypeList.DOUBLE_CLICK_EVENT, eventSource: 1 }) }))).toEqual([{ kind: 'double', source: 1 }])
    expect(normalizeEvent(ev({ sysEvent: new Sys_ItemEvent({ eventType: OsEventTypeList.LONG_PRESS_EVENT, eventSource: 2 }) }))).toEqual([{ kind: 'hold-start', source: 2 }])
    expect(normalizeEvent(ev({ sysEvent: new Sys_ItemEvent({ eventType: OsEventTypeList.LONG_PRESS_RELEASE_EVENT, eventSource: 2 }) }))).toEqual([{ kind: 'hold-end', source: 2 }])
  })
  it('swipes arrive as text events and have no source', () => {
    expect(normalizeEvent(ev({ textEvent: new Text_ItemEvent({ eventType: OsEventTypeList.SCROLL_TOP_EVENT }) }))).toEqual([{ kind: 'swipe-up' }])
    expect(normalizeEvent(ev({ textEvent: new Text_ItemEvent({ eventType: OsEventTypeList.SCROLL_BOTTOM_EVENT }) }))).toEqual([{ kind: 'swipe-down' }])
  })
  it('lifecycle and menu clicks', () => {
    expect(normalizeEvent(ev({ sysEvent: new Sys_ItemEvent({ eventType: OsEventTypeList.FOREGROUND_ENTER_EVENT }) }))).toEqual([{ kind: 'fg-enter' }])
    expect(normalizeEvent(ev({ sysEvent: new Sys_ItemEvent({ eventType: OsEventTypeList.SYSTEM_EXIT_EVENT }) }))).toEqual([{ kind: 'sys-exit' }])
    expect(normalizeEvent(ev({ menuItemClickEvent: new MenuItemClickEvent({ itemID: 4 }) }))).toEqual([{ kind: 'menu', itemId: 4 }])
  })
  it('audio keeps role and direction, and never invents one', () => {
    const a = new AudioEvent({ audioPcm: new Uint8Array(3200), speakerRole: AudioSpeakerRole.Self, direction: 3 })
    const [out] = normalizeEvent(ev({ audioEvent: a }))
    expect(out).toMatchObject({ kind: 'audio', role: 'self', direction: 3, source: 'glasses' })
    const [u] = normalizeEvent(ev({ audioEvent: new AudioEvent({ audioPcm: new Uint8Array(4) }) }))
    expect(u).toMatchObject({ role: 'unknown', direction: null })
  })
  it('a click only counts once: a sysEvent click is not doubled by a bare textEvent', () => {
    const both = normalizeEvent(ev({ sysEvent: new Sys_ItemEvent({}), textEvent: new Text_ItemEvent({}) }))
    expect(both.filter((e) => e.kind === 'tap')).toHaveLength(1)
  })
})

describe('lifecycle', () => {
  it('menu enter/exit is an overlay, a lone exit is a background trip, enter after it resumes', () => {
    const l = new Lifecycle()
    expect(l.next({ kind: 'fg-enter' })).toBe('overlay-open')
    expect(l.next({ kind: 'fg-exit' })).toBe('overlay-close')
    expect(l.next({ kind: 'fg-exit' })).toBe('background')
    expect(l.next({ kind: 'fg-enter' })).toBe('resume')
    expect(l.next({ kind: 'sys-exit' })).toBe('exit')
  })
})

describe('settings storage', () => {
  it('round-trips large values across chunks', async () => {
    const b = new TestBridge()
    const big = 'x'.repeat(130_000)
    await writeChunked(b, 'k', big)
    expect(await readChunked(b, 'k')).toBe(big)
    expect(Number(b.storage.get('k_n'))).toBe(4)
  })
  it('loads defaults when storage is empty or corrupt, and debounces writes', async () => {
    const b = new TestBridge()
    const s = new SettingsStore(b)
    expect((await s.load()).holding).toBe(true)
    b.storage.set('caesura.settings.v1_n', '1'); b.storage.set('caesura.settings.v1_0', '{not json')
    expect((await new SettingsStore(b).load()).holding).toBe(true)
    s.update({ holding: false }); s.update({ ringOnlyWhileTalking: true })
    expect(b.storage.get('caesura.settings.v1_0')).toBe('{not json') // not written yet
    await s.flush()
    expect(JSON.parse(b.storage.get('caesura.settings.v1_0')!)).toMatchObject({ holding: false, ringOnlyWhileTalking: true })
  })
})

describe('background adapter (host contract, because the SDK build lacks the helpers)', () => {
  it('snapshots as a JSON string and restores by key, tolerating a bad exporter and bad input', () => {
    resetBackgroundState()
    const target: Record<string, unknown> = {}
    let state = { n: 1 }
    registerBackgroundState('a', () => ({ ...state }), (s) => { state = { ...state, ...(s as { n: number }) } }, target)
    registerBackgroundState('bad', () => { throw new Error('boom') }, () => undefined, target)
    const snap = (target.__getStateSnapshot as () => string)()
    expect(JSON.parse(snap)).toEqual({ a: { n: 1 } })
    state = { n: 99 }
    ;(target.__restoreState as (s: string) => void)(snap)
    expect(state.n).toBe(1)
    expect(() => (target.__restoreState as (s: unknown) => void)('not json')).not.toThrow()
    expect(() => (target.__restoreState as (s: unknown) => void)(null)).not.toThrow()
    installHostContract(target)
    resetBackgroundState()
  })
})
