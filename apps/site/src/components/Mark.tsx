export function Mark({ size = 24, color = 'currentColor' }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" role="img" aria-label="CAESURA mark: two slanted strokes">
      <path d="M8 20L12.5 4" /><path d="M12.5 20L17 4" />
    </svg>
  )
}
