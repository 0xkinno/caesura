import { MIN_DB, WIN_MS, WIN_SAMPLES } from './constants'
import type { Role, Win } from './engine'

/** Level of one block of samples in dBFS (full scale = 32768). */
export function rmsDbOf(samples: Int16Array, start = 0, end = samples.length): number {
  const n = end - start
  if (n <= 0) return MIN_DB
  let acc = 0
  for (let i = start; i < end; i++) {
    const v = samples[i] ?? 0
    acc += v * v
  }
  const rms = Math.sqrt(acc / n)
  if (rms < 1) return MIN_DB
  return Math.max(MIN_DB, 20 * Math.log10(rms / 32768))
}

/** Share of adjacent samples that change sign. */
export function zcrOf(samples: Int16Array, start = 0, end = samples.length): number {
  const n = end - start
  if (n < 2) return 0
  let c = 0
  let prev = samples[start] ?? 0
  for (let i = start + 1; i < end; i++) {
    const v = samples[i] ?? 0
    if ((prev >= 0 && v < 0) || (prev < 0 && v >= 0)) c++
    prev = v
  }
  return c / (n - 1)
}

/** Convert s16le bytes (as delivered by the host) to samples. Odd trailing byte is dropped. */
export function bytesToInt16(bytes: Uint8Array): Int16Array {
  const n = bytes.length >> 1
  const out = new Int16Array(n)
  for (let i = 0; i < n; i++) {
    const lo = bytes[2 * i] ?? 0
    const hi = bytes[2 * i + 1] ?? 0
    const v = (hi << 8) | lo
    out[i] = v >= 0x8000 ? v - 0x10000 : v
  }
  return out
}

/** Split one buffer into whole 480-sample windows. A short remainder is dropped (use Windower to keep it). */
export function frameToWins(pcm: Int16Array, t0Ms: number, role: Role, direction: number | null): Win[] {
  const out: Win[] = []
  const count = Math.floor(pcm.length / WIN_SAMPLES)
  for (let k = 0; k < count; k++) {
    const a = k * WIN_SAMPLES
    const b = a + WIN_SAMPLES
    out.push({ tMs: t0Ms + k * WIN_MS, rmsDb: rmsDbOf(pcm, a, b), zcr: zcrOf(pcm, a, b), role, direction })
  }
  return out
}

/**
 * Stateful re-chunker: host frames of any length become exact 30 ms windows, keeping the remainder
 * for the next frame. Time is derived from the sample count, never from a clock, so jitter in
 * delivery cannot move a window. A window takes the role and direction of the frame that completes it.
 * Only loudness, crossing rate and the role label are kept. The samples are discarded here.
 */
export class Windower {
  private carry: Int16Array = new Int16Array(0)
  private samplesSeen = 0
  constructor(private readonly startMs = 0) {}

  push(pcm: Int16Array, role: Role, direction: number | null): Win[] {
    let buf: Int16Array
    if (this.carry.length) {
      buf = new Int16Array(this.carry.length + pcm.length)
      buf.set(this.carry, 0)
      buf.set(pcm, this.carry.length)
    } else buf = pcm
    const whole = Math.floor(buf.length / WIN_SAMPLES)
    const out: Win[] = []
    for (let k = 0; k < whole; k++) {
      const a = k * WIN_SAMPLES
      const b = a + WIN_SAMPLES
      const tMs = this.startMs + ((this.samplesSeen + a) * 1000) / 16_000
      out.push({ tMs, rmsDb: rmsDbOf(buf, a, b), zcr: zcrOf(buf, a, b), role, direction })
    }
    const used = whole * WIN_SAMPLES
    this.carry = buf.slice(used)
    this.samplesSeen += used
    return out
  }

  pending(): number {
    return this.carry.length
  }
}
