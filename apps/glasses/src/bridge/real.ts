import {
  AudioInputSource, CreateStartUpPageContainer, EvenAppBridge, MenuContainerProperty, MenuItemProperty, OsEventTypeList,
  RebuildPageContainer, StartUpPageCreateResult, TextContainerProperty, TextContainerUpgrade, waitForEvenAppBridge,
  validateEvenHubPageContainer, type EvenHubEvent,
} from '@evenrealities/even_hub_sdk'
import type { DeviceState, GlassesBridge, HubEvent, PageSpec } from './types'

/** Map one SDK event to our small vocabulary. Exported so tests can feed it SDK-shaped objects. */
export function normalizeEvent(ev: EvenHubEvent): HubEvent[] {
  const out: HubEvent[] = []
  const a = ev.audioEvent
  if (a) {
    out.push({
      kind: 'audio',
      pcm: a.audioPcm instanceof Uint8Array ? a.audioPcm : Uint8Array.from(Object.values(a.audioPcm as unknown as Record<string, number>)),
      role: a.speakerRole === 'self' || a.speakerRole === 'other' ? a.speakerRole : 'unknown',
      direction: typeof a.direction === 'number' ? a.direction : null,
      source: a.source === AudioInputSource.Phone ? 'phone' : 'glasses',
    })
  }
  if (ev.menuItemClickEvent && ev.menuItemClickEvent.itemID !== undefined) out.push({ kind: 'menu', itemId: ev.menuItemClickEvent.itemID })
  const s = ev.sysEvent
  if (s) {
    // protobuf drops zero values: a single tap arrives with eventType undefined
    const t = s.eventType ?? OsEventTypeList.CLICK_EVENT
    const source = s.eventSource ?? 0
    switch (t) {
      case OsEventTypeList.CLICK_EVENT: out.push({ kind: 'tap', source }); break
      case OsEventTypeList.DOUBLE_CLICK_EVENT: out.push({ kind: 'double', source }); break
      case OsEventTypeList.LONG_PRESS_EVENT: out.push({ kind: 'hold-start', source }); break
      case OsEventTypeList.LONG_PRESS_RELEASE_EVENT: out.push({ kind: 'hold-end', source }); break
      case OsEventTypeList.FOREGROUND_ENTER_EVENT: out.push({ kind: 'fg-enter' }); break
      case OsEventTypeList.FOREGROUND_EXIT_EVENT: out.push({ kind: 'fg-exit' }); break
      case OsEventTypeList.SYSTEM_EXIT_EVENT: out.push({ kind: 'sys-exit' }); break
      case OsEventTypeList.ABNORMAL_EXIT_EVENT: out.push({ kind: 'abnormal-exit' }); break
      default: break
    }
  }
  const t = ev.textEvent
  if (t) {
    const ty = t.eventType
    if (ty === OsEventTypeList.SCROLL_TOP_EVENT) out.push({ kind: 'swipe-up' })
    else if (ty === OsEventTypeList.SCROLL_BOTTOM_EVENT) out.push({ kind: 'swipe-down' })
    else if (ty === OsEventTypeList.DOUBLE_CLICK_EVENT) out.push({ kind: 'double', source: 0 })
    else if (ty === OsEventTypeList.LONG_PRESS_EVENT) out.push({ kind: 'hold-start', source: 0 })
    else if (ty === OsEventTypeList.LONG_PRESS_RELEASE_EVENT) out.push({ kind: 'hold-end', source: 0 })
    else if (ty === undefined || ty === OsEventTypeList.CLICK_EVENT) {
      // a click on a text container normally arrives as sysEvent; a bare textEvent with no type is a click
      if (!s) out.push({ kind: 'tap', source: 0 })
    }
  }
  return out
}

function toProps(spec: PageSpec) {
  const text = spec.containers.map(
    (c) =>
      new TextContainerProperty({
        xPosition: c.x, yPosition: c.y, width: c.w, height: c.h, containerID: c.id, containerName: c.name,
        content: c.content, isEventCapture: c.capture ? 1 : 0, borderWidth: 0, paddingLength: 0,
        ...(c.brightness !== undefined ? { textColor: c.brightness } : {}),
      }),
  )
  const menu = spec.menu?.length
    ? new MenuContainerProperty({ menuItems: spec.menu.map((m) => new MenuItemProperty({ itemName: m.label, itemID: m.id })) })
    : undefined
  return { text, menu }
}

export class RealBridge implements GlassesBridge {
  readonly kind = 'even' as const
  private constructor(private readonly b: EvenAppBridge) {}
  static async connect(): Promise<RealBridge> {
    return new RealBridge(await waitForEvenAppBridge())
  }

  async createPage(spec: PageSpec): Promise<boolean> {
    const { text, menu } = toProps(spec)
    const payload = new CreateStartUpPageContainer({ containerTotalNum: text.length, textObject: text, ...(menu ? { menuObject: menu } : {}) })
    const v = validateEvenHubPageContainer({ textObject: text, ...(menu ? { menuObject: menu } : {}) })
    if (!v.valid) { console.error('[caesura] page invalid', v.message); return false }
    return (await this.b.createStartUpPageContainer(payload)) === StartUpPageCreateResult.success
  }
  async rebuildPage(spec: PageSpec): Promise<boolean> {
    const { text, menu } = toProps(spec)
    // rebuild replaces the menu wholesale: always carry it forward
    return this.b.rebuildPageContainer(new RebuildPageContainer({ containerTotalNum: text.length, textObject: text, ...(menu ? { menuObject: menu } : {}) }))
  }
  setText(id: number, name: string, content: string) {
    return this.b.textContainerUpgrade(new TextContainerUpgrade({ containerID: id, containerName: name, contentOffset: 0, contentLength: 0, content }))
  }
  onEvent(cb: (e: HubEvent) => void) {
    return this.b.onEvenHubEvent((ev) => { for (const e of normalizeEvent(ev)) cb(e) })
  }
  audioControl(on: boolean, source: 'glasses' | 'phone') {
    return this.b.audioControl(on, source === 'phone' ? AudioInputSource.Phone : AudioInputSource.Glasses)
  }
  getStorage(key: string) { return this.b.getLocalStorage(key) }
  setStorage(key: string, value: string) { return this.b.setLocalStorage(key, value) }
  async getDevice(): Promise<DeviceState> {
    const d = await this.b.getDeviceInfo()
    if (!d) return { connected: false, isWearing: null, batteryLevel: null, sn: null }
    return { connected: d.status.isConnected(), isWearing: d.status.isWearing ?? null, batteryLevel: d.status.batteryLevel ?? null, sn: d.sn }
  }
  onDevice(cb: (d: DeviceState) => void) {
    return this.b.onDeviceStatusChanged((s) => cb({ connected: s.isConnected(), isWearing: s.isWearing ?? null, batteryLevel: s.batteryLevel ?? null, sn: s.sn }))
  }
  shutDown(mode: 0 | 1) { return this.b.shutDownPageContainer(mode) }
}
