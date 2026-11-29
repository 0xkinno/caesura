/**
 * Records the demo video on the live site with Playwright, then mixes generated narration and the conversation
 * audio with ffmpeg. Everything on screen is the real site; the voices and the Telegram are generated and scripted
 * and are labelled as such in the picture.
 *
 *   CHROME=/path/to/chrome BASE=https://caesura-kohl.vercel.app npx tsx scripts/video/make-video.mts
 */
import { chromium, type Page } from 'playwright'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'

const BASE = process.env.BASE ?? 'https://caesura-kohl.vercel.app'
const WORK = '/tmp/claude-0/video'
const REC = `${WORK}/rec`
const OUT = process.env.OUT ?? 'apps/site/public/caesura-demo.mp4'
mkdirSync(REC, { recursive: true })

const dur = (id: string) => Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', `${WORK}/n-${id}.wav`]).toString())
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox'] })
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, recordVideo: { dir: REC, size: { width: 1280, height: 720 } } })
await ctx.addInitScript(`
  window.__name = (f) => f
  document.addEventListener('DOMContentLoaded', () => {
    const st = document.createElement('style')
    st.textContent = '#cz-cap{position:fixed;left:50%;bottom:26px;transform:translateX(-50%);z-index:99999;max-width:78vw;padding:14px 22px;border-radius:16px;background:rgba(21,23,28,.9);color:#F4F1EA;font:500 22px/1.35 Satoshi,system-ui,sans-serif;text-align:center;box-shadow:0 18px 40px -18px rgba(0,0,0,.6);transition:opacity .25s}body.cz-nonav .nav{display:none!important}#cz-tag{position:fixed;right:14px;top:14px;z-index:99999;padding:6px 10px;border-radius:8px;background:rgba(21,23,28,.82);color:#7BF7BF;font:11px/1.2 "Departure Mono",ui-monospace,monospace;letter-spacing:.06em;text-transform:uppercase}'
    document.head.append(st)
    const c = document.createElement('div'); c.id = 'cz-cap'; c.style.opacity = '0'; document.body.append(c)
    const t = document.createElement('div'); t.id = 'cz-tag'; t.textContent = 'Generated voices / scripted Telegram / live engine'; document.body.append(t)
    window.__cap = (x) => { c.textContent = x; c.style.opacity = x ? '1' : '0' }
  })
`)
const page: Page = await ctx.newPage()
const t0 = Date.now()
const now = () => (Date.now() - t0) / 1000
const marks: { id: string; t: number }[] = []
const clips: { t: number }[] = []
const cap = (x: string) => page.evaluate((v) => (window as unknown as { __cap?: (s: string) => void }).__cap?.(v), x).catch(() => undefined)
const say = async (id: string, caption: string) => { marks.push({ id, t: now() }); await cap(caption) }
const hud = () => page.locator('.hud').innerText().catch(() => '')
// a DOM click does not scroll the page, which a Playwright click would, hiding the top of the display
const btn = (name: string) => ({ click: () => page.getByRole('button', { name, exact: true }).evaluate((el) => (el as HTMLElement).click()) })
const waitHud = async (re: RegExp, max: number, extra?: () => boolean) => {
  const end = Date.now() + max * 1000
  while (Date.now() < end) { const h = await hud(); if (re.test(h) && (!extra || extra())) return true; await sleep(100) }
  return false
}

// 1. hook
await page.goto(BASE + '/', { waitUntil: 'networkidle' })
await sleep(1200)
await say('hook', 'Every message, mid sentence.')
await sleep(7000)
await page.evaluate(() => window.scrollTo({ top: 640, behavior: 'smooth' }))
await sleep((dur('hook') - 7) * 1000 + 600)

// 2. name
await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }))
await say('name', 'CAESURA: your messages, without interrupting the person in front of you.')
await sleep(dur('name') * 1000 + 500)

// 3. the desk, happy path
await page.goto(BASE + '/desk', { waitUntil: 'networkidle' })
await page.evaluate(() => { document.body.classList.add('cz-nonav'); window.scrollTo(0, 0) })
await sleep(900)
await btn('Play the recorded run').click()
const playAt = now(); clips.push({ t: playAt })
await say('desk_start', 'The real engine, live in this tab. Two generated voices. The display stays empty.')
const sinceClick = () => now() - playAt
let card1 = false, tapped = false, sentSeen = false
for (;;) {
  const h = await hud()
  if (!card1 && sinceClick() < 30 && /tap send/.test(h) && sinceClick() > dur('desk_start') - 0.5) { card1 = true; await say('card1', 'A short pause: one card. Speech resumes and it is gone in 60 ms.') }
  if (!tapped && sinceClick() > 30 && /tap send/.test(h)) {
    await say('card2', 'A longer pause. One tap on the ring.')
    await sleep(1000)
    await btn('Tap').click(); tapped = true
    await sleep(700); await say('undo', 'Four seconds to change my mind.')
  }
  if (tapped && !sentSeen && /Sent to Dispatch/.test(h)) {
    sentSeen = true
    await btn('Pause the clip').click()
    await say('sent', 'Sent from her own account, threaded. A minute to retract.')
    await sleep(dur('sent') * 1000 + 300)
    await btn('Resume the clip').click()
  }
  if (/While you talked/.test(h)) { await say('after', 'The summary of everything that was held, best first.'); await sleep(dur('after') * 1000 + 600); break }
  if (sinceClick() > 110) throw new Error('happy path did not finish')
  await sleep(100)
}

// 4. break it: a message lands before the send
await btn('Restart').click()
await page.evaluate(() => window.scrollTo(0, 0))
await sleep(700)
await btn('Play the recorded run').click()
const play2 = now(); clips.push({ t: play2 })
await cap('Now break it.')
const since2 = () => now() - play2
while (since2() < 31.2) await sleep(100)
await say('stale_a', 'The card is up. I tap send.')
await waitHud(/tap send/, 12)
await sleep(500)
await btn('Tap').click()
await sleep(900)
await say('stale_b', 'A new message lands before the send goes out.')
await sleep(1500)
await btn('A new message arrives before you tap').click()
const ok = await waitHud(/Changed: new message/, 8)
if (ok) { await btn('Pause the clip').click(); await sleep(3600) }
await cap('')

// 5. the simulator frames
const frames = ['01-talking', '03-pause-card', '04-collapse-quiet', '06-undo', '07-sent', '08-after-summary'].map((n) => `/home/user/caesura/docs/sim/happy-${n}.png`).filter(existsSync)
const simHtml = `<!doctype html><meta charset=utf-8><body style="margin:0;background:#07110C;display:grid;place-items:center;height:100vh"><img id=f style="width:1152px;box-shadow:0 0 0 1px #33F59A55,0 0 60px #33F59A33"><script>const fr=${JSON.stringify(frames.map((f) => 'file://' + f))};let i=0;const el=document.getElementById('f');function n(){el.src=fr[i%fr.length];i++}n();setInterval(n,${Math.round((dur('sim') * 1000) / frames.length)})</script></body>`
writeFileSync(`${WORK}/sim.html`, simHtml)
await page.goto('file://' + `${WORK}/sim.html`)
await say('sim', 'The same app on the Even Hub simulator: empty while people talk, one card in the pause, sent, then the summary.')
await sleep(dur('sim') * 1000 + 400)

// 6. proof
await page.goto(BASE + '/proof', { waitUntil: 'networkidle' })
await page.evaluate(() => document.body.classList.remove('cz-nonav'))
await say('proof', 'Measured on 97 hours of real meetings. The misses are published too.')
const steps = 6
for (let i = 1; i <= steps; i++) { await page.evaluate((y) => window.scrollTo({ top: y, behavior: 'smooth' }), i * 330); await sleep((dur('proof') * 1000) / steps) }

// 7. close
await page.goto(BASE + '/', { waitUntil: 'networkidle' })
await page.evaluate(() => window.scrollTo({ top: 0 }))
await say('close', 'CAESURA. Open source, live now. caesura-kohl.vercel.app')
await sleep(dur('close') * 1000 + 800)
const total = now()
await ctx.close()
await browser.close()

// ---- mix: video + narration + the conversation audio under each desk run
const webm = readdirSync(REC).filter((f) => f.endsWith('.webm')).map((f) => `${REC}/${f}`).sort().pop()!
const inputs: string[] = ['-i', webm]
const filters: string[] = []
const labels: string[] = []
let idx = 1
const place = (file: string, t: number, vol: number) => {
  inputs.push('-i', file)
  const ms = Math.max(0, Math.round(t * 1000))
  filters.push(`[${idx}:a]adelay=${ms}|${ms},volume=${vol}[a${idx}]`)
  labels.push(`[a${idx}]`)
  idx++
}
for (const m of marks) place(`${WORK}/n-${m.id}.wav`, m.t, 1.0)
for (const c of clips) place('apps/site/public/demo/conversation.wav', c.t, 0.5)
filters.push(`${labels.join('')}amix=inputs=${labels.length}:normalize=0,alimiter=limit=0.95[aout]`)
mkdirSync('apps/site/public', { recursive: true })
execFileSync('ffmpeg', ['-y', ...inputs, '-filter_complex', filters.join(';'), '-map', '0:v', '-map', '[aout]', '-c:v', 'libx264', '-preset', 'medium', '-crf', '24', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-t', String(Math.min(total, 179)), '-movflags', '+faststart', OUT], { stdio: 'ignore' })
const secs = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', OUT]).toString())
// overlap check: narration clips must not collide
const spans = marks.map((m) => ({ id: m.id, a: m.t, b: m.t + dur(m.id) })).sort((x, y) => x.a - y.a)
for (let i = 1; i < spans.length; i++) if (spans[i]!.a < spans[i - 1]!.b - 0.05) console.log(`overlap: ${spans[i - 1]!.id} runs into ${spans[i]!.id} by ${(spans[i - 1]!.b - spans[i]!.a).toFixed(1)} s`)
console.log(`wrote ${OUT}, ${secs.toFixed(1)} s`)
console.log(marks.map((m) => `${m.id}@${m.t.toFixed(1)}`).join(' '))
