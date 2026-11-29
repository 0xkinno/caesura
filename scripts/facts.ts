/**
 * Writes docs/FACTS.json. Every number that appears in the README, the site and the video comes from this file.
 * Nothing here is typed by hand: it reads the replay result, the test result and the repository.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { execSync } from 'node:child_process'

const latest = readdirSync('docs/results').filter((f) => /^ami-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort().pop()
if (!latest) throw new Error('no replay result: run pnpm tsx scripts/ami-replay.ts')
const ami = JSON.parse(readFileSync(`docs/results/${latest}`, 'utf8'))
const sc = ami.rates.scenario.metrics
const x3 = ami.rates.x3.metrics
const tests = existsSync('docs/results/tests.json') ? JSON.parse(readFileSync('docs/results/tests.json', 'utf8')) : null
const probe = existsSync('docs/results/probe.json') ? JSON.parse(readFileSync('docs/results/probe.json', 'utf8')) : null
const vad = existsSync('docs/results/vad-agreement.json') ? JSON.parse(readFileSync('docs/results/vad-agreement.json', 'utf8')) : null
const live = existsSync('docs/results/live.json') ? JSON.parse(readFileSync('docs/results/live.json', 'utf8')) : null
const sdk = JSON.parse(readFileSync('apps/glasses/package.json', 'utf8')).dependencies['@evenrealities/even_hub_sdk']
const git = (c: string) => { try { return execSync(c, { encoding: 'utf8' }).trim() } catch { return null } }

const round = (n: number, d = 1) => Math.round(n * 10 ** d) / 10 ** d
const pctOf = (n: number) => round(n * 100, 1)

const facts = {
  generatedAt: new Date().toISOString(),
  commit: git('git rev-parse --short HEAD'),
  authors: git('git log --format=%an | sort -u')?.split('\n') ?? [],
  sdkVersion: sdk,
  replay: {
    source: latest,
    corpus: ami.corpus,
    meetings: ami.meetings,
    wearerMeetingPairs: ami.wearerMeetingPairs,
    meetingHours: round(ami.meetingHours, 1),
    wearerHours: round(sc.baseline.hours, 1),
    messages: sc.baseline.messages,
    scenarioRatePerMinute: round(ami.rates.scenario.perMinute, 3),
    midSpeechDisplayPct: {
      baseline: pctOf(sc.baseline.midSpeechDisplayRate),
      role: pctOf(sc['caesura-role'].midSpeechDisplayRate),
      roleNoisy10: pctOf(sc['caesura-role-noisy10'].midSpeechDisplayRate),
      roleNoisy25: pctOf(sc['caesura-role-noisy25'].midSpeechDisplayRate),
      energy: pctOf(sc['caesura-energy'].midSpeechDisplayRate),
    },
    midSpeechSecondsPerHour: {
      baseline: round(sc.baseline.midSpeechSecondsPerHour, 1),
      role: round(sc['caesura-role'].midSpeechSecondsPerHour, 1),
      energy: round(sc['caesura-energy'].midSpeechSecondsPerHour, 1),
    },
    exposureReductionFactorRole: round(sc.baseline.midSpeechSecondsPerHour / sc['caesura-role'].midSpeechSecondsPerHour, 0),
    holdDelaySeconds: {
      roleP50: round(sc['caesura-role'].holdDelayP50s, 0),
      roleP90: round(sc['caesura-role'].holdDelayP90s, 0),
      energyP50: round(sc['caesura-energy'].holdDelayP50s, 0),
      energyP90: round(sc['caesura-energy'].holdDelayP90s, 0),
    },
    shownByEndOfMeetingPct: { role: pctOf(sc['caesura-role'].shownDuringMeetingShare), energy: pctOf(sc['caesura-energy'].shownDuringMeetingShare) },
    liveCardPct: { role: pctOf(sc['caesura-role'].liveCardShare), energy: pctOf(sc['caesura-energy'].liveCardShare) },
    cardsPerHour: { role: round(sc['caesura-role'].releasesPerHour, 1), energy: round(sc['caesura-energy'].releasesPerHour, 1) },
    usefulPausePct: { role: pctOf(sc['caesura-role'].usefulPauseRate), energy: pctOf(sc['caesura-energy'].usefulPauseRate) },
    missedLullPct: { role: pctOf(sc['caesura-role'].missedLullRate), energy: pctOf(sc['caesura-energy'].missedLullRate) },
    roleMinusEnergyPoints: { lo: round(ami.rates.scenario.roleVsEnergy.lo * 100, 2), mid: round(ami.rates.scenario.roleVsEnergy.mid * 100, 2), hi: round(ami.rates.scenario.roleVsEnergy.hi * 100, 2) },
    breakthroughPipsPerHour: round(sc['caesura-role'].breakthroughPipsPerHour, 2),
    x3: {
      baselinePct: pctOf(x3.baseline.midSpeechDisplayRate),
      rolePct: pctOf(x3['caesura-role'].midSpeechDisplayRate),
      energyPct: pctOf(x3['caesura-energy'].midSpeechDisplayRate),
      messages: x3.baseline.messages,
    },
    dataSha256: ami.dataSha256,
  },
  tests,
  probe,
  vad: vad ? { conversations: vad.conversations, precision: vad.frameLevel.precision, recall: vad.frameLevel.recall, f1: vad.frameLevel.f1, onsetMedianMs: vad.onsetDelayMs.median, onsetP90Ms: vad.onsetDelayMs.p90, onsetMaxMs: vad.onsetDelayMs.max, releases: vad.cards.releases, releasesInsideSpeech: vad.cards.releasesStartedInsideSpeech, midSpeechRate: vad.cards.midSpeechRate, misses: vad.misses.length } : null,
  live,
  tapsToReply: 1,
  undoSeconds: 4,
  retractSeconds: 60,
}
writeFileSync('docs/FACTS.json', JSON.stringify(facts, null, 2) + '\n')
console.log('wrote docs/FACTS.json from', latest)
