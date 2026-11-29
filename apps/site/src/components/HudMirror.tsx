import { useEffect, useRef, useState } from 'react'

export interface HudFrame { pip: string; card: string; status: string }

/** The same three containers the glasses show, at the same pixel positions, drawn in the firmware-like mono face. */
export function HudMirror({ frame, scale = 1, label }: { frame: HudFrame; scale?: number; label?: string }) {
  const wrap = useRef<HTMLDivElement>(null)
  const [fit, setFit] = useState(scale)
  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const ro = new ResizeObserver(() => setFit(Math.min(scale, el.clientWidth / 576)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [scale])
  return (
    <div className="hud-wrap" ref={wrap} style={{ height: 288 * fit }}>
      <div className="hud hud-scale" style={{ transform: `scale(${fit})` }} role="img" aria-label={label ?? `Glasses display. ${frame.pip} ${frame.card} ${frame.status}`.replace(/\n/g, ' ')}>
        <div className="c" style={{ top: 0, height: 27 }}>{frame.pip}</div>
        <div className="c" style={{ top: 27, height: 229 }}>{frame.card}</div>
        <div className="c dim" style={{ top: 256, height: 32 }}>{frame.status}</div>
      </div>
    </div>
  )
}
