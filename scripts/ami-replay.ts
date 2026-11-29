/**
 * The proof that could fail. Replays real meeting timing against the engine and writes
 * docs/results/ami-<date>.json. Questions and decision rules are fixed in docs/FINDINGS.md.
 *   pnpm tsx scripts/ami-replay.ts [--limit N] [--rate 23/40] [--export result.json]
 */
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import * as K from '../packages/core/src/lull/constants'
import {
  POLICIES, REPLAY, addRaw, hashSeed, mulberry32, newRaw, parseRttm, poissonArrivals, replayMeeting, toMetrics,
  arrivalsFromTimestamps, type Meeting, type Policy, type Raw,
} from '../packages/core/src/replay'

const args = process.argv.slice(2)
const flag = (n: string) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined }
const limit = Number(flag('--limit') ?? 0)
const only = flag('--meetings')?.split(',')
const exportPath = flag('--export')
const out = flag('--out')

const dir = 'data/ami/rttm'
const files = readdirSync(dir).filter((f) => f.endsWith('.rttm')).sort()
let meetings: Meeting[] = files.flatMap((f) => parseRttm(readFileSync(join(dir, f), 'utf8')))
if (only) meetings = meetings.filter((m) => only.includes(m.id))
if (limit) meetings = meetings.slice(0, limit)

const RATES = [
  { label: 'scenario', perMinute: 23 / 40 },
  { label: 'x3', perMinute: (23 / 40) * 3 },
]

let exportStamps: number[] | null = null
if (exportPath) {
  const j = JSON.parse(readFileSync(exportPath, 'utf8')) as { messages?: { date_unixtime?: string; date?: string }[] }
  exportStamps = (j.messages ?? []).map((m) => (m.date_unixtime ? Number(m.date_unixtime) * 1000 : Date.parse(m.date ?? ''))).filter(Number.isFinite)
}

type Unit = { meeting: string; wearer: string; raw: Raw }
const agg: Record<string, Record<Policy, Raw>> = {}
const units: Record<string, Record<Policy, Unit[]>> = {}
const t0 = Date.now()
let done = 0
const totalUnits = meetings.reduce((n, m) => n + Object.keys(m.speakers).length, 0) * RATES.length

for (const rate of RATES) {
  agg[rate.label] = Object.fromEntries(POLICIES.map((p) => [p, newRaw()])) as Record<Policy, Raw>
  units[rate.label] = Object.fromEntries(POLICIES.map((p) => [p, [] as Unit[]])) as Record<Policy, Unit[]>
  for (const m of meetings) {
    for (const wearer of Object.keys(m.speakers)) {
      const seed = hashSeed(`${m.id}|${wearer}|${rate.label}`)
      const arr = exportStamps && rate.label === 'scenario' ? arrivalsFromTimestamps(exportStamps, m.durationMs, mulberry32(seed)) : poissonArrivals(mulberry32(seed), rate.perMinute, m.durationMs)
      for (const policy of POLICIES) {
        const raw = replayMeeting({ meeting: m, wearer, policy, arrivals: arr, seed })
        addRaw(agg[rate.label]![policy], raw)
        units[rate.label]![policy].push({ meeting: m.id, wearer, raw })
      }
      done++
      if (done % 50 === 0) process.stderr.write(`\r${done}/${totalUnits} units, ${((Date.now() - t0) / 1000).toFixed(0)} s`)
    }
  }
}
process.stderr.write('\n')

// bootstrap: difference in mid-speech rate between two policies, resampling meeting-wearer units
function bootstrap(a: Unit[], b: Unit[], n = 1000, seed = 12345) {
  const rng = mulberry32(seed)
  const diffs: number[] = []
  for (let k = 0; k < n; k++) {
    let oa = 0, da = 0, ob = 0, db = 0
    for (let i = 0; i < a.length; i++) {
      const j = Math.floor(rng() * a.length)
      oa += a[j]!.raw.overlapAnyMs; da += a[j]!.raw.displayMs
      ob += b[j]!.raw.overlapAnyMs; db += b[j]!.raw.displayMs
    }
    diffs.push((oa / (da || 1)) - (ob / (db || 1)))
  }
  diffs.sort((x, y) => x - y)
  return { lo: diffs[Math.floor(0.025 * n)]!, mid: diffs[Math.floor(0.5 * n)]!, hi: diffs[Math.floor(0.975 * n)]! }
}

const result: Record<string, unknown> = {}
for (const rate of RATES) {
  const metrics: Record<string, unknown> = {}
  for (const p of POLICIES) metrics[p] = toMetrics(agg[rate.label]![p])
  const u = units[rate.label]!
  result[rate.label] = {
    perMinute: rate.perMinute,
    metrics,
    roleVsEnergy: bootstrap(u['caesura-role'], u['caesura-energy']),
    worstMeetings: Object.fromEntries(
      (['caesura-role', 'caesura-energy'] as Policy[]).map((p) => [
        p,
        u[p]
          .filter((x) => x.raw.displayMs > 60_000)
          .map((x) => ({ meeting: x.meeting, wearer: x.wearer, midSpeechRate: x.raw.overlapAnyMs / x.raw.displayMs, releases: x.raw.releases }))
          .sort((a, b) => b.midSpeechRate - a.midSpeechRate)
          .slice(0, 5),
      ]),
    ),
  }
}

const dataHash = createHash('sha256').update(files.map((f) => readFileSync(join(dir, f))).reduce((a, b) => Buffer.concat([a, b]), Buffer.alloc(0))).digest('hex')
const stamp = new Date().toISOString().slice(0, 10)
const doc = {
  generatedAt: new Date().toISOString(),
  corpus: 'AMI Meeting Corpus speaker turns (manual annotations v1.6.2, via the BUT diarization setup), CC BY 4.0',
  dataSha256: dataHash,
  meetings: meetings.length,
  wearerMeetingPairs: meetings.reduce((n, m) => n + Object.keys(m.speakers).length, 0),
  meetingHours: meetings.reduce((n, m) => n + m.durationMs, 0) / 3_600_000,
  ownExport: exportStamps ? { messages: exportStamps.length, note: 'timestamps only, replayed at the scenario slot' } : null,
  constants: { ...K, REPLAY },
  rates: result,
  elapsedSeconds: (Date.now() - t0) / 1000,
  limits: 'Roles are annotation labels (an upper bound) except the noisy policies. Voiced windows are synthetic levels, so this tests turn and gap logic on real timing, not the audio front end.',
}
mkdirSync('docs/results', { recursive: true })
const path = out ?? `docs/results/ami-${stamp}.json`
writeFileSync(path, JSON.stringify(doc, null, 2) + '\n')
console.log('wrote', path, `${doc.meetings} meetings, ${doc.meetingHours.toFixed(1)} h, ${doc.elapsedSeconds.toFixed(0)} s`)
for (const rate of RATES) {
  console.log(`\n== rate ${rate.label}`)
  for (const p of POLICIES) {
    const m = toMetrics(agg[rate.label]![p])
    console.log(p.padEnd(22), 'midSpeech', (m.midSpeechDisplayRate * 100).toFixed(1) + '%', 'other', (m.midOtherSpeechRate * 100).toFixed(1) + '%', 'overlap s/h', m.midSpeechSecondsPerHour.toFixed(1), 'delayP50', m.holdDelayP50s.toFixed(0) + 's', 'P90', m.holdDelayP90s.toFixed(0) + 's', 'shownByEnd', (m.shownDuringMeetingShare * 100).toFixed(0) + '%', 'live', (m.liveCardShare * 100).toFixed(0) + '%', 'useful', (m.usefulPauseRate * 100).toFixed(0) + '%', 'missed', (m.missedLullRate * 100).toFixed(0) + '%', 'rel/h', m.releasesPerHour.toFixed(1))
  }
}
