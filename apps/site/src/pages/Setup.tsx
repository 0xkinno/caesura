import { useEffect, useRef } from 'react'
import { mountPhoneUi } from '@glasses/ui/phone'
import { Controller } from '@glasses/controller'
import { DeskBridge } from '@glasses/bridge/desk-bridge'
import { HttpApi } from '@glasses/api'
import { TelegramHub } from '@glasses/telegram/hub'
import { AccountAdapter, type LoginUi } from '@glasses/telegram/account'
import { BridgeSessionStore } from '@glasses/telegram/session-store'

export default function Setup() {
  const host = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!host.current) return
    const bridge = new DeskBridge()
    const hub = new TelegramHub()
    const controller = new Controller({ bridge, tg: hub, api: new HttpApi(location.origin) })
    const store = new BridgeSessionStore(bridge)
    let account: AccountAdapter | null = null
    let off = () => undefined as void
    void controller.start().then(async () => {
      const apiId = Number(import.meta.env.VITE_TG_API_ID ?? 0), apiHash = String(import.meta.env.VITE_TG_API_HASH ?? '')
      const connect = async (ui: LoginUi) => {
        if (!apiId || !apiHash) throw new Error('This build has no Telegram app identifiers yet.')
        account = new AccountAdapter({ apiId, apiHash, store, ui }); hub.attach(account); await account.connect(); return account
      }
      const disconnect = async () => { await account?.disconnect(); await store.clear(); account = null }
      if (host.current) off = mountPhoneUi(host.current, { settings: controller.settings, hub, controller, connect, disconnect, apiBase: location.origin })
    })
    return () => { off(); controller.stop() }
  }, [])
  return (
    <div className="wrap page">
      <div className="folio"><span className="label">Setup</span><span className="label">your own Telegram, in this browser</span></div>
      <h1 style={{ fontSize: 'clamp(36px,5vw,64px)', marginBottom: 16 }}>Connect your Telegram.</h1>
      <p className="lede">Your phone number, code and password go from this tab straight to Telegram over a WebSocket. The session stays in this browser's storage. To check, open the network panel: only Telegram hosts are contacted for messages. Our server sees nothing of your chats.</p>
      <div className="setup-host" ref={host} style={{ marginTop: 28 }} />
    </div>
  )
}
