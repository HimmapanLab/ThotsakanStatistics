import PanelEdgeIcon from './PanelEdgeIcon'
import { PANEL_IDS, PANEL_LABELS, PANEL_SHORTCUTS } from '../layout/layoutConstants'

interface CollapsedRailProps {
  side: 'left' | 'right'
  onExpand: () => void
}

// The whole rail is one button, so the full strip is the touch target.
export default function CollapsedRail({ side, onExpand }: CollapsedRailProps) {
  const isLeft = side === 'left'
  const labels = PANEL_LABELS[side]

  return (
    <button
      type="button"
      onClick={onExpand}
      aria-label={labels.show}
      aria-controls={PANEL_IDS[side]}
      aria-expanded="false"
      title={`${labels.show} (${PANEL_SHORTCUTS[side]})`}
      className={`
        panel-rail shrink-0 flex flex-col items-center py-3 gap-3 min-h-[44px]
        bg-[var(--color-bg-panel)]
        ${isLeft ? 'border-r' : 'border-l'} border-[var(--color-border)]
        text-[var(--color-text-muted)] hover:text-[var(--color-text)]
        hover:bg-[var(--color-bg-hover)] transition-colors
      `}
      style={{ width: 'var(--sidebar-collapsed-width)' }}
    >
      <PanelEdgeIcon side={side} hiding={false} />

      {/* Vertical label */}
      <span
        className={`
          sidebar-rail-text text-xs tracking-widest uppercase select-none
          ${isLeft ? 'rotate-180' : ''}
        `}
      >
        {labels.title}
      </span>
    </button>
  )
}
