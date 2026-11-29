/** Gate 16.6: no em or en dashes, no emoji, no hype words, none of the banned story words. */
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs'
import { join } from 'node:path'

const roots = ['README.md', 'PITCH.md', 'PROGRESS.md', 'MILESTONES.md', 'SUBMISSION_DORAHACKS.md', 'TASK.md', 'docs', 'apps/site/src', 'apps/glasses/src', 'api', 'packages/core/src', 'scripts']
const SKIP = new Set(['node_modules', 'results', 'sim', 'shots', 'raw', 'brand'])
const STORY = /\b(fictional|fiction|persona|imaginary|made-up)\b/i
const HYPE = new RegExp('\\b(' + ['revolution\\w+', 'seam' + 'less\\w*', 'cutting-' + 'edge', 'game-' + 'changing', 'supercharge', 'effort' + 'less\\w*', 'next-' + 'gen', 'unleash', 'empower', 'world-' + 'class', 'blazing'].join('|') + ')\\b', 'i')
const DASH = /[\u2013\u2014]/
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{1F000}-\u{1F2FF}]/u
const SCENARIO_OK = new Set(['docs/EVIDENCE.md', 'docs/PROOF.md', 'docs/FINDINGS.md', 'scripts/check-copy.ts'])

const files: string[] = []
const walk = (p: string) => {
  if (!existsSync(p)) return
  const st = statSync(p)
  if (st.isDirectory()) { for (const f of readdirSync(p)) if (!SKIP.has(f)) walk(join(p, f)) }
  else if (/\.(md|ts|tsx|json|html|css)$/.test(p) && !/\.test\.ts$/.test(p) && !/FACTS\.json|package\.json|lock/.test(p)) files.push(p)
}
roots.forEach(walk)
const bad: string[] = []
for (const f of files) {
  if (f === 'scripts/check-copy.ts') continue // its own word lists
  const lines = readFileSync(f, 'utf8').split('\n')
  lines.forEach((l, i) => {
    if (DASH.test(l)) bad.push(`${f}:${i + 1} dash`)
    if (EMOJI.test(l)) bad.push(`${f}:${i + 1} emoji`)
    if (HYPE.test(l)) bad.push(`${f}:${i + 1} hype word: ${l.match(HYPE)![0]}`)
    if (STORY.test(l) && !SCENARIO_OK.has(f)) bad.push(`${f}:${i + 1} banned word: ${l.match(STORY)![0]}`)
  })
}
console.log(bad.length ? bad.join('\n') : `check-copy: clean (${files.length} files)`)
process.exit(bad.length ? 1 : 0)
