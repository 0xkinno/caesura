/**
 * Quality gates 16.2, 16.4 and 16.5 on a running site: no console errors, no horizontal scroll, no overlapping text,
 * art never over text without pointer-events none and a lower stacking order, and axe with no serious issue.
 *   BASE=http://127.0.0.1:4173 pnpm tsx scripts/check-site.ts [--shots]
 */
import { chromium } from 'playwright'
import AxeBuilder from '@axe-core/playwright'
import { mkdirSync } from 'node:fs'

const BASE = process.env.BASE ?? 'http://127.0.0.1:4173'
const SHOTS = process.argv.includes('--shots')
const OUT = process.env.OUT ?? 'docs/shots'
const VPS = [[375, 812], [390, 844], [412, 915], [768, 1024], [1024, 1366], [1280, 800], [1440, 900], [1920, 1080]] as const
const PATHS = ['/', '/desk', '/proof', '/judge', '/setup']
const SHOT_VPS = new Set(['375x812', '1280x800', '1920x1080'])
mkdirSync(OUT, { recursive: true })

const problems: string[] = []
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? undefined, args: ['--no-sandbox'] })
for (const [w, h] of VPS) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: SHOT_VPS.has(`${w}x${h}`) ? 1 : 1 })
  for (const p of PATHS) {
    const page = await ctx.newPage()
    await page.addInitScript('window.__name = (f) => f') // tsx wraps functions with a helper the page does not have
    const errs: string[] = []
    page.on('console', (m) => { if (m.type() === 'error' && !/api\/health|favicon|Failed to load resource.*(404|405)/i.test(m.text())) errs.push(m.text()) })
    page.on('pageerror', (e) => errs.push(String(e)))
    await page.goto(BASE + p, { waitUntil: 'networkidle' })
    await page.waitForTimeout(p === '/' ? 2600 : 900)
    // reveal-on-scroll content only exists once it has been scrolled into view
    for (let y = 0; y < 12000; y += 500) { await page.evaluate((yy) => window.scrollTo(0, yy), y); await page.waitForTimeout(40) }
    await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(500)
    const r = await page.evaluate(() => {
      const issues: string[] = []
      const docW = document.documentElement.scrollWidth
      if (docW > innerWidth + 1) issues.push(`horizontal scroll: ${docW} > ${innerWidth}`)
      const vis = (e: Element) => { const s = getComputedStyle(e); const r = e.getBoundingClientRect(); return s.visibility !== 'hidden' && s.display !== 'none' && r.width > 2 && r.height > 2 && !e.closest('nav') && !e.closest('[aria-hidden=true]') }
      const leaves = [...document.querySelectorAll('h1,h2,h3,p,li,button,a.btn,label,td,th,span.label')].filter((e) => vis(e) && ![...e.children].some((c) => /^(P|H\d|LI|DIV|UL|OL|BUTTON|A)$/.test(c.tagName)) && (e.textContent ?? '').trim())
      const rects = leaves.map((e) => ({ e, r: e.getBoundingClientRect() }))
      for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i]!, b = rects[j]!
        if (a.e.contains(b.e) || b.e.contains(a.e)) continue
        const ix = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left), iy = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top)
        if (ix > 3 && iy > 3) issues.push(`overlap: "${(a.e.textContent ?? '').trim().slice(0, 24)}" and "${(b.e.textContent ?? '').trim().slice(0, 24)}"`)
      }
      for (const art of document.querySelectorAll('svg[data-art]')) {
        const ar = art.getBoundingClientRect()
        let pe = 'auto', z = 0, el: Element | null = art
        while (el && el !== document.body) { const s = getComputedStyle(el); if (s.pointerEvents === 'none') pe = 'none'; if (s.zIndex !== 'auto') z = Math.max(z, Number(s.zIndex)); el = el.parentElement }
        for (const { e, r } of rects) {
          const ix = Math.min(ar.right, r.right) - Math.max(ar.left, r.left), iy = Math.min(ar.bottom, r.bottom) - Math.max(ar.top, r.top)
          if (ix > 3 && iy > 3) {
            let tz = 0, te: Element | null = e
            while (te && te !== document.body) { const s = getComputedStyle(te); if (s.zIndex !== 'auto') tz = Math.max(tz, Number(s.zIndex)); te = te.parentElement }
            if (pe !== 'none' || z >= tz) issues.push(`art covers text without pointer-events none and a lower z-index: "${(e.textContent ?? '').trim().slice(0, 24)}"`)
          }
        }
      }
      return issues
    })
    for (const i of r) problems.push(`${w}x${h} ${p}: ${i}`)
    for (const e of errs) problems.push(`${w}x${h} ${p}: console error: ${e.slice(0, 160)}`)
    if (`${w}` === '1280' || `${w}` === '375') {
      const ax = await new AxeBuilder({ page }).analyze()
      for (const v of ax.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) problems.push(`${w}x${h} ${p}: axe ${v.impact} ${v.id} (${v.nodes.length}) ${v.nodes[0]?.html.slice(0, 80)}`)
    }
    if (SHOTS && SHOT_VPS.has(`${w}x${h}`)) await page.screenshot({ path: `${OUT}/${p === '/' ? 'landing' : p.slice(1)}-${w}x${h}.png`, fullPage: true })
    await page.close()
  }
  await ctx.close()
}
await browser.close()
const uniq = [...new Set(problems)]
console.log(uniq.length ? uniq.join('\n') : 'check-site: clean at 8 viewports')
console.log(`${uniq.length} problem(s)`)
process.exit(uniq.length ? 1 : 0)
