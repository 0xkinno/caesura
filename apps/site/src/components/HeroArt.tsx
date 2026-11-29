import { motion, useReducedMotion, useScroll, useTransform } from 'framer-motion'

/** Hand drawn scene: glasses, a sound wave that stops for the pause, the mark in the gap, a card in the lens, the ring. */
export function HeroArt() {
  const reduce = useReducedMotion()
  const { scrollY } = useScroll()
  const yWave = useTransform(scrollY, [0, 500], [0, reduce ? 0 : -26])
  const yGlass = useTransform(scrollY, [0, 500], [0, reduce ? 0 : 22])
  const bars = Array.from({ length: 70 }, (_, i) => i)
  const h = (i: number) => 8 + Math.abs(Math.sin(i * 1.7) * 36 + Math.sin(i * 0.43) * 22)
  const float = reduce ? {} : { animate: { y: [0, -7, 0] }, transition: { duration: 5.5, repeat: Infinity, ease: 'easeInOut' as const } }
  return (
    <svg data-art viewBox="0 0 720 600" width="100%" role="img" aria-label="Drawing: eyeglasses with a small green display in the right lens, in front of a sound wave that stops for a pause, with a drafted reply card floating above and a ring below" style={{ display: 'block', overflow: 'visible' }}>
      <defs>
        <linearGradient id="lens" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stopColor="#FFFFFF" stopOpacity=".55" /><stop offset="1" stopColor="#CFC6F7" stopOpacity=".35" /></linearGradient>
        <linearGradient id="wave" x1="0" x2="1"><stop offset="0" stopColor="#15171C" /><stop offset=".5" stopColor="#3B3F4B" /><stop offset="1" stopColor="#15171C" /></linearGradient>
        <radialGradient id="halo" cx=".5" cy=".5" r=".5"><stop offset="0" stopColor="#33F59A" stopOpacity=".55" /><stop offset="1" stopColor="#33F59A" stopOpacity="0" /></radialGradient>
        <filter id="soft" x="-20%" y="-20%" width="140%" height="160%"><feGaussianBlur stdDeviation="10" /></filter>
        <filter id="glow"><feGaussianBlur stdDeviation="3" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
        <filter id="lift" x="-20%" y="-20%" width="140%" height="160%"><feDropShadow dx="0" dy="14" stdDeviation="12" floodColor="#15171C" floodOpacity=".28" /></filter>
      </defs>

      {/* pause ripples */}
      <g fill="none" stroke="#B9AEF0" strokeWidth="1.4">
        {[70, 120, 175, 235].map((r, i) => <circle key={r} cx="360" cy="190" r={r} opacity={0.5 - i * 0.1} />)}
      </g>

      <motion.g style={{ y: yWave }}>
        <g stroke="#2A2D37" strokeWidth="2.4" strokeLinecap="round">
          {bars.map((i) => {
            const x = 20 + i * 9.8
            if (x > 300 && x < 420) return null
            return <line key={i} x1={x} x2={x} y1={190 - h(i)} y2={190 + h(i)} className="draw" style={{ ['--len' as string]: 200, animationDelay: `${i * 7}ms` }} />
          })}
        </g>
        <g className="fade-in" strokeLinecap="round" fill="none" strokeWidth="10"><path d="M338 232L360 140" stroke="#B9AEF0" /><path d="M366 232L388 140" stroke="#6C5FC0" /></g>
      </motion.g>

      {/* floating reply card */}
      <motion.g {...float}>
        <g filter="url(#lift)">
          <rect x="430" y="12" width="262" height="124" rx="16" fill="#07110C" stroke="#33F59A" strokeOpacity=".55" />
          <circle cx="452" cy="36" r="4" fill="#33F59A" />
          <text x="466" y="40" fill="#7BF7BF" fontFamily="Departure Mono, monospace" fontSize="12">Omar / Dispatch</text>
          <text x="448" y="70" fill="#33F59A" fontFamily="Departure Mono, monospace" fontSize="13">Truck 4 is at the wrong gate</text>
          <text x="448" y="96" fill="#33F59A" fontFamily="Departure Mono, monospace" fontSize="13">&gt; Send it to gate 2</text>
          <text x="448" y="122" fill="#33F59A" opacity=".5" fontFamily="Departure Mono, monospace" fontSize="11">tap send   swipe next reply</text>
        </g>
        <path d="M600 138C 596 170 560 196 520 214" stroke="#33F59A" strokeOpacity=".5" strokeDasharray="4 6" fill="none" />
      </motion.g>

      <ellipse cx="370" cy="545" rx="230" ry="20" fill="#15171C" opacity=".1" filter="url(#soft)" />
      <motion.g style={{ y: yGlass }}>
        <g fill="url(#lens)" stroke="#15171C" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M70 380c0-38 20-64 62-68 42-4 82-2 102 14 16 13 16 58 4 90-12 31-45 45-87 40-45-5-81-20-81-76z" />
          <path d="M404 326c16-16 58-18 102-14 42 4 62 30 62 68 0 56-37 71-81 76-42 5-75-9-87-40-12-32-12-77 4-90z" />
        </g>
        <g fill="none" stroke="#15171C" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M238 350c22-14 60-14 84 0" /><path d="M70 366c-30-6-58-16-70-34" /><path d="M568 366c26-8 50-20 64-38" />
          <path d="M632 328l10 132" strokeWidth="2.2" /><path d="M0 332l-2 108" strokeWidth="2.2" />
          <path d="M118 346c32-8 76-8 104 0" opacity=".25" /><path d="M446 346c32-8 76-8 104 0" opacity=".25" />
        </g>
        {/* the display in the right lens */}
        <circle cx="478" cy="388" r="62" fill="url(#halo)" />
        <rect x="428" y="368" width="112" height="46" rx="5" fill="#07110C" stroke="#15171C" strokeWidth="1.5" />
        <rect x="426" y="366" width="116" height="50" rx="7" fill="none" stroke="#33F59A" strokeOpacity=".55" filter="url(#glow)" />
        <text x="440" y="397" fill="#33F59A" fontFamily="Departure Mono, monospace" fontSize="16" filter="url(#glow)" className="fade-in">// 3 held</text>
      </motion.g>

      {/* the R1 ring with a tap ripple */}
      <g transform="translate(96 500)">
        {[16, 30, 46].map((r, i) => <circle key={r} className="pulse" r={r} fill="none" stroke="#33F59A" strokeWidth="1.5" style={{ animationDelay: `${i * 0.5}s` }} />)}
        <ellipse rx="34" ry="16" fill="none" stroke="#15171C" strokeWidth="2.6" /><ellipse rx="20" ry="8" fill="none" stroke="#15171C" strokeWidth="2" />
        <circle cy="-8" r="5" fill="#33F59A" filter="url(#glow)" />
      </g>
    </svg>
  )
}
