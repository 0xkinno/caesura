/**
 * End to end on a real site: the recorded run through the live engine in the browser.
 *   happy: hold, release, tap, undo, sent, summary.   stale: a message lands during the undo and the send is refused.
 *   CHROME=... BASE=https://caesura-kohl.vercel.app pnpm tsx scripts/e2e-desk.ts [happy|stale]
 */
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const BASE = process.env.BASE ?? 'http://127.0.0.1:4173'
const mode = process.argv[2] ?? 'happy'
const OUT = 'docs/shots'
mkdirSync(OUT, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox'] })
const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage()
await page.addInitScript('window.__name = (f) => f')
const errs: string[] = []
page.on('pageerror', (e) => errs.push(String(e)))
page.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) errs.push(m.text()) })
await page.goto(`${BASE}/desk`, { waitUntil: 'networkidle' })
const hud = () => page.locator('.hud').innerText()
const steps: string[] = []
const ok = (name: string, cond: boolean) => { steps.push(`${cond ? 'pass' : 'FAIL'} ${name}`); console.log(cond ? 'pass' : 'FAIL', name) }

const t0 = Date.now()
await page.getByRole('button', { name: 'Play the recorded run' }).click()
let sawEmptyWhileTalking = false, sawCard = false, sawCollapse = false, tapped = false, sent = false, refused = false, after = false, shot = 0
while (Date.now() - t0 < 100_000 && !(mode === 'happy' ? after : refused)) {
  await page.waitForTimeout(150)
  const t = (Date.now() - t0) / 1000
  const h = await hud()
  const phase = await page.locator('text=/phase (TALKING|IDLE|PAUSE|AFTER)/i').first().innerText().catch(() => '')
  if (/phase TALKING/i.test(phase) && /held/.test(h) && !/Dispatch/.test(h) && !sawEmptyWhileTalking) { sawEmptyWhileTalking = true; await page.screenshot({ path: `${OUT}/desk-talking.png` }) }
  if (/Dispatch/.test(h) && /tap send/.test(h)) {
    if (!sawCard) { sawCard = true; await page.screenshot({ path: `${OUT}/desk-card.png` }) }
    if (t > 30 && !tapped) {
      tapped = true
      await page.getByRole('button', { name: 'Tap', exact: true }).click()
      if (mode === 'stale') { await page.waitForTimeout(1200); await page.getByRole('button', { name: 'A new message arrives before you tap' }).click() }
    }
  } else if (sawCard && !/Dispatch/.test(h) && !tapped) sawCollapse = true
  if (tapped && /Sending in/.test(h) && !shot) { shot = 1; await page.screenshot({ path: `${OUT}/desk-undo.png` }) }
  if (/Sent to Dispatch/.test(h) && !sent) { sent = true; await page.screenshot({ path: `${OUT}/desk-sent.png` }) }
  if (/Changed: new message/.test(h) && !refused) { refused = true; await page.screenshot({ path: `${OUT}/desk-refused.png` }) }
  if (/While you talked/.test(h) && !after) { after = true; await page.screenshot({ path: `${OUT}/desk-after.png` }) }
}
ok('the display stayed empty (only the held count) while people talked', sawEmptyWhileTalking)
ok('a card appeared in a pause', sawCard)
ok('the card was hidden when speech resumed', sawCollapse)
if (mode === 'happy') { ok('one tap started the undo, then sent', sent); ok('the summary after the conversation appeared', after) }
else ok('a message before the tap refused the send and re-rendered the card', refused)
ok('no console errors', errs.length === 0)
if (errs.length) console.log(errs.join('\n'))
await browser.close()
process.exit(steps.some((s) => s.startsWith('FAIL')) ? 1 : 0)
