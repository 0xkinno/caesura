import type { GlassesBridge } from './bridge/types'

export interface ChatSetting {
  id: string
  title: string
  selected: boolean
  isDirect: boolean
  /** Replies to your messages here break through while someone speaks. */
  live: boolean
  /** An away note may be sent here, once per conversation. */
  awayAllowed: boolean
  /** Everything from this chat always gets through as a pip. */
  alwaysThrough: boolean
}

export interface Settings {
  holding: boolean
  chats: ChatSetting[]
  vips: string[]
  alwaysWords: string[]
  ringOnlyWhileTalking: boolean
  micSource: 'glasses' | 'phone'
  awayNoteEnabled: boolean
  awayAfterMin: number
  calendarUrl: string
  showPreviewsOnDashboard: boolean
  timerFallbackMin: number
  apiBase: string
  bindingCode: string
}

export const DEFAULT_SETTINGS: Settings = {
  holding: true,
  chats: [],
  vips: [],
  alwaysWords: ['urgent', 'call me'],
  ringOnlyWhileTalking: false,
  micSource: 'glasses',
  awayNoteEnabled: false,
  awayAfterMin: 10,
  calendarUrl: '',
  showPreviewsOnDashboard: false,
  timerFallbackMin: 10,
  apiBase: '',
  bindingCode: '',
}

const KEY = 'caesura.settings.v1'
const CHUNK = 40_000

/** Reads and writes through the SDK storage, the only persistence that survives in the Even WebView. */
export class SettingsStore {
  value: Settings = { ...DEFAULT_SETTINGS }
  private timer: ReturnType<typeof setTimeout> | null = null
  private listeners = new Set<(s: Settings) => void>()
  constructor(private readonly bridge: Pick<GlassesBridge, 'getStorage' | 'setStorage'>) {}

  async load(): Promise<Settings> {
    try {
      const raw = await readChunked(this.bridge, KEY)
      if (raw) this.value = { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<Settings>) }
    } catch {
      this.value = { ...DEFAULT_SETTINGS }
    }
    return this.value
  }

  update(patch: Partial<Settings>) {
    this.value = { ...this.value, ...patch }
    for (const l of this.listeners) l(this.value)
    // storage shares the BLE link: debounce writes
    if (this.timer) clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.flush(), 800)
  }

  async flush() {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    await writeChunked(this.bridge, KEY, JSON.stringify(this.value))
  }

  subscribe(cb: (s: Settings) => void) {
    this.listeners.add(cb)
    return () => this.listeners.delete(cb)
  }
}

/** Large values (a Telegram session, a long chat list) are split across keys. */
export async function writeChunked(b: Pick<GlassesBridge, 'setStorage'>, key: string, value: string): Promise<boolean> {
  const n = Math.max(1, Math.ceil(value.length / CHUNK))
  let ok = true
  for (let i = 0; i < n; i++) ok = (await b.setStorage(`${key}_${i}`, value.slice(i * CHUNK, (i + 1) * CHUNK))) && ok
  ok = (await b.setStorage(`${key}_n`, String(n))) && ok
  return ok
}
export async function readChunked(b: Pick<GlassesBridge, 'getStorage'>, key: string): Promise<string> {
  const n = Number((await b.getStorage(`${key}_n`)) || 0)
  let out = ''
  for (let i = 0; i < n; i++) out += await b.getStorage(`${key}_${i}`)
  return out
}
export { KEY as SETTINGS_KEY }
