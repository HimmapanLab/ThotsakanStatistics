interface PanelEdgeIconProps {
  /** Which side of the screen the panel sits on; the bar is drawn on that outer edge */
  side: 'left' | 'right'
  /** true: the arrow points out to the edge (hide); false: it points in (show) */
  hiding: boolean
}

// A bar on the panel's outer edge with an arrow to or from it. Inline SVG because the app has no icon library.
export default function PanelEdgeIcon({ side, hiding }: PanelEdgeIconProps) {
  const isLeft = side === 'left'
  // The arrow lives in the 7-unit strip between the bar and the opposite edge.
  const start = isLeft ? 6 : 3
  const end = isLeft ? 13 : 10
  const pointsLeft = isLeft === hiding
  const tip = pointsLeft ? start : end
  const tail = pointsLeft ? end : start
  const wing = pointsLeft ? tip + 3 : tip - 3
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={isLeft ? 'M3 2.5v11' : 'M13 2.5v11'} />
      <path d={`M${tail} 8H${tip}M${wing} 5L${tip} 8L${wing} 11`} />
    </svg>
  )
}
