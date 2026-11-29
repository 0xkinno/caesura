/** Hand drawn: thin framed glasses in three-quarter view, a waveform that breaks for the pause, the mark in the gap. */
export function HeroArt() {
  const bars: number[] = []
  for (let i = 0; i < 64; i++) bars.push(i)
  const h = (i: number) => 10 + Math.abs(Math.sin(i * 1.7) * 38 + Math.sin(i * 0.43) * 24)
  return (
    <svg data-art viewBox="0 0 640 520" width="100%" role="img" aria-label="Drawing: eyeglasses with a small green display in the right lens, in front of a sound wave that stops for a pause" style={{ display: 'block' }}>
      <defs>
        <filter id="soft" x="-20%" y="-20%" width="140%" height="160%"><feGaussianBlur stdDeviation="9" /></filter>
        <filter id="glow"><feGaussianBlur stdDeviation="3" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
      </defs>
      {/* waveform with a gap in the middle */}
      <g stroke="#15171C" strokeWidth="2" strokeLinecap="round" opacity=".85">
        {bars.map((i) => {
          const x = 14 + i * 9.7
          if (x > 262 && x < 372) return null
          const hh = h(i) * (x > 262 ? 1 : 1)
          return <line key={i} x1={x} x2={x} y1={150 - hh} y2={150 + hh} className="draw" style={{ ['--len' as string]: 200, animationDelay: `${i * 8}ms` }} />
        })}
      </g>
      <g className="fade-in" stroke="#6C5FC0" strokeWidth="9" strokeLinecap="round" fill="none"><path d="M296 190L318 110" stroke="#B9AEF0" /><path d="M322 190L344 110" stroke="#B9AEF0" /></g>
      {/* soft shadow */}
      <ellipse cx="330" cy="440" rx="190" ry="20" fill="#15171C" opacity=".06" filter="url(#soft)" />
      {/* glasses, three-quarter view */}
      <g fill="none" stroke="#15171C" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M76 300c0-34 18-58 56-62 38-4 74-2 92 12 14 12 14 52 4 80-10 28-40 40-78 36-40-4-74-18-74-66z" />
        <path d="M378 252c14-14 52-16 92-12 38 4 56 28 56 62 0 48-34 62-74 66-38 4-68-8-78-36-10-28-10-68 4-80z" />
        <path d="M228 270c20-12 54-12 76 0" />
        <path d="M76 288c-28-6-52-14-64-30" /><path d="M526 288c24-8 46-18 58-34" />
        <path d="M584 254l8 118" strokeWidth="2.2" /><path d="M12 258l-2 96" strokeWidth="2.2" />
        <path d="M120 266c30-8 70-8 96 0" opacity=".25" /><path d="M420 266c30-8 70-8 96 0" opacity=".25" />
      </g>
      {/* the display in the right lens */}
      <g>
        <rect x="408" y="288" width="104" height="44" rx="4" fill="#07110C" stroke="#15171C" strokeWidth="1.5" />
        <rect x="406" y="286" width="108" height="48" rx="6" fill="none" stroke="#33F59A" strokeOpacity=".5" filter="url(#glow)" />
        <text x="418" y="316" fill="#33F59A" fontFamily="Departure Mono, monospace" fontSize="15" filter="url(#glow)" className="fade-in">// 3 held</text>
      </g>
    </svg>
  )
}
