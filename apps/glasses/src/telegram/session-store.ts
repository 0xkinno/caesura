import { readChunked, writeChunked } from '../settings'
import type { GlassesBridge } from '../bridge/types'
import type { SessionStore } from './account'

const KEY = 'caesura.tg.session'

/** The Telegram session lives in SDK storage only: the one store that survives in the Even WebView, and never our server. */
export class BridgeSessionStore implements SessionStore {
  constructor(private readonly bridge: Pick<GlassesBridge, 'getStorage' | 'setStorage'>) {}
  load() { return readChunked(this.bridge, KEY) }
  async save(s: string) { await writeChunked(this.bridge, KEY, s) }
  async clear() { await writeChunked(this.bridge, KEY, '') }
}
