/**
 * Drives the running glasses simulator and saves a capture of every state, event driven so it stays in step
 * with the clip. Needs the simulator, a preview server and a virtual microphone (docs/PLATFORM_PROBE.md).
 *   pnpm tsx scripts/capture-sim.ts happy   (boot, talking, pip, pause card, collapse, undo, sent, after)
 *   pnpm tsx scripts/capture-sim.ts stale   (a new message lands during the undo: refused and re-rendered)
 */
import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'

const mode = process.argv[2] ?? 'happy'
const BASE = 'http://127.0.0.1:9898'
const OUT = 'docs/sim/raw'
mkdirSync(OUT, { recursive: true })
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const log: { t: number; msg: string }[] = []
let t0 = 0
const clip = () => (Date.now() - t0) / 1000

async function shot(name: string) {
  const r = await fetch(`${BASE}/api/screenshot/glasses`)
  writeFileSync(`${OUT}/${mode}-${name}.png`, Buffer.from(await r.arrayBuffer()))
  console.log(`[clip ${clip().toFixed(1)} s] captured ${name}`)
}
const input = (action: string) => fetch(`${BASE}/api/input`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action }) }).then((r) => r.json())
const later = (ms: number, fn: () => void | Promise<void>) => void setTimeout(() => void fn(), ms)

;(async () => {
  console.log('ping', await (await fetch(`${BASE}/api/ping`)).text())
  let lastId = 0
  const first = await (await fetch(`${BASE}/api/console`)).json() as { entries: { id: number; message: string }[] }
  for (const e of first.entries) lastId = Math.max(lastId, e.id)
  await fetch(`${BASE}/api/console`, { method: 'DELETE' })
  await sleep(300)
  await shot('00-boot')
  const play = spawn('paplay', ['--device=caesura_mic', 'apps/site/public/demo/conversation.wav'], { env: { ...process.env, XDG_RUNTIME_DIR: process.env.XDG_RUNTIME_DIR ?? '/tmp/claude-0/xdg' } })
  t0 = Date.now()
  const done: Record<string, boolean> = {}
  let releases = 0
  let sentSeen = false
  let afterSeen = false
  let lastRelease = 0

  const end = Date.now() + 110_000
  while (Date.now() < end && !(afterSeen && done['09'])) {
    const j = (await (await fetch(`${BASE}/api/console${lastId ? `?since_id=${lastId}` : ''}`)).json()) as { entries: { id: number; message: string }[] }
    for (const e of j.entries) {
      lastId = Math.max(lastId, e.id)
      if (!e.message.startsWith('[caesura]')) continue
      const t = clip()
      log.push({ t: +t.toFixed(2), msg: e.message })
      const m = e.message
      if (m.includes('IDLE to TALKING') && !done['01']) { done['01'] = true; later(900, () => shot('01-talking')) }
      if (m.includes('pip:') && !done['02'] && !m.includes('priority messages')) { done['02'] = true; later(500, () => shot('02-pip')) }
      if (m.includes('release:')) {
        releases++
        lastRelease = t
        if (t > 21 && t < 27 && !done['03']) { done['03'] = true; later(350, () => shot('03-pause-card')) }
        if (t > 32 && t < 41 && !done['05']) {
          done['05'] = true
          later(800, async () => { await shot('05-pause-card-long'); await input('click'); later(700, () => shot('06-undo')) })
        }
      }
      if (m.includes('PAUSE to TALKING') && done['03'] && !done['04']) { done['04'] = true; later(150, () => shot('04-collapse-quiet')) }
      if (mode === 'stale' && m.includes('refused:') && !done['07']) { done['07'] = true; later(500, () => shot('07-refused-rerender')); later(1500, () => { afterSeen = true; done['09'] = true }) }
      if (mode !== 'stale' && m.includes('sent:') && !sentSeen) { sentSeen = true; later(500, () => shot('07-sent')) }
      if (mode !== 'stale' && m.includes('after:') && !afterSeen) { afterSeen = true; later(900, async () => { await shot('08-after-summary'); await input('down'); await sleep(600); await shot('09-after-next'); done['09'] = true }) }
    }
    await sleep(120)
  }
  await sleep(1500)
  play.kill()
  writeFileSync(`${OUT}/${mode}-console.json`, JSON.stringify(log, null, 1))
  console.log('releases', releases, 'last', lastRelease.toFixed(1), 'clip', clip().toFixed(0), 's')
  process.exit(0)
})().catch((e) => { console.error(e); process.exit(1) })
