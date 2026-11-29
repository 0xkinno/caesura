import type { DeviceState, GlassesBridge, HubEvent, PageSpec } from './types'

/** In memory bridge for tests and for the desk. Records every write so tests can assert on the frames. */
export class TestBridge implements GlassesBridge {
  readonly kind: 'test' | 'desk' = 'test'
  page: PageSpec | null = null
  text = new Map<number, string>()
  writes: { id: number; content: string; at: number }[] = []
  rebuilds = 0
  creates = 0
  storage = new Map<string, string>()
  audioOn = false
  audioSource: 'glasses' | 'phone' | null = null
  audioDenied = false
  device: DeviceState = { connected: true, isWearing: true, batteryLevel: 100, sn: 'TEST-SN' }
  shutdowns: number[] = []
  private listeners = new Set<(e: HubEvent) => void>()
  private devListeners = new Set<(d: DeviceState) => void>()
  /** optional hook so a desk can mirror renders */
  onRender: ((id: number, content: string) => void) | null = null
  now: () => number = () => Date.now()
  failWrites = false

  async createPage(spec: PageSpec) {
    this.creates++
    this.page = spec
    for (const c of spec.containers) this.text.set(c.id, c.content)
    for (const c of spec.containers) this.onRender?.(c.id, c.content)
    return true
  }
  async rebuildPage(spec: PageSpec) {
    this.rebuilds++
    this.page = spec
    for (const c of spec.containers) { this.text.set(c.id, c.content); this.onRender?.(c.id, c.content) }
    return true
  }
  async setText(id: number, _name: string, content: string) {
    if (this.failWrites) return false
    this.text.set(id, content)
    this.writes.push({ id, content, at: this.now() })
    this.onRender?.(id, content)
    return true
  }
  onEvent(cb: (e: HubEvent) => void) { this.listeners.add(cb); return () => this.listeners.delete(cb) }
  emit(e: HubEvent) { for (const l of [...this.listeners]) l(e) }
  async audioControl(on: boolean, source: 'glasses' | 'phone') {
    if (on && this.audioDenied) return false
    this.audioOn = on
    this.audioSource = on ? source : null
    return true
  }
  async getStorage(k: string) { return this.storage.get(k) ?? '' }
  async setStorage(k: string, v: string) { this.storage.set(k, v); return true }
  async getDevice() { return this.device }
  onDevice(cb: (d: DeviceState) => void) { this.devListeners.add(cb); return () => this.devListeners.delete(cb) }
  setDevice(d: Partial<DeviceState>) { this.device = { ...this.device, ...d }; for (const l of [...this.devListeners]) l(this.device) }
  async shutDown(mode: 0 | 1) { this.shutdowns.push(mode); return true }
  contents() { return { pip: this.text.get(1) ?? '', card: this.text.get(2) ?? '', status: this.text.get(3) ?? '' } }
}
