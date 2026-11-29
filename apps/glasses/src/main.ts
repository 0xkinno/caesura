import { Controller } from './controller'
import { HttpApi } from './api'
import { TelegramHub } from './telegram/hub'
import { AccountAdapter, type LoginUi } from './telegram/account'
import { BridgeSessionStore } from './telegram/session-store'
import { RealBridge } from './bridge/real'
import { DeskBridge } from './bridge/desk-bridge'
import { mountPhoneUi } from './ui/phone'
import type { GlassesBridge } from './bridge/types'
import { armDemoScript, armStaleOnUndo, makeDemo } from './demo'

const params = new URLSearchParams(location.search)

async function pickBridge(): Promise<GlassesBridge> {
  if (params.get('desk') === '1') return new DeskBridge()
  // Outside the Even app the host never answers. Do not hang: say so and fall back to the desk bridge.
  const real = await Promise.race([RealBridge.connect(), new Promise<null>((r) => setTimeout(() => r(null), 4000))])
  return real ?? new DeskBridge()
}

async function boot() {
  const root = document.getElementById('app') as HTMLElement
  const bridge = await pickBridge()
  const hub = new TelegramHub()
  const apiBase = (import.meta.env.VITE_API_BASE as string | undefined) ?? location.origin
  const demo = params.get('demo') === '1' ? makeDemo() : null
  const api = demo ? demo.api : new HttpApi(apiBase)
  if (demo) hub.attach(demo.tg)
  const controller = new Controller({ bridge, tg: hub, api, onLog: (a) => console.info(`[caesura] ${a.kind}: ${a.detail}`) })
  await controller.start()
  if (demo) {
    // a scripted Telegram, labelled as such: messages arrive in step with whatever is played into the microphone
    controller.settings.update({ chats: [{ id: 'dispatch', title: 'Dispatch', selected: true, isDirect: false, live: false, awayAllowed: true, alwaysThrough: false }], showPreviewsOnDashboard: true })
    armDemoScript(controller, demo.tg)
    if (params.get('stale') === '1') armStaleOnUndo(controller, demo.tg)
  }

  const apiId = Number(import.meta.env.VITE_TG_API_ID ?? 0)
  const apiHash = String(import.meta.env.VITE_TG_API_HASH ?? '')
  const store = new BridgeSessionStore(bridge)
  let account: AccountAdapter | null = null
  const connect = async (ui: LoginUi) => {
    if (!apiId || !apiHash) throw new Error('This build has no Telegram app identifiers. Set VITE_TG_API_ID and VITE_TG_API_HASH.')
    account = new AccountAdapter({ apiId, apiHash, store, ui })
    hub.attach(account)
    await account.connect()
    return account
  }
  const disconnect = async () => { await account?.disconnect(); await store.clear(); account = null }

  // A saved session resumes without asking for anything.
  if (!demo && (await store.load()) && apiId) {
    connect({ ask: () => new Promise<string>(() => {}), error: () => undefined }).catch(() => undefined)
  }
  mountPhoneUi(root, { settings: controller.settings, hub, controller, connect, disconnect, apiBase })
  ;(window as unknown as { __caesura: unknown }).__caesura = { controller, bridge, hub }
  window.addEventListener('beforeunload', () => { void bridge.audioControl(false, 'glasses') })
}

if (params.get('probe') === '1') {
  const { runProbe } = await import('./probe')
  await runProbe()
} else {
  await boot()
}
