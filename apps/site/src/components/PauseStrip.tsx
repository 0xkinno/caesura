import { useRef } from 'react'
import { motion, useInView, useReducedMotion } from 'framer-motion'

/** The idea in one picture: two voices as the glasses hear them, the display empty, a pause, one card, speech again. */
const SEGS = [
  { r: 'other', s: 0.2, e: 6.1 }, { r: 'self', s: 6.5, e: 10.4 }, { r: 'other', s: 10.7, e: 16.6 }, { r: 'self', s: 17.0, e: 20.3 },
  { r: 'other', s: 25.0, e: 28.4 }, { r: 'self', s: 28.8, e: 32.0 },
] as const

export function PauseStrip() {
  const reduce = useReducedMotion()
  const ref = useRef<HTMLDivElement>(null)
  // observe the container: elements that start at zero width can never intersect, so they cannot be their own trigger
  const seen = useInView(ref, { once: true, margin: '-80px' })
  const W = 1200, H = 210, span = 33
  const x = (t: number) => 24 + (t / span) * (W - 48)
  const pauseA = 20.3, pauseB = 25.0
  return (
    <div ref={ref} className="strip glass" role="img" aria-label="Timeline of a conversation. Two voices alternate. After the second voice stops there is a pause, a single card appears in it, and it is hidden when speech resumes.">
      <header><span className="label">The conversation, as the glasses hear it</span>
        <span className="legend"><span><i style={{ background: '#15171C' }} />self</span><span><i style={{ background: '#4A4E58' }} />other</span><span><i style={{ background: '#B9AEF0' }} />pause</span><span><i style={{ background: '#33F59A' }} />card on display</span></span></header>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: 'block', overflow: 'visible' }} aria-hidden="true">
        <defs>
          <linearGradient id="ps-pause" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#B9AEF0" stopOpacity=".55" /><stop offset="1" stopColor="#B9AEF0" stopOpacity=".1" /></linearGradient>
          <linearGradient id="ps-card" x1="0" x2="1"><stop offset="0" stopColor="#33F59A" stopOpacity=".0" /><stop offset=".08" stopColor="#33F59A" stopOpacity=".5" /><stop offset="1" stopColor="#33F59A" stopOpacity=".5" /></linearGradient>
          <filter id="ps-glow"><feGaussianBlur stdDeviation="4" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
        </defs>
        <rect x={x(pauseA)} y="14" width={x(pauseB) - x(pauseA)} height={H - 52} rx="10" fill="url(#ps-pause)" />
        <text x={(x(pauseA) + x(pauseB)) / 2} y="34" textAnchor="middle" fontFamily="Departure Mono, monospace" fontSize="12" fill="#6C5FC0">pause 2.3 s</text>
        <line x1="24" x2={W - 24} y1="100" y2="100" stroke="#15171C" strokeWidth="1" opacity=".5" />
        {SEGS.map((s, i) => {
          const self = s.r === 'self'
          return (
            <motion.rect key={i} x={x(s.s)} y={self ? 44 : 104} width={x(s.e) - x(s.s)} height="52" rx="8" fill={self ? '#15171C' : '#4A4E58'}
              initial={reduce ? false : { scaleX: 0, opacity: 0 }} animate={seen || reduce ? { scaleX: 1, opacity: 1 } : undefined} transition={{ duration: 0.6, delay: i * 0.12, ease: 'easeOut' }} style={{ transformBox: 'fill-box', transformOrigin: 'left' }} />
          )
        })}
        {/* the display lane: empty while people talk, one card in the pause */}
        <rect x="24" y={H - 34} width={W - 48} height="22" rx="6" fill="rgba(21,23,28,.07)" />
        <motion.rect x={x(pauseA + 0.8)} y={H - 34} width={x(pauseB) - x(pauseA + 0.8)} height="22" rx="6" fill="url(#ps-card)" filter="url(#ps-glow)"
          initial={reduce ? false : { opacity: 0, scaleX: 0 }} animate={seen || reduce ? { opacity: 1, scaleX: 1 } : undefined} transition={{ duration: 0.7, delay: 1.0 }} style={{ transformBox: 'fill-box', transformOrigin: 'left' }} />
        <text x="34" y={H - 19} fontFamily="Departure Mono, monospace" fontSize="11" fill="#4A4E58">display: empty</text>
        <text x={x(pauseA + 0.8) + 10} y={H - 19} fontFamily="Departure Mono, monospace" fontSize="11" fill="#07110C">one card</text>
        {/* playhead */}
        {!reduce && <motion.line y1="8" y2={H - 8} stroke="#6C5FC0" strokeWidth="2" initial={{ x: x(0) }} animate={{ x: [x(0), x(span)] }} transition={{ duration: 14, repeat: Infinity, ease: 'linear' }} />}
      </svg>
    </div>
  )
}
