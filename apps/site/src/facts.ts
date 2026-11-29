import raw from '@facts'
/** Every number on the site comes from docs/FACTS.json, which a script writes. */
export const facts = raw as {
  commit: string | null
  sdkVersion: string
  tests: { total: number; files: number } | null
  replay: {
    meetings: number; wearerMeetingPairs: number; meetingHours: number; wearerHours: number; messages: number
    midSpeechDisplayPct: { baseline: number; role: number; roleNoisy10: number; roleNoisy25: number; energy: number }
    midSpeechSecondsPerHour: { baseline: number; role: number; energy: number }
    exposureReductionFactorRole: number
    holdDelaySeconds: { roleP50: number; roleP90: number; energyP50: number; energyP90: number }
    shownByEndOfMeetingPct: { role: number; energy: number }
    liveCardPct: { role: number; energy: number }
    cardsPerHour: { role: number; energy: number }
    usefulPausePct: { role: number; energy: number }
    missedLullPct: { role: number; energy: number }
    roleMinusEnergyPoints: { lo: number; mid: number; hi: number }
    breakthroughPipsPerHour: number
    x3: { baselinePct: number; rolePct: number; energyPct: number; messages: number }
    dataSha256: string
  }
  vad: { conversations: number; precision: number; recall: number; f1: number; onsetMedianMs: number; onsetP90Ms: number; onsetMaxMs: number; releases: number; releasesInsideSpeech: number; midSpeechRate: number; misses: number } | null
  tapsToReply: number; undoSeconds: number; retractSeconds: number
}
