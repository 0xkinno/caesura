import type { ControllerView } from '@glasses/controller'

/** The glass box: the last 60 seconds of what the engine heard and decided. Self above the line, other below. */
export function Timeline({ view }: { view: ControllerView }) {
  const W = 900, H = 200, span = 60_000
  const end = Math.max(view.nowMs, span)
  const x = (ms: number) => ((ms - (end - span)) / span) * W
  const thr = view.engine.lullThresholdMs
  return (
    <svg className="tl" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Engine timeline for the last sixty seconds">
      <rect x="0" y="0" width={W} height={H} fill="var(--paper)" />
      <line x1="0" x2={W} y1={H / 2} y2={H / 2} stroke="var(--ink)" strokeWidth="1" />
      {/* silences between segments, in lavender */}
      {view.segments.slice(1).map((s, i) => {
        const p = view.segments[i]!
        const gap = s.startMs - p.endMs
        return gap > 500 ? <rect key={`g${i}`} x={x(p.endMs)} y={H / 2 - 6} width={Math.max(0, x(s.startMs) - x(p.endMs))} height="12" fill="var(--lull)" opacity=".8" /> : null
      })}
      {view.segments.map((s, i) => {
        const up = s.role === 'self', down = s.role === 'other'
        const y = up ? H / 2 - 44 : down ? H / 2 + 4 : H / 2 - 20
        return <rect key={i} x={x(s.startMs)} y={y} width={Math.max(2, x(s.endMs) - x(s.startMs))} height={up || down ? 40 : 40} rx="3" fill={s.role === 'unknown' ? '#8d909a' : 'var(--ink)'} opacity={s.role === 'unknown' ? 0.7 : 1} />
      })}
      {view.marks.map((m, i) => (
        <g key={i}><line x1={x(m.atMs)} x2={x(m.atMs)} y1="8" y2={H - 8} stroke={m.kind === 'release' ? '#0b9a5a' : 'var(--signal)'} strokeWidth="3" /><text x={x(m.atMs) + 4} y={m.kind === 'release' ? 20 : 34} fontSize="10" fontFamily="var(--mono)" fill={m.kind === 'release' ? '#0b6f41' : 'var(--signal)'}>{m.kind}</text></g>
      ))}
      <line x1={W - 2} x2={W - 2} y1="0" y2={H} stroke="var(--ink)" strokeDasharray="3 3" />
      <text x="8" y="16" fontSize="10" fontFamily="var(--mono)" fill="var(--ink-soft)">self</text>
      <text x="8" y={H - 8} fontSize="10" fontFamily="var(--mono)" fill="var(--ink-soft)">other</text>
      <text x={W - 8} y={H - 8} textAnchor="end" fontSize="10" fontFamily="var(--mono)" fill="var(--ink-soft)">pause rule: silence of {Math.round(thr)} ms after an exchange (dashed edge is now)</text>
    </svg>
  )
}
