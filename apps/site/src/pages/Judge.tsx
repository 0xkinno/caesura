import { useState } from 'react'
import { arrivalsFromTimestamps, hashSeed, mulberry32, parseRttm, replayMeeting, toMetrics, type Policy } from '@caesura/core'
import { navigate } from '../App'

interface Row { policy: string; mid: number; secPerHour: number; cards: number }

export function Judge() {
  const [rows, setRows] = useState<Row[] | null>(null)
  const [msg, setMsg] = useState('')
  const go = (e: React.MouseEvent, to: string) => { e.preventDefault(); navigate(to) }

  async function own(file: File) {
    setMsg('Reading timestamps in your browser. Nothing is uploaded.')
    try {
      const j = JSON.parse(await file.text()) as { messages?: { date_unixtime?: string; date?: string }[] }
      const stamps = (j.messages ?? []).map((m) => (m.date_unixtime ? Number(m.date_unixtime) * 1000 : Date.parse(m.date ?? ''))).filter(Number.isFinite)
      if (stamps.length < 3) { setMsg('That does not look like a Telegram Desktop export (messages with dates).'); return }
      const meeting = parseRttm(await (await fetch('/demo/ES2002a.rttm')).text())[0]!
      const wearer = Object.keys(meeting.speakers)[0]!
      const seed = hashSeed(`own|${stamps.length}`)
      const arr = arrivalsFromTimestamps(stamps, meeting.durationMs, mulberry32(seed))
      const out: Row[] = (['baseline', 'caesura-role', 'caesura-energy'] as Policy[]).map((p) => {
        const m = toMetrics(replayMeeting({ meeting, wearer, policy: p, arrivals: arr, seed }))
        return { policy: p === 'baseline' ? 'Show on arrival' : p === 'caesura-role' ? 'CAESURA with speaker labels' : 'CAESURA, loudness only', mid: m.midSpeechDisplayRate * 100, secPerHour: m.midSpeechSecondsPerHour, cards: m.displayMinutes }
      })
      setRows(out); setMsg(`${arr.length} of your messages, spaced exactly as in your chat, replayed over the real AMI meeting ES2002a. Only timestamps were read.`)
    } catch { setMsg('Could not read that file.') }
  }

  return (
    <div className="wrap page">
      <div className="folio"><span className="label">For judges</span><span className="label">four doors, no glasses needed</span></div>
      <h1 style={{ fontSize: 'clamp(40px,6vw,88px)' }}>Pick how long you have.</h1>
      <ol className="steps" style={{ marginTop: 32 }}>
        <li><strong>15 seconds.</strong> The cover plays the idea; the <a href="/desk" onClick={(e) => go(e, '/desk')}>desk</a> opens on a run you can start with one button.</li>
        <li><strong>60 seconds.</strong> On the desk, press <em>Play the recorded run</em> (generated voices, the real engine running in your tab). Watch the timeline decide. Press <em>Tap</em> when the card appears. Or press <em>Run it live with your microphone</em> and talk to someone next to you.</li>
        <li><strong>3 minutes.</strong> The failure buttons: a new message before you tap, a prompt injection in the message, speech resuming, a slow link, dropped speaker labels. Each shows the refusal or the hide. The numbers are on <a href="/proof" onClick={(e) => go(e, '/proof')}>the proof page</a>, misses included.</li>
        <li><strong>10 minutes.</strong> Clone the repository, <code>pnpm i</code>, then <code>pnpm proof</code> regenerates the numbers from the 170 meetings with no key, and <code>pnpm test</code> runs everything offline.</li>
      </ol>

      <h2 style={{ fontSize: 'clamp(26px,3vw,40px)', margin: '48px 0 8px' }}>Replay your own Telegram timing</h2>
      <p className="lede">Export a chat from Telegram Desktop as JSON and drop it here. Only the timestamps are read, in this tab, and nothing leaves it. They are replayed over a real meeting.</p>
      <input type="file" accept="application/json,.json" aria-label="Telegram Desktop JSON export" onChange={(e) => e.target.files?.[0] && void own(e.target.files[0])} />
      <p role="status">{msg}</p>
      {rows && <div className="scroll-x" tabIndex={0} role="region" aria-label="Table, scrolls sideways on small screens"><table className="facts"><thead><tr><th>Policy</th><th>Display time overlapping speech</th><th>Seconds per hour</th></tr></thead><tbody>{rows.map((r) => <tr key={r.policy}><td>{r.policy}</td><td>{r.mid.toFixed(1)}%</td><td>{r.secPerHour.toFixed(1)}</td></tr>)}</tbody></table></div>}

      <h2 style={{ fontSize: 'clamp(26px,3vw,40px)', margin: '48px 0 8px' }}>Your own account, and the glasses app</h2>
      <p><a href="/setup" onClick={(e) => go(e, '/setup')}>Connect your Telegram</a> in the browser; the session stays in your browser storage, and the network panel shows only Telegram hosts. The glasses app runs in the simulator:</p>
      <pre>npx @evenrealities/evenhub-simulator https://caesura-kohl.vercel.app/g/</pre>
    </div>
  )
}
