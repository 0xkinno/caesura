/**
 * Measures the REAL audio front end (30 ms windows, loudness, crossing rate, adaptive floor) against a known
 * timeline: six generated two-voice conversations. Publishes precision, recall, onset delay and every miss.
 *   pnpm tsx scripts/vad-agreement.ts
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { Windower, bytesToInt16, control, initialState, step, WIN_MS, type EngineEvent, type Role } from '../packages/core/src'

interface Ann { generated: boolean; voices: Record<string, string>; durationSec: number; segments: { role: Role; start: number; end: number }[] }

function readWav(path: string): Int16Array {
  const b = readFileSync(path)
  let off = 12
  while (off + 8 <= b.length) {
    const id = b.toString('ascii', off, off + 4)
    const size = b.readUInt32LE(off + 4)
    if (id === 'data') return bytesToInt16(new Uint8Array(b.buffer, b.byteOffset + off + 8, size))
    off += 8 + size + (size % 2)
  }
  throw new Error('no data chunk')
}

const dir = 'data/generated'
const files = readdirSync(dir).filter((f) => /^conv-\d+\.json$/.test(f)).sort()
const rows: Record<string, unknown>[] = []
const T = { tp: 0, fp: 0, fn: 0 }
const onsets: number[] = []
const misses: string[] = []
let midSpeechMs = 0, displayMs = 0, releasesInSpeech = 0, releases = 0

for (const f of files) {
  const ann = JSON.parse(readFileSync(`${dir}/${f}`, 'utf8')) as Ann
  const pcm = readWav(`${dir}/${f.replace('.json', '.wav')}`)
  const inSpeech = (ms: number) => ann.segments.some((s) => ms >= s.start * 1000 && ms < s.end * 1000)
  const roleAt = (ms: number): Role => ann.segments.find((s) => ms >= s.start * 1000 && ms < s.end * 1000)?.role ?? 'unknown'

  for (const mode of ['role', 'energy'] as const) {
    const wd = new Windower(0)
    let st = control(initialState(), { type: 'waiting', n: 3 }, 0).state
    const events: EngineEvent[] = []
    const predicted: boolean[] = []
    for (let i = 0; i * 1600 < pcm.length; i++) {
      const frame = pcm.subarray(i * 1600, i * 1600 + 1600)
      const role: Role = mode === 'role' ? roleAt(i * 100 + 50) : 'unknown'
      for (const w of wd.push(frame, role, null)) {
        const r = step(st, w)
        st = r.state
        for (const e of r.events) events.push(e)
      }
    }
    const segs = events.filter((e): e is Extract<EngineEvent, { kind: 'segment' }> => e.kind === 'segment').map((e) => e.seg)
    const nWin = Math.floor(pcm.length / 480)
    for (let w = 0; w < nWin; w++) {
      const mid = w * WIN_MS + WIN_MS / 2
      predicted.push(segs.some((s) => mid >= s.startMs && mid < s.endMs))
    }
    if (mode === 'role') {
      let tp = 0, fp = 0, fn = 0
      for (let w = 0; w < nWin; w++) {
        const truth = inSpeech(w * WIN_MS + WIN_MS / 2)
        if (truth && predicted[w]) tp++
        else if (!truth && predicted[w]) fp++
        else if (truth && !predicted[w]) fn++
      }
      T.tp += tp; T.fp += fp; T.fn += fn
      for (const s of ann.segments) {
        const hit = segs.find((g) => g.endMs > s.start * 1000 && g.startMs < s.end * 1000)
        if (!hit) { misses.push(`${f}: utterance at ${s.start}s (${s.role}) not detected`); continue }
        onsets.push(hit.startMs - s.start * 1000)
      }
      const split = ann.segments.filter((s) => segs.filter((g) => g.endMs > s.start * 1000 && g.startMs < s.end * 1000).length > 1).length
      if (split) misses.push(`${f}: ${split} utterance(s) split into more than one segment by an internal pause`)
      rows.push({ file: f, voices: ann.voices, utterances: ann.segments.length, engineSegments: segs.length, precision: +(tp / Math.max(1, tp + fp)).toFixed(3), recall: +(tp / Math.max(1, tp + fn)).toFixed(3) })
    }
    // what a card would have done on this audio: shown up to 4 s, hidden at the next voiced window
    const rel = events.filter((e): e is Extract<EngineEvent, { kind: 'release' }> => e.kind === 'release')
    const cols = events.filter((e) => e.kind === 'collapse').map((e) => (e as { atMs: number }).atMs)
    if (mode === 'role') {
      for (const r of rel) {
        releases++
        if (inSpeech(r.atMs - 30)) releasesInSpeech++
        const col = cols.find((c) => c >= r.atMs)
        const end = Math.min(r.atMs + 4000, col !== undefined ? col + 250 : r.atMs + 4000)
        displayMs += end - r.atMs
        for (let t = r.atMs; t < end; t += 10) if (inSpeech(t)) midSpeechMs += 10
      }
    }
  }
}
const p = T.tp / Math.max(1, T.tp + T.fp)
const r = T.tp / Math.max(1, T.tp + T.fn)
onsets.sort((a, b) => a - b)
const out = {
  generatedAt: new Date().toISOString(),
  what: 'Real audio front end (windowing, adaptive floor, voiced test, hangover) against six generated two-voice conversations. Roles are the annotation labels.',
  conversations: files.length,
  frameLevel: { precision: +p.toFixed(3), recall: +r.toFixed(3), f1: +((2 * p * r) / (p + r)).toFixed(3), windows: T.tp + T.fp + T.fn },
  onsetDelayMs: { median: onsets[Math.floor(onsets.length / 2)], p90: onsets[Math.floor(onsets.length * 0.9)], max: onsets[onsets.length - 1] },
  cards: { releases, releasesStartedInsideSpeech: releasesInSpeech, displayMs, midSpeechMs, midSpeechRate: +(midSpeechMs / Math.max(1, displayMs)).toFixed(3) },
  perConversation: rows,
  misses,
}
writeFileSync('docs/results/vad-agreement.json', JSON.stringify(out, null, 2) + '\n')
console.log(JSON.stringify({ ...out, perConversation: undefined, misses: misses.length }, null, 1))
for (const m of misses) console.log('miss:', m)
