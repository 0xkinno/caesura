import { facts } from '../facts'

const Bar = ({ label, v, max, cs }: { label: string; v: number; max: number; cs?: boolean }) => (
  <div className={`bar${cs ? ' cs' : ''}`}><span>{label}</span><i style={{ width: `${Math.max(1, (v / max) * 100)}%` }} /><b className="mono" style={{ fontSize: 13 }}>{v.toFixed(1)}%</b></div>
)

export function Proof() {
  const r = facts.replay, v = facts.vad
  const rows: [string, string, string][] = [
    ['1', 'A new message lands between card and tap: send refused, card shows what changed', 'apps/glasses/test/controller.test.ts, packages/core/test/flow.test.ts'],
    ['2', 'Message edited or deleted after shown: refused with the reason', 'packages/core/test/reply.test.ts, flow.test.ts'],
    ['3', 'A send that never answers: Unknown, never retried', 'apps/glasses/test/account.test.ts (real adapter), flow.test.ts'],
    ['4', 'Prompt injection in a message: the draft is filtered', 'packages/core/test/reply.test.ts, api/api.test.ts'],
    ['5', 'A model claims "Done, I paid it": dropped', 'packages/core/test/reply.test.ts'],
    ['6', 'Speech resumes after release: card hides within budget', 'engine property 2, simulator captures'],
    ['7', 'Mic denied: timer mode, labelled on screen', 'apps/glasses/test/controller.test.ts'],
    ['8', 'Glasses taken off: nothing rendered, queue kept', 'apps/glasses/test/controller.test.ts'],
    ['9', 'Phone backgrounded mid-hold: queue and card restored, no duplicate', 'apps/glasses/test/controller.test.ts'],
    ['10', 'Fault switches: drop roles, slow link, injection, stale send', '/desk buttons, controller.test.ts'],
    ['11', 'A card made yesterday is replayed: refused', 'packages/core/test/flow.test.ts'],
    ['12', 'Twenty VIP messages in a minute: pips are rate limited', 'packages/core/test/hold.test.ts'],
  ]
  return (
    <div className="wrap page">
      <div className="folio"><span className="label">Proof</span><span className="label">generated from docs/FACTS.json, commit {facts.commit ?? 'dev'}</span></div>
      <h1 style={{ fontSize: 'clamp(40px,6vw,88px)' }}>What was measured, and what missed.</h1>
      <p className="lede" style={{ marginTop: 20 }}>{r.meetings} real meetings from the AMI corpus, {r.meetingHours} hours, each participant in turn as the wearer ({r.wearerMeetingPairs} pairs, {r.messages.toLocaleString()} simulated Telegram messages). The timing is real and the audio front end is tested separately below. Every earlier run is kept in the repository with the reason it changed.</p>

      <h2 style={{ fontSize: 'clamp(26px,3vw,40px)', margin: '48px 0 8px' }}>Share of display time overlapping anyone's speech</h2>
      <div className="bars" role="img" aria-label="Bar chart of mid-speech display rate by policy">
        <Bar label="Show on arrival" v={r.midSpeechDisplayPct.baseline} max={100} />
        <Bar label="CAESURA, speaker labels" v={r.midSpeechDisplayPct.role} max={100} cs />
        <Bar label="CAESURA, 10% noisy labels" v={r.midSpeechDisplayPct.roleNoisy10} max={100} cs />
        <Bar label="CAESURA, 25% noisy labels" v={r.midSpeechDisplayPct.roleNoisy25} max={100} cs />
        <Bar label="CAESURA, loudness only" v={r.midSpeechDisplayPct.energy} max={100} cs />
      </div>
      <p>In seconds per wearer hour, a message was on the display while someone spoke for {r.midSpeechSecondsPerHour.baseline} s under show on arrival, {r.midSpeechSecondsPerHour.role} s with speaker labels and {r.midSpeechSecondsPerHour.energy} s on loudness alone: about {r.exposureReductionFactorRole} times less exposure.</p>

      <h2 style={{ fontSize: 'clamp(26px,3vw,40px)', margin: '48px 0 8px' }}>What missed</h2>
      <ul>
        <li>Our own bar was under 10% on loudness alone. It came in at {r.midSpeechDisplayPct.energy}%, just over, so we do not claim it. (At three times the message rate it is {r.x3.energyPct}%.)</li>
        <li>Speaker labels did not lower the rate: {r.roleMinusEnergyPoints.mid > 0 ? '+' : ''}{r.roleMinusEnergyPoints.mid} points, 95% interval {r.roleMinusEnergyPoints.lo} to {r.roleMinusEnergyPoints.hi}. They cut the number of cards ({r.cardsPerHour.role} per hour against {r.cardsPerHour.energy}) and the seconds of overlap, at the price of more waiting.</li>
        <li>Only {r.usefulPausePct.role}% of released cards kept the screen for a full four seconds. In dense meetings a pause of one and a half seconds is followed by speech within four seconds about three times in four.</li>
        <li>{r.missedLullPct.role}% of silences over three seconds with something waiting got no card, because of the budget of three cards per ten minutes and the exchange rule. That is intended, and still a miss against our expectation of 50%.</li>
        <li>Waiting is the price: median {r.holdDelaySeconds.roleP50} s, 90th percentile {r.holdDelaySeconds.roleP90} s. {r.liveCardPct.role}% of messages reach a live card; the rest arrive in the summary after the conversation. Named senders and words get through at once.</li>
      </ul>

      {v && (<>
        <h2 style={{ fontSize: 'clamp(26px,3vw,40px)', margin: '48px 0 8px' }}>The real audio front end</h2>
        <p>{v.conversations} generated two-voice conversations against a known timeline. Frame level precision {v.precision}, recall {v.recall}, median onset delay {v.onsetMedianMs} ms (90th percentile {v.onsetP90Ms} ms). {v.releases} cards were released and {v.releasesInsideSpeech} started inside speech; cards overlapped speech {(v.midSpeechRate * 100).toFixed(0)}% of the time, which agrees with the meeting replay from independent data. Misses published: utterances that a comma pause splits into two segments ({v.misses} conversations).</p>
      </>)}

      <h2 style={{ fontSize: 'clamp(26px,3vw,40px)', margin: '48px 0 8px' }}>The break table</h2>
      <div className="scroll-x" tabIndex={0} role="region" aria-label="Table, scrolls sideways on small screens"><table className="facts"><thead><tr><th>#</th><th>Condition</th><th>Where it is tested</th></tr></thead><tbody>{rows.map((x) => <tr key={x[0]}><td>{x[0]}</td><td>{x[1]}</td><td className="mono" style={{ fontSize: 11 }}>{x[2]}</td></tr>)}</tbody></table></div>
      <p className="label">Raw results: <a href="/results/ami-2026-11-29.json">final run</a>, <a href="/results/vad-agreement.json">front end</a>. Data hash {r.dataSha256.slice(0, 12)}. {facts.tests ? `${facts.tests.total} tests in ${facts.tests.files} files.` : ''}</p>
    </div>
  )
}
