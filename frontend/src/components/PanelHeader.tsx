import PanelEdgeIcon from './PanelEdgeIcon'
import { PANEL_IDS, PANEL_LABELS, PANEL_SHORTCUTS } from '../layout/layoutConstants'

interface PanelHeaderProps {
  side: 'left' | 'right'
  onHide: () => void
}

// Thin sticky row at the top of a side panel: the hide button on the outer edge, the title read from the start.
export default function PanelHeader({ side, onHide }: PanelHeaderProps) {
  const isLeft = side === 'left'
  const labels = PANEL_LABELS[side]

  const title = <h2 className="text-sm font-medium text-[var(--color-text)] truncate">{labels.title}</h2>
  const button = (
    <button
      type="button"
      onClick={onHide}
      aria-label={labels.hide}
      aria-controls={PANEL_IDS[side]}
      aria-expanded="true"
      title={`${labels.hide} (${PANEL_SHORTCUTS[side]})`}
      className="panel-header-button shrink-0 w-8 h-8 flex items-center justify-center rounded
        text-[var(--color-text-muted)] hover:text-[var(--color-text)]
        hover:bg-[var(--color-bg-hover)] transition-colors"
    >
      <PanelEdgeIcon side={side} hiding />
    </button>
  )

  return (
    <div className={`panel-header flex items-center gap-2 ${isLeft ? '' : 'justify-between'}`}>
      {isLeft ? <>{button}{title}</> : <>{title}{button}</>}
    </div>
  )
}
