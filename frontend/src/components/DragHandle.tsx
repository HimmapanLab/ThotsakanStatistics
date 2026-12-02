interface DragHandleProps {
  onPointerDown: (e: React.PointerEvent) => void
  onDoubleClick: () => void
  isDragging: boolean
  inSnapZone?: boolean
  role?: string
  'aria-orientation'?: 'vertical'
  'aria-valuenow'?: number
  'aria-valuemin'?: number
  'aria-valuemax'?: number
  'aria-controls'?: string
  tabIndex?: number
  'aria-label'?: string
  onKeyDown?: (event: React.KeyboardEvent) => void
}

// Look and hit area live in style.css (.drag-handle); the state classes below switch them.
export default function DragHandle({
  isDragging,
  inSnapZone = false,
  onPointerDown,
  onDoubleClick,
  ...aria
}: DragHandleProps) {
  return (
    <div
      onPointerDown={onPointerDown}
      onDoubleClick={onDoubleClick}
      {...aria}
      className={`drag-handle ${isDragging ? 'is-dragging' : ''} ${isDragging && inSnapZone ? 'is-snap' : ''}`}
    >
      <span className="drag-handle-grip" aria-hidden="true" />
    </div>
  )
}
