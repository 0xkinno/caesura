import { useRef } from 'react'
import { motion, useInView, useReducedMotion } from 'framer-motion'
import { HeroArt } from '../components/HeroArt'
import { Mark } from '../components/Mark'
import { PauseStrip } from '../components/PauseStrip'
import { DecoRings, Ornament } from '../components/Deco'
import { navigate } from '../App'
import { facts } from '../facts'

const rise = (i = 0, reduce = false) => reduce ? {} : ({ initial: { opacity: 0, y: 12 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, margin: '-60px' }, transition: { duration: 0.4, delay: i * 0.06 } })

const SOURCES = [
  { id: 'stivers', label: 'Stivers et al., PNAS 2009', href: 'https://www.pnas.org/doi/10.1073/pnas.0903616106', claim: 'In ten languages, the gap between one speaker stopping and the next starting clusters around 200 milliseconds.' },
  { id: 'mark', label: 'Mark, Gudith and Klocke, CHI 2008', href: 'https://dl.acm.org/doi/10.1145/1357054.1357072', claim: 'People interrupted at work finish as fast but pay in stress, frustration and effort.' },
  { id: 'przy', label: 'Przybylski and Weinstein, 2013', href: 'https://journals.sagepub.com/doi/10.1177/0265407512453827', claim: 'A phone merely present lowers closeness and the quality of a face to face conversation.' },
  { id: 'roberts', label: 'Roberts and David, 2016', href: 'https://doi.org/10.1016/j.chb.2015.07.058', claim: 'Being phubbed by a partner lowers satisfaction with the relationship.' },
]

function Card({ n, title, text, children, tilt }: { n: string; title: string; text: string; children: React.ReactNode; tilt: number }) {
  return (
    <article className="card" style={{ ['--tilt' as string]: `${tilt}deg` }} tabIndex={0}>
      <div className="n">{n}</div>{children}<h3>{title}</h3><p style={{ margin: '8px 0 0', color: 'var(--ink-soft)' }}>{text}</p>
    </article>
  )
}

export function Landing() {
  const reduce = !!useReducedMotion()
  const vsRef = useRef<HTMLDivElement>(null)
  const vsSeen = useInView(vsRef, { once: true, margin: '-80px' })
  const r = facts.replay
  const go = (e: React.MouseEvent, to: string) => { e.preventDefault(); navigate(to) }
  const ink = { stroke: 'currentColor', strokeWidth: 1.5, fill: 'none', strokeLinecap: 'round' as const }
  return (
    <>
      <section className="cover" id="issue" style={{ paddingTop: 0 }}>
        <div className="baseline-grid" aria-hidden="true" />
        <div className="wrap" style={{ paddingTop: 'clamp(84px,11vw,140px)', position: 'relative' }}>
          <DecoRings />
          <div className="masthead mono"><span>CAESURA</span><span>The Pause Issue</span><span>No. 01</span><span>November 2026</span></div>
          <div className="grid">
            <div className="copy">
              <h1>Your messages, <em>without</em> interrupting the person in front of you.</h1>
              <p className="sub">Read and write your Telegram at a glance and hands-free, in the pauses of the conversation you are actually having.</p>
              <div className="ctas">
                <a className="btn" href="/desk" onClick={(e) => go(e, '/desk')}>Watch the pause</a>
                <a className="btn alt" href="/desk" onClick={(e) => go(e, '/desk')}>Open the desk</a>
              </div>
              <div className="chips">
                <div className="chip"><b>{r.midSpeechDisplayPct.baseline.toFixed(0)}% to {r.midSpeechDisplayPct.role.toFixed(0)}%</b><span>display time over speech</span></div>
                <div className="chip"><b>{facts.tapsToReply} tap</b><span>card to sent reply</span></div>
                <div className="chip"><b>{r.meetingHours} h</b><span>of real meetings</span></div>
              </div>
            </div>
            <div className="art"><HeroArt /></div>
          </div>
          <PauseStrip />
        </div>
      </section>

      <section className="moment" id="moment">
        <div className="wrap">
          <div className="folio"><span className="label">01 / 07</span><span className="label">The moment</span></div>
          <Ornament label="Tuesday, 11:40" />
          <div className="grid">
            <div style={{ gridColumn: 'span 8' }} className="moment-copy">
              <motion.h2 {...rise(0, reduce)} style={{ marginBottom: 8 }}>Across a table.</motion.h2>
              <p className="pull">Every message, mid sentence.</p>
              <div className="cols">
                <p className="dropcap">Layla Haddad runs operations at a thirty person logistics company in Dubai. She is across a table from a supplier who is explaining next month's pallet rates. Her dispatch group on Telegram has sent twenty three messages in forty minutes.</p>
                <p>Two of them need her: truck 4 is at the wrong gate, and customs have put a hold on a container. The other twenty one are lunch, photos and a driver who has arrived. On her glasses every one of them lights up the moment it lands, while the supplier is mid sentence. The supplier sees her eyes drift.</p>
                <p>With CAESURA the display stays empty while people talk. A small line at the bottom edge says how many are waiting. When the conversation pauses, one card appears: who, which chat, what they said, and a reply already written. A tap on the ring sends it from her own Telegram account, threaded to the message. If someone speaks again the card is gone within a blink, and it waits for the next pause.</p>
              </div>
            </div>
            <aside style={{ gridColumn: 'span 4' }} className="margin-notes" aria-label="Sources">
              <p className="label">Margin notes</p>
              <ul style={{ padding: 0, listStyle: 'none' }}>
                {SOURCES.map((s) => <li key={s.id}>{s.claim} <a href={s.href} rel="noopener noreferrer">{s.label}</a></li>)}
              </ul>
              <p>The scenario is illustrative. Every number on this page is measured on real meeting recordings and linked to its source.</p>
            </aside>
          </div>
        </div>
      </section>

      <section id="how">
        <div className="wrap">
          <div className="folio"><span className="label">02 / 07</span><span className="label">How it works</span></div>
          <h2>Three things happen, in this order.</h2>
          <div className="cards">
            <Card n="01" title="Holds while people talk" text="Messages from the chats you choose are kept back. Nothing is marked read." tilt={-1.4}>
              <svg viewBox="0 0 240 140" aria-hidden="true"><g {...ink}><path d="M20 30h86a10 10 0 0110 10v22a10 10 0 01-10 10H62l-16 14V72H20a10 10 0 01-10-10V40a10 10 0 0110-10z" /><path d="M134 66h86a10 10 0 0110 10v22a10 10 0 01-10 10h-26l-16 14v-14h-44a10 10 0 01-10-10V76a10 10 0 0110-10z" /><circle cx="120" cy="20" r="3" /><circle cx="130" cy="20" r="3" opacity=".6" /><circle cx="140" cy="20" r="3" opacity=".3" /></g></svg>
            </Card>
            <Card n="02" title="Shows one message in the pause" text="The microphone notices a real pause. One card, one drafted reply, and it hides if speech resumes." tilt={0.8}>
              <svg viewBox="0 0 240 140" aria-hidden="true"><g {...ink}><circle cx="70" cy="70" r="46" /><circle cx="170" cy="70" r="46" /><path d="M116 66c8-6 8-6 8 0" /><rect x="40" y="56" width="60" height="28" rx="3" /><path d="M48 66h38M48 75h26" stroke="#0b9a5a" /></g></svg>
            </Card>
            <Card n="03" title="One tap answers" text="A tap on the ring sends the reply. Four seconds to change your mind, a minute to take it back." tilt={1.6}>
              <svg viewBox="0 0 240 140" aria-hidden="true"><g {...ink}><ellipse cx="120" cy="76" rx="52" ry="26" /><ellipse cx="120" cy="76" rx="32" ry="14" /><circle cx="120" cy="40" r="6" fill="#33F59A" /><circle cx="120" cy="40" r="16" opacity=".5" /><circle cx="120" cy="40" r="28" opacity=".25" /></g></svg>
            </Card>
          </div>
        </div>
      </section>

      <section className="instrument" id="instrument">
        <div className="wrap">
          <div className="folio" style={{ borderColor: 'var(--paper)' }}><span className="label">03 / 07</span><span className="label">The instrument</span></div>
          <h2 style={{ maxWidth: '18ch' }}>The glasses already know <em>who</em> is speaking.</h2>
          <svg viewBox="0 0 960 300" role="img" aria-label="Diagram: four microphones feed frames labelled self and other into a timeline, with a pause shown in lavender and a card appearing" style={{ marginTop: 40 }}>
            <g stroke="#F2F0EB" strokeWidth="1.5" fill="none">
              <rect x="20" y="100" width="120" height="100" rx="10" />
              {[0, 1, 2, 3].map((i) => <g key={i}><circle className="pulse" cx={46 + (i % 2) * 48} cy={128 + Math.floor(i / 2) * 44} r="9" stroke="#33F59A" style={{ animationDelay: `${i * 0.35}s` }} /><circle cx={46 + (i % 2) * 48} cy={128 + Math.floor(i / 2) * 44} r="9" fill="#33F59A" fillOpacity=".3" stroke="#33F59A" /></g>)}
              <path className="flow" d="M140 150H210" stroke="#33F59A" />
            </g>
            <g fontFamily="Departure Mono, monospace" fontSize="12" fill="#B8BBC4"><text x="20" y="90">4 mic array</text><text x="214" y="96">frames: self | other | unknown</text></g>
            {[[220, 40, 'other'], [270, 70, 'self'], [350, 56, 'other'], [412, 40, 'self']].map(([x, w, role], i) => (
              <rect key={i} x={x as number} y={role === 'self' ? 110 : 150} width={w as number} height="36" rx="3" fill="#F2F0EB" />
            ))}
            <rect x="456" y="140" width="150" height="16" rx="3" fill="#B9AEF0" />
            <text x="466" y="134" fontFamily="Departure Mono, monospace" fontSize="12" fill="#B9AEF0">the pause</text>
            <line x1="606" x2="606" y1="90" y2="210" stroke="#33F59A" strokeWidth="3" />
            <rect x="640" y="90" width="300" height="120" rx="6" fill="#07110C" stroke="#33F59A" />
            <g fontFamily="Departure Mono, monospace" fontSize="14" fill="#33F59A"><text x="654" y="120">Omar / Dispatch</text><text x="654" y="146">Truck 4 is at the wrong gate</text><text x="654" y="172">&gt; Send it to gate 2</text><text x="654" y="198" opacity=".5">tap send</text></g>
          </svg>
          <p style={{ maxWidth: '58ch', marginTop: 28, color: '#E4E2DC' }}>The glasses already know who is speaking. CAESURA listens to that, never to the words. Only loudness, a crossing rate and a speaker label are kept for a thirtieth of a second, in memory, and then discarded.</p>
        </div>
      </section>

      <section id="measured">
        <div className="wrap">
          <div className="folio"><span className="label">04 / 07</span><span className="label">Measured</span></div>
          <h2 style={{ marginBottom: 40 }}>{r.meetingHours} hours of real meetings.</h2>
          <div className="measure">
            <motion.div ref={vsRef} className="glass vs" {...rise(0, reduce)}>
              <p className="label" style={{ margin: 0 }}>Share of display time overlapping anyone's speech</p>
              {[['Show on arrival', r.midSpeechDisplayPct.baseline, 'a'], ['CAESURA', r.midSpeechDisplayPct.role, 'b']].map(([name, v, k]) => (
                <div className="row" key={name as string}><span>{name}</span>
                  <div className="track"><motion.div className={`fill ${k}`} initial={reduce ? false : { scaleX: 0 }} animate={vsSeen || reduce ? { scaleX: 1 } : undefined} transition={{ duration: 1.1, ease: 'easeOut' }} style={{ width: `${v}%` }} /></div>
                  <b className="mono">{(v as number).toFixed(1)}%</b></div>
              ))}
              <p style={{ margin: '18px 0 0', fontSize: 14, color: 'var(--ink-soft)' }}>On {r.meetings} real meetings, each participant in turn as the wearer, with {r.messages.toLocaleString()} simulated messages. Both directions and the misses are on the <a href="/proof" onClick={(e) => go(e, '/proof')}>proof page</a>.</p>
            </motion.div>
            <motion.div {...rise(1, reduce)}>
              <div className="bignum">{r.exposureReductionFactorRole}x</div>
              <p style={{ fontSize: 20, maxWidth: '26ch' }}>less time with a message on your display while someone is speaking: {r.midSpeechSecondsPerHour.baseline.toFixed(0)} seconds an hour, down to {r.midSpeechSecondsPerHour.role.toFixed(1)}.</p>
              <p className="label">{facts.tapsToReply} tap to reply, {facts.undoSeconds} s to stop it, {facts.retractSeconds} s to retract it. <a href="/judge" onClick={(e) => go(e, '/judge')}>Try it</a></p>
            </motion.div>
          </div>
          <p className="label" style={{ marginTop: 32 }}>Wait time is the price: median {r.holdDelaySeconds.roleP50} s in dense meetings. Named senders and words always get through. Read the whole result, including what missed.</p>
        </div>
      </section>

      <section id="wont">
        <div className="wrap">
          <div className="folio"><span className="label">05 / 07</span><span className="label">What it will not do</span></div>
          <h2>Four refusals.</h2>
          <ul className="wont">
            <li><svg viewBox="0 0 36 36" fill="none" stroke="#6C5FC0" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="18" cy="18" r="16" stroke="#15171C" strokeOpacity=".25" /><rect x="13" y="8" width="10" height="14" rx="5" /><path d="M9 18a9 9 0 0018 0M18 27v3M8 8l20 20" stroke="#C8402A" /></svg><div><strong>Never records.</strong> No audio is stored or sent, except the short reply you hold the ring to speak.</div></li>
            <li><svg viewBox="0 0 36 36" fill="none" stroke="#6C5FC0" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="18" cy="18" r="16" stroke="#15171C" strokeOpacity=".25" /><path d="M8 12h20M8 18h12M8 24h16" /><path d="M6 6l24 24" stroke="#C8402A" /></svg><div><strong>Never transcribes the people around you.</strong> It hears who is speaking, not what is said.</div></li>
            <li><svg viewBox="0 0 36 36" fill="none" stroke="#6C5FC0" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="18" cy="18" r="16" stroke="#15171C" strokeOpacity=".25" /><path d="M7 19l7 7 15-15M5 19l7 7" /><path d="M6 6l24 24" stroke="#C8402A" /></svg><div><strong>Never sends a read receipt for what you did not see.</strong> A held message stays unread.</div></li>
            <li><svg viewBox="0 0 36 36" fill="none" stroke="#6C5FC0" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="18" cy="18" r="16" stroke="#15171C" strokeOpacity=".25" /><path d="M8 18l20-9-7 20-4-8z" /><path d="M6 6l24 24" stroke="#C8402A" /></svg><div><strong>Never sends a reply you did not see.</strong> If the chat changed after the card appeared, the send is refused and the card is shown again.</div></li>
          </ul>
        </div>
      </section>

      <section id="judges">
        <div className="wrap">
          <div className="folio"><span className="label">06 / 07</span><span className="label">For judges</span></div>
          <h2>Sixty seconds, no glasses.</h2>
          <ol className="steps">
            <li>Open <a href="/desk" onClick={(e) => go(e, '/desk')}>the desk</a> and press <em>Play the recorded run</em>. Two generated voices talk; the display stays empty; a pause comes; a card appears.</li>
            <li>Press <em>Tap</em> on the ring under the display. The reply counts down, then sends.</li>
            <li>Press <em>A new message arrives before you tap</em> and watch the send refuse and the card change.</li>
          </ol>
          <p>With the simulator:</p>
          <pre>npx @evenrealities/evenhub-simulator https://caesura-kohl.vercel.app/g/</pre>
        </div>
      </section>

      <footer className="colophon wrap" id="colophon">
        <div className="folio"><span className="label">07 / 07</span><span className="label">Colophon</span></div>
        <p><Mark size={18} /> Built for Heads Up, a hackathon by Even Realities, TVM Ventures and Daos Hub. Open source under the MIT licence. Set in Gambetta and Satoshi (Fontshare licence) and Departure Mono (SIL Open Font Licence). Meeting data: AMI Meeting Corpus, CC BY 4.0. Version {facts.commit ?? 'dev'}. <a href="https://github.com/0xkinno/caesura">Source</a></p>
      </footer>
    </>
  )
}
