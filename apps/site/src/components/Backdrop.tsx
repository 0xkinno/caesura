import { motion, useReducedMotion } from 'framer-motion'

/** Soft colour fields behind everything: lavender for silence, phosphor for the glasses, sand for paper warmth. */
export function Backdrop() {
  const reduce = useReducedMotion()
  const drift = (x: number, y: number, d: number) => (reduce ? {} : { animate: { x: [0, x, 0], y: [0, y, 0] }, transition: { duration: d, repeat: Infinity, ease: 'easeInOut' as const } })
  return (
    <div className="backdrop" aria-hidden="true">
      <motion.div className="blob b1" {...drift(-30, 24, 22)} />
      <motion.div className="blob b2" {...drift(26, -20, 26)} />
      <motion.div className="blob b3" {...drift(-24, -18, 30)} />
      <div className="dots" />
    </div>
  )
}
