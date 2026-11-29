import type { Role } from '@caesura/core'

/** One container of the glasses page. All text, all left aligned, brightness 0 to 4. */
export interface ContainerSpec {
  id: number
  name: string
  x: number
  y: number
  w: number
  h: number
  content: string
  capture?: boolean
  /** 0 to 4, SDK 0.0.14+. 1 is the dimmest level used for the quiet status line. */
  brightness?: number
}

export interface MenuItemSpec {
  id: number
  label: string
}

export interface PageSpec {
  containers: ContainerSpec[]
  menu?: MenuItemSpec[]
}

/** The only events the app understands. The real bridge and the desk bridge both produce these. */
export type HubEvent =
  | { kind: 'tap'; source: number }
  | { kind: 'double'; source: number }
  | { kind: 'hold-start'; source: number }
  | { kind: 'hold-end'; source: number }
  | { kind: 'swipe-up' }
  | { kind: 'swipe-down' }
  | { kind: 'menu'; itemId: number }
  | { kind: 'fg-enter' }
  | { kind: 'fg-exit' }
  | { kind: 'sys-exit' }
  | { kind: 'abnormal-exit' }
  | { kind: 'audio'; pcm: Uint8Array; role: Role; direction: number | null; source: 'glasses' | 'phone' }

export interface DeviceState {
  connected: boolean
  isWearing: boolean | null
  batteryLevel: number | null
  sn: string | null
}

/** What the app needs from the host. */
export interface GlassesBridge {
  /** Called exactly once. Returns false when the host refused the page. */
  createPage(spec: PageSpec): Promise<boolean>
  rebuildPage(spec: PageSpec): Promise<boolean>
  /** In place, flicker free. Content up to 2000 characters. */
  setText(id: number, name: string, content: string): Promise<boolean>
  onEvent(cb: (e: HubEvent) => void): () => void
  audioControl(on: boolean, source: 'glasses' | 'phone'): Promise<boolean>
  getStorage(key: string): Promise<string>
  setStorage(key: string, value: string): Promise<boolean>
  getDevice(): Promise<DeviceState>
  onDevice(cb: (d: DeviceState) => void): () => void
  shutDown(mode: 0 | 1): Promise<boolean>
  readonly kind: 'even' | 'desk' | 'test'
}

export const SCREEN_W = 576
export const SCREEN_H = 288
export const CONTAINER_NAMES = { pip: 'pip', card: 'card', status: 'status' } as const
export const IDS = { pip: 1, card: 2, status: 3 } as const
export const EVENT_SOURCE = { none: 0, glassesRight: 1, ring: 2, glassesLeft: 3 } as const
