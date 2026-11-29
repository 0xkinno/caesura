/** Quiet geometry for the empty left side of the cover: concentric silence rings and a ruler. */
export function DecoRings() {
  return (
    <svg className="deco-rings" viewBox="0 0 640 640" aria-hidden="true" fill="none">
      <defs><radialGradient id="dr" cx=".5" cy=".5" r=".5"><stop offset="0" stopColor="#CFC6F7" stopOpacity=".55" /><stop offset="1" stopColor="#CFC6F7" stopOpacity="0" /></radialGradient></defs>
      <circle cx="260" cy="320" r="300" fill="url(#dr)" />
      {[80, 140, 200, 260, 320].map((r, i) => <circle key={r} cx="260" cy="320" r={r} stroke="#15171C" strokeOpacity={0.16 - i * 0.02} />)}
      <g stroke="#15171C" strokeOpacity=".35">{Array.from({ length: 26 }, (_, i) => <line key={i} x1="8" x2={i % 5 === 0 ? 30 : 18} y1={40 + i * 22} y2={40 + i * 22} />)}</g>
    </svg>
  )
}

export function Ornament({ label }: { label: string }) {
  return (
    <div className="ornament" aria-hidden="true">
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#6C5FC0" strokeWidth="2.2" strokeLinecap="round"><path d="M8 20L12.5 4" /><path d="M12.5 20L17 4" /></svg>
      <span className="label">{label}</span><i />
    </div>
  )
}
