/**
 * Writes the Widget files and the network whitelist from PUBLIC_ORIGIN, so the endpoints never drift from the deploy.
 *   PUBLIC_ORIGIN=https://caesura-kohl.vercel.app pnpm tsx scripts/gen-widget.ts
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'

const origin = (process.env.PUBLIC_ORIGIN ?? 'https://caesura-kohl.vercel.app').replace(/\/+$/, '')
const dir = 'apps/glasses/public/widget'
mkdirSync(dir, { recursive: true })
const wj = (f: string, v: unknown) => writeFileSync(`${dir}/${f}`, JSON.stringify(v, null, 2) + '\n')

const response = { count: '// 2 unanswered', names: 'Omar, Sam', l1: 'Omar: Truck 4 wrong gate', l2: 'Sam: Driver 9 stuck', l3: '', l4: '', l5: '' }
wj('manifest.json', {
  layout: 'layout.json',
  config: { binding: { type: 'string', source: { localStorage: 'caesura.binding' }, required: true } },
  interval: { seconds: 300 },
  data: {
    interval: 300,
    endpoint: `${origin}/api/widget`,
    request: { method: 'GET', url: `${origin}/api/widget`, query: { binding: { from: 'config.binding' } } },
    responseMap: { count: '$.count', names: '$.names', l1: '$.l1', l2: '$.l2', l3: '$.l3', l4: '$.l4', l5: '$.l5' },
  },
  notify: { interval: 60, endpoint: `${origin}/api/notify` },
  defaultData: { config: { binding: 'preview' }, response },
  bindings: Object.fromEntries(['count', 'names', 'l1', 'l2', 'l3', 'l4', 'l5'].map((k) => [k, { from: `data.${k}` }])),
})
const text = (id: number, name: string, x: number, y: number, w: number, h: number) => ({ containerID: id, containerName: name, xPosition: x, yPosition: y, width: w, height: h, content: '' })
wj('layout.json', {
  card: { containerTotalNum: 2, textObject: [text(1, 'count', 16, 16, 320, 56), text(2, 'names', 16, 84, 320, 56)], imageObject: [] },
  expanded: {
    containerTotalNum: 6,
    textObject: [text(1, 'count', 24, 12, 528, 28), ...['l1', 'l2', 'l3', 'l4', 'l5'].map((n, i) => text(i + 2, n, 24, 52 + i * 44, 528, 28))],
    imageObject: [],
  },
})
wj('fixture.json', { config: { binding: 'preview' }, response })

// app.json: the one origin plus the Telegram web hosts (https and wss forms, confirmed from GramJS)
const app = JSON.parse(readFileSync('apps/glasses/app.json', 'utf8'))
const tg = ['pluto', 'venus', 'aurora', 'vesta', 'flora'].flatMap((h) => [`https://${h}.web.telegram.org`, `wss://${h}.web.telegram.org`])
const net = app.permissions.find((p: { name: string }) => p.name === 'network')
net.whitelist = [origin, ...tg]
writeFileSync('apps/glasses/app.json', JSON.stringify(app, null, 2) + '\n')
console.log('widget files and whitelist written for', origin)
