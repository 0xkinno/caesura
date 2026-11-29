/**
 * Descriptive analysis for the next version: given that a silence has already lasted t seconds, how often does it last
 * at least 4 more? Computed on all 170 AMI meetings, split by the corpus's own train, dev and test lists.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { mergeIntervals, parseRttm } from '../packages/core/src/replay'

const dir = 'data/ami/rttm'
const lists: Record<string, Set<string>> = {}
for (const s of ['train', 'dev', 'test']) {
  try { lists[s] = new Set(readFileSync(`/tmp/claude-0/ami/AMI-diarization-setup/lists/${s}.meetings.txt`, 'utf8').split('\n').filter(Boolean)) } catch { lists[s] = new Set() }
}
const gapsBy: Record<string, number[]> = { all: [], train: [], dev: [], test: [] }
let hours = 0
for (const f of readdirSync(dir).filter((x) => x.endsWith('.rttm'))) {
  for (const m of parseRttm(readFileSync(join(dir, f), 'utf8'))) {
    hours += m.durationMs / 3_600_000
    // everyone's speech merged; a gap shorter than the 200 ms hangover is not a silence
    const u = mergeIntervals(Object.values(m.speakers).flat(), 200)
    for (let i = 0; i + 1 < u.length; i++) {
      const g = ((u[i + 1] as { s: number }).s - (u[i] as { e: number }).e) / 1000
      gapsBy.all!.push(g)
      for (const k of ['train', 'dev', 'test']) if (lists[k]!.has(m.id)) gapsBy[k]!.push(g)
    }
  }
}
const T = [1.2, 1.6, 2.0, 2.4, 3.0, 4.0]
const out: Record<string, unknown> = { meetingHours: +hours.toFixed(1), question: 'P(silence lasts at least 4 s more | it has already lasted t s)' }
for (const k of Object.keys(gapsBy)) {
  const g = gapsBy[k]!
  out[k] = { silences: g.length, byElapsed: T.map((t) => { const reach = g.filter((x) => x >= t); return { elapsedS: t, silencesReaching: reach.length, perHour: +(reach.length / hours).toFixed(1), pLastsFourMore: +(reach.filter((x) => x >= t + 4).length / Math.max(1, reach.length)).toFixed(3) } }) }
}
writeFileSync('docs/results/pause-survival.json', JSON.stringify(out, null, 2) + '\n')
const a = (out.all as { byElapsed: { elapsedS: number; perHour: number; pLastsFourMore: number }[] }).byElapsed
for (const r of a) console.log(`silence reached ${r.elapsedS} s: ${r.perHour}/h of meeting, ${(r.pLastsFourMore * 100).toFixed(0)}% last 4 s more`)
