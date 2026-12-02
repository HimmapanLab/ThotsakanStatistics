import { useState, useCallback, useLayoutEffect, useRef } from 'react'
import { CENTER_MIN, DRAG_HANDLE_WIDTH, PANEL_COLLAPSED_WIDTH } from '../layout/layoutConstants'

export interface PanelConstraints {
  minWidth: number
  maxWidth: number
  /** Width that a double-click on the handle resets to */
  defaultWidth: number
}

interface UseResizablePanelOptions {
  constraints: PanelConstraints
  /** Width to start from, e.g. a persisted one (default: constraints.defaultWidth) */
  initialWidth?: number
  /** Which side of the panel the drag handle sits on */
  side: 'left' | 'right'
  collapsed: boolean
  onCollapsedChange: (collapsed: boolean) => void
  /** Called with the new width when a drag ends or a key press / double-click changes it */
  onWidthCommit?: (width: number) => void
  /** Width to report when collapsed (default PANEL_COLLAPSED_WIDTH) */
  collapsedWidth?: number
  /** Measured width of the LabBench container; 0 or omitted means not measured yet */
  containerWidth?: number
  /** Current width of the *other* panel (for center-min enforcement) */
  otherPanelWidth?: number
}

export interface ResizablePanelResult {
  width: number
  setWidth: (w: number) => void
  isDragging: boolean
  inSnapZone: boolean
  handleProps: {
    onPointerDown: (e: React.PointerEvent) => void
    onDoubleClick: () => void
    onKeyDown: (e: React.KeyboardEvent) => void
    role: 'separator'
    'aria-orientation': 'vertical'
    'aria-valuenow': number
    'aria-valuemin': number
    'aria-valuemax': number
    tabIndex: number
  }
  shouldTransition: boolean
}

const KEY_STEP = 16
const KEY_STEP_LARGE = 64
// Dragging this far past minWidth collapses the panel; the warning shows from minWidth on.
const SNAP_OFFSET = 30
const REEXPAND_OFFSET = 15

export function useResizablePanel(
  options: UseResizablePanelOptions,
): ResizablePanelResult {
  const {
    constraints,
    initialWidth,
    side,
    collapsed,
    onCollapsedChange,
    onWidthCommit,
    collapsedWidth = PANEL_COLLAPSED_WIDTH,
    containerWidth = 0,
    otherPanelWidth = 0,
  } = options

  // The width the user chose. The width on screen is this, clamped to the room available.
  const [expandedWidth, setExpandedWidth] = useState(initialWidth ?? constraints.defaultWidth)
  const [isDragging, setIsDragging] = useState(false)
  const [inSnapZone, setInSnapZone] = useState(false)

  // Dynamic max: ensure center keeps at least CENTER_MIN. Unmeasured (0) leaves only maxWidth.
  const effectiveMax =
    containerWidth > 0
      ? Math.max(
          constraints.minWidth,
          Math.min(constraints.maxWidth, containerWidth - otherPanelWidth - DRAG_HANDLE_WIDTH * 2 - CENTER_MIN),
        )
      : constraints.maxWidth

  const clamp = useCallback(
    (raw: number): number => {
      if (!isFinite(raw)) return constraints.defaultWidth
      return Math.round(Math.max(constraints.minWidth, Math.min(effectiveMax, raw)))
    },
    [constraints, effectiveMax],
  )

  // Clamping on display, not on write, so a narrow window never overwrites the chosen width.
  const width = clamp(expandedWidth)

  // Drag listeners live on document and outlive a render, so they read the latest values here.
  const latestRef = useRef({ clamp, collapsed, onCollapsedChange, onWidthCommit })
  useLayoutEffect(() => {
    latestRef.current = { clamp, collapsed, onCollapsedChange, onWidthCommit }
  })

  /** Sets the width and reports it, unless it is already the chosen width */
  const setWidth = useCallback(
    (raw: number) => {
      const next = clamp(raw)
      if (next === expandedWidth) return
      setExpandedWidth(next)
      onWidthCommit?.(next)
    },
    [clamp, expandedWidth, onWidthCommit],
  )

  const onPointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (isDragging) return // guard multi-touch
      if (e.button !== 0) return // left button only

      e.preventDefault()
      const startX = e.clientX
      const startWidth = width
      let currentWidth = startWidth
      let snapped = false
      setIsDragging(true)

      const target = e.currentTarget
      try {
        target.setPointerCapture(e.pointerId)
      } catch {
        // DOMException if element is detached — continue without capture
      }

      const pointerId = e.pointerId

      function onMove(ev: PointerEvent) {
        if (!isFinite(ev.clientX)) return
        const live = latestRef.current
        const delta = ev.clientX - startX
        // side='right' means handle is on right edge of panel: drag right = grow
        // side='left' means handle is on left edge of panel: drag left = grow
        const newWidth = side === 'right' ? startWidth + delta : startWidth - delta

        // Snap-to-collapse logic
        const snapThreshold = constraints.minWidth - SNAP_OFFSET
        const reExpandThreshold = constraints.minWidth + REEXPAND_OFFSET

        // Auto-collapse when dragged below threshold
        if (newWidth <= snapThreshold && !live.collapsed && !snapped) {
          snapped = true
          setInSnapZone(false)
          live.onCollapsedChange(true)
          return
        }

        // Re-expand only with sufficient drag distance (hysteresis)
        const reExpanding = live.collapsed && newWidth >= reExpandThreshold
        if (reExpanding) {
          live.onCollapsedChange(false)
          snapped = false
        }

        // Normal resize when not collapsed
        if (!live.collapsed || reExpanding) {
          currentWidth = live.clamp(newWidth)
          setExpandedWidth(currentWidth)
          // Pushing past the minimum: the panel will collapse if the drag goes on
          setInSnapZone(newWidth < constraints.minWidth)
        }
      }

      function onUp() {
        setIsDragging(false)
        setInSnapZone(false)
        try {
          target.releasePointerCapture(pointerId)
        } catch {
          // May already be released
        }
        document.removeEventListener('pointermove', onMove)
        document.removeEventListener('pointerup', onUp)
        document.removeEventListener('pointercancel', onUp)
        if (currentWidth !== startWidth) latestRef.current.onWidthCommit?.(currentWidth)
      }

      document.addEventListener('pointermove', onMove)
      document.addEventListener('pointerup', onUp)
      document.addEventListener('pointercancel', onUp)
    },
    [isDragging, width, side, constraints.minWidth],
  )

  // Double-click puts the panel back to its default width. The default is stored as chosen, not as clamped,
  // so it comes back at full size when a narrow window grows again.
  const onDoubleClick = useCallback(() => {
    if (constraints.defaultWidth === expandedWidth) return
    setExpandedWidth(constraints.defaultWidth)
    onWidthCommit?.(constraints.defaultWidth)
  }, [constraints.defaultWidth, expandedWidth, onWidthCommit])

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return

      let next: number
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        // Arrows move the edge the handle sits on: the right arrow grows a panel whose handle is on its right
        const growKey = side === 'right' ? 'ArrowRight' : 'ArrowLeft'
        const step = e.shiftKey ? KEY_STEP_LARGE : KEY_STEP
        next = width + (e.key === growKey ? step : -step)
      } else if (e.key === 'Home') {
        next = constraints.minWidth
      } else if (e.key === 'End') {
        next = effectiveMax
      } else if (e.key === 'Enter') {
        e.preventDefault()
        onCollapsedChange(true)
        return
      } else {
        return
      }

      e.preventDefault() // Home and End would otherwise scroll the page
      setWidth(next)
    },
    [side, width, constraints.minWidth, effectiveMax, onCollapsedChange, setWidth],
  )

  return {
    width: collapsed ? collapsedWidth : width,
    setWidth,
    isDragging,
    inSnapZone: inSnapZone && isDragging && !collapsed,
    handleProps: {
      onPointerDown,
      onDoubleClick,
      onKeyDown,
      role: 'separator' as const,
      'aria-orientation': 'vertical' as const,
      'aria-valuenow': width,
      'aria-valuemin': constraints.minWidth,
      'aria-valuemax': effectiveMax,
      tabIndex: 0,
    },
    shouldTransition: !isDragging,
  }
}
