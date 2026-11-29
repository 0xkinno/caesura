import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { hashSeed, mulberry32, parseRttm, poissonArrivals, replayMeeting, toMetrics, arrivalsFromTimestamps, mergeIntervals, POLICIES } from '../src'

const meeting = parseRttm(readFileSync('data/ami/rttm/ES2002a.rttm', 'utf8'))[0]!

describe('replay', () => {
  it('parses a real AMI meeting', () => {
    expect(meeting.id).toBe('ES2002a')
    expect(Object.keys(meeting.speakers)).toHaveLength(4)
    expect(meeting.durationMs).toBeGreaterThan(10 * 60_000)
    for (const iv of Object.values(meeting.speakers)) for (let i = 1; i < iv.length; i++) expect(iv[i]!.s).toBeGreaterThan(iv[i - 1]!.e - 1)
  })
  it('merges overlapping intervals', () => {
    expect(mergeIntervals([{ s: 0, e: 5 }, { s: 3, e: 9 }, { s: 20, e: 30 }])).toEqual([{ s: 0, e: 9 }, { s: 20, e: 30 }])
  })
  it('poisson arrivals are seeded and near the stated rate', () => {
    const a = poissonArrivals(mulberry32(1), 23 / 40, 40 * 60_000)
    const b = poissonArrivals(mulberry32(1), 23 / 40, 40 * 60_000)
    expect(a).toEqual(b)
    let n = 0
    for (let s = 0; s < 40; s++) n += poissonArrivals(mulberry32(s + 100), 23 / 40, 40 * 60_000).length
    expect(n / 40).toBeGreaterThan(19)
    expect(n / 40).toBeLessThan(27)
  })
  it('arrivals from an export keep the exact spacing', () => {
    const base = 1_700_000_000_000
    const a = arrivalsFromTimestamps([base, base + 60_000, base + 90_000], 10 * 60_000, mulberry32(3))
    expect(a.map((x) => x.at)).toEqual([0, 60_000, 90_000])
  })
  it('same inputs give identical numbers (determinism)', () => {
    const wearer = Object.keys(meeting.speakers)[0]!
    const seed = hashSeed('x')
    const arr = poissonArrivals(mulberry32(seed), 23 / 40, meeting.durationMs)
    const a = replayMeeting({ meeting, wearer, policy: 'caesura-role', arrivals: arr, seed })
    const b = replayMeeting({ meeting, wearer, policy: 'caesura-role', arrivals: arr, seed })
    expect(JSON.stringify(a)).toBe(JSON.stringify(b))
  })
  it('holding beats showing on arrival, in both directions of the trade', () => {
    const wearer = Object.keys(meeting.speakers)[0]!
    const seed = hashSeed(`${meeting.id}|${wearer}|scenario`)
    const arr = poissonArrivals(mulberry32(seed), 23 / 40, meeting.durationMs)
    const m = Object.fromEntries(POLICIES.map((p) => [p, toMetrics(replayMeeting({ meeting, wearer, policy: p, arrivals: arr, seed }))])) as Record<string, ReturnType<typeof toMetrics>>
    expect(m['baseline']!.midSpeechDisplayRate).toBeGreaterThan(0.4)
    expect(m['caesura-role']!.midSpeechDisplayRate).toBeLessThan(m['baseline']!.midSpeechDisplayRate / 3)
    expect(m['caesura-energy']!.midSpeechDisplayRate).toBeLessThan(m['baseline']!.midSpeechDisplayRate / 3)
    // the price: holding delays messages
    expect(m['caesura-role']!.holdDelayP50s).toBeGreaterThan(m['baseline']!.holdDelayP50s)
  })
  it('no message is lost: everything held is eventually shown or delivered at the end', () => {
    const wearer = Object.keys(meeting.speakers)[1]!
    const seed = 7
    const arr = poissonArrivals(mulberry32(seed), 2, meeting.durationMs)
    const raw = replayMeeting({ meeting, wearer, policy: 'caesura-role', arrivals: arr, seed })
    expect(raw.delaysMs.length).toBe(raw.heldArrivals)
  })
})
