import {
  waitForEvenAppBridge, AudioInputSource, OsEventTypeList, CreateStartUpPageContainer,
  TextContainerProperty, TextContainerUpgrade, MenuContainerProperty, MenuItemProperty,
} from '@evenrealities/even_hub_sdk'
import * as sdk from '@evenrealities/even_hub_sdk'

/**
 * Platform probe (G5). Loaded with ?probe=1. Logs every fact it learns with a [probe] prefix so the
 * simulator console endpoint and the on-glasses text both carry the evidence for docs/PLATFORM_PROBE.md.
 */
export async function runProbe() {
  const out: string[] = []
  const log = (k: string, v: unknown) => {
    const line = `[probe] ${k} ${typeof v === 'string' ? v : JSON.stringify(v)}`
    console.log(line)
    out.push(line)
  }
  const bridge = await waitForEvenAppBridge()
  const t = new TextContainerProperty({
    xPosition: 0, yPosition: 0, width: 576, height: 288,
    containerID: 1, containerName: 'probe', content: 'probe', isEventCapture: 1,
  })
  const menu = new MenuContainerProperty({ menuItems: [new MenuItemProperty({ itemName: 'Probe item', itemID: 1 })] })
  const res = await bridge.createStartUpPageContainer(new CreateStartUpPageContainer({ containerTotalNum: 1, textObject: [t], menuObject: menu }))
  log('startup', { result: res })
  log('sdk-exports', Object.keys(sdk).filter((k) => /background|restore|snapshot/i.test(k)))
  log('bg api', typeof (globalThis as any).setBackgroundState)

  const stats = { frames: 0, bytes: 0, roles: {} as Record<string, number>, dirs: {} as Record<string, number>, first: 0, sizes: {} as Record<string, number>, maxAbs: 0 }
  const sysLog: string[] = []
  bridge.onEvenHubEvent((ev) => {
    const a = ev.audioEvent
    if (a) {
      stats.frames++
      stats.bytes += a.audioPcm.length
      if (!stats.first) stats.first = performance.now()
      stats.roles[String(a.speakerRole)] = (stats.roles[String(a.speakerRole)] ?? 0) + 1
      stats.dirs[String(a.direction)] = (stats.dirs[String(a.direction)] ?? 0) + 1
      stats.sizes[String(a.audioPcm.length)] = (stats.sizes[String(a.audioPcm.length)] ?? 0) + 1
      for (let i = 0; i + 1 < a.audioPcm.length; i += 2) {
        const lo = a.audioPcm[i] ?? 0, hi = a.audioPcm[i + 1] ?? 0
        const v = ((hi << 8) | lo) << 16 >> 16
        if (Math.abs(v) > stats.maxAbs) stats.maxAbs = Math.abs(v)
      }
    }
    const s = ev.sysEvent
    if (s) {
      const line = `type=${s.eventType ?? 0} source=${s.eventSource ?? 0} (${OsEventTypeList[s.eventType ?? 0] ?? '?'})`
      sysLog.push(line)
      log('sys', line)
    }
    if (ev.textEvent) log('text', ev.textEvent)
    if (ev.listEvent) log('list', ev.listEvent)
    if (ev.menuItemClickEvent) log('menu-click', ev.menuItemClickEvent)
  })
  try { log('audio-start', await bridge.audioControl(true, AudioInputSource.Glasses)) } catch (e) { log('audio-start-error', String(e)) }
  setInterval(() => log('audio', { ...stats, perSec: +(stats.frames / ((performance.now() - stats.first) / 1000 || 1)).toFixed(2) }), 3000)
  try { log('device', await bridge.getDeviceInfo()) } catch (e) { log('device-error', String(e)) }

  // write latency series: 20 textContainerUpgrade calls
  const lat: number[] = []
  for (let i = 0; i < 20; i++) {
    const t0 = performance.now()
    await bridge.textContainerUpgrade(new TextContainerUpgrade({ containerID: 1, containerName: 'probe', content: `write ${i}` }))
    lat.push(Math.round(performance.now() - t0))
  }
  log('write-latency-ms', { samples: lat, mean: lat.reduce((a, b) => a + b, 0) / lat.length })

  // WSS reachability to Telegram web DC
  for (const host of ['venus', 'pluto', 'aurora', 'vesta', 'flora']) {
    try {
      const ws = new WebSocket(`wss://${host}.web.telegram.org/apiws`, 'binary')
      await new Promise<void>((resolve) => {
        const to = setTimeout(() => { log(`wss ${host}`, 'timeout'); resolve() }, 8000)
        ws.onopen = () => { clearTimeout(to); log(`wss ${host}`, 'open'); ws.close(); resolve() }
        ws.onerror = () => { clearTimeout(to); log(`wss ${host}`, 'error'); resolve() }
      })
    } catch (e) { log(`wss ${host}`, `throw ${String(e)}`) }
  }
  await bridge.textContainerUpgrade(new TextContainerUpgrade({ containerID: 1, containerName: 'probe', content: 'probe done' }))
  log('done', true)
  return out
}
