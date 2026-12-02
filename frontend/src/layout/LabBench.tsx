import { type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLocalStorageState } from '../hooks/useLocalStorageState'
import { useResizablePanel } from '../hooks/useResizablePanel'
import { useSidebarKeyboard } from '../hooks/useSidebarKeyboard'
import DragHandle from '../components/DragHandle'
import CollapsedRail from '../components/CollapsedRail'
import PanelHeader from '../components/PanelHeader'
import { PANEL_COLLAPSED_WIDTH, PANEL_CONSTRAINTS, PANEL_IDS, PANEL_LABELS } from './layoutConstants'

// ── Persisted state shape ──────────────────────────────────────────────────────

interface SidebarState {
  leftWidth: number
  rightWidth: number
  leftCollapsed: boolean
  rightCollapsed: boolean
}

const DEFAULTS: SidebarState = {
  leftWidth: PANEL_CONSTRAINTS.left.defaultWidth,
  rightWidth: PANEL_CONSTRAINTS.right.defaultWidth,
  leftCollapsed: false,
  rightCollapsed: false,
}

function isValidSidebarState(v: unknown): v is SidebarState {
  if (typeof v !== 'object' || v === null) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.leftWidth === 'number' &&
    typeof o.rightWidth === 'number' &&
    typeof o.leftCollapsed === 'boolean' &&
    typeof o.rightCollapsed === 'boolean' &&
    isFinite(o.leftWidth) &&
    isFinite(o.rightWidth) &&
    o.leftWidth >= PANEL_CONSTRAINTS.left.minWidth &&
    o.leftWidth <= PANEL_CONSTRAINTS.left.maxWidth &&
    o.rightWidth >= PANEL_CONSTRAINTS.right.minWidth &&
    o.rightWidth <= PANEL_CONSTRAINTS.right.maxWidth
  )
}

// ── Component ──────────────────────────────────────────────────────────────────

interface LabBenchProps {
  controls: ReactNode
  observation: ReactNode
  notebook: ReactNode
}

export default function LabBench({ controls, observation, notebook }: LabBenchProps) {
  const containerElRef = useRef<HTMLDivElement | null>(null)
  const [stacked, setStacked] = useState(() => window.matchMedia('(max-width: 1199px)').matches)
  // Measured width of the bench; 0 until measured (and in jsdom), which leaves the panels unclamped
  const [benchWidth, setBenchWidth] = useState(0)

  useEffect(() => {
    const media = window.matchMedia('(max-width: 1199px)')
    const update = () => setStacked(media.matches)
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])

  // Read before paint so saved widths are clamped to the real width on the first frame.
  useLayoutEffect(() => {
    const bench = containerElRef.current
    if (!bench || typeof ResizeObserver === 'undefined') return
    const measure = () => setBenchWidth(bench.offsetWidth)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(bench)
    return () => observer.disconnect()
  }, [])

  // Plotly listens to window resize, while sidebar resizing changes only its container.
  // At most one notification per frame, so a drag doesn't re-layout every chart on every pixel.
  const resizeFrameRef = useRef(0)
  const notifyPlots = useCallback(() => {
    if (resizeFrameRef.current) return
    resizeFrameRef.current = requestAnimationFrame(() => {
      resizeFrameRef.current = 0
      window.dispatchEvent(new Event('resize'))
    })
  }, [])

  useEffect(() => () => {
    cancelAnimationFrame(resizeFrameRef.current)
    resizeFrameRef.current = 0
  }, [])

  useEffect(() => {
    const observation = containerElRef.current?.querySelector('main')
    if (!observation || typeof ResizeObserver === 'undefined') return
    let previousWidth = -1
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width === previousWidth) return
      previousWidth = entry.contentRect.width
      // Notify without remounting charts or their settings.
      notifyPlots()
    })
    observer.observe(observation)
    return () => observer.disconnect()
  }, [notifyPlots])

  // 1. Persisted sidebar widths + collapsed states
  const [state, setState] = useLocalStorageState<SidebarState>({
    key: 'thotsakan-sidebar-state',
    defaultValue: DEFAULTS,
    validate: isValidSidebarState,
  })

  const setLeftCollapsed = useCallback(
    (c: boolean) => setState((p) => ({ ...p, leftCollapsed: c })),
    [setState],
  )
  const setRightCollapsed = useCallback(
    (c: boolean) => setState((p) => ({ ...p, rightCollapsed: c })),
    [setState],
  )
  const commitLeftWidth = useCallback(
    (w: number) => setState((p) => (p.leftWidth === w ? p : { ...p, leftWidth: w })),
    [setState],
  )
  const commitRightWidth = useCallback(
    (w: number) => setState((p) => (p.rightWidth === w ? p : { ...p, rightWidth: w })),
    [setState],
  )

  // 2. Resizable panels
  const leftPanel = useResizablePanel({
    constraints: PANEL_CONSTRAINTS.left,
    initialWidth: state.leftWidth,
    side: 'right',
    collapsed: state.leftCollapsed,
    onCollapsedChange: setLeftCollapsed,
    onWidthCommit: commitLeftWidth,
    containerWidth: benchWidth,
    otherPanelWidth: state.rightCollapsed ? PANEL_COLLAPSED_WIDTH : state.rightWidth,
  })

  const rightPanel = useResizablePanel({
    constraints: PANEL_CONSTRAINTS.right,
    initialWidth: state.rightWidth,
    side: 'left',
    collapsed: state.rightCollapsed,
    onCollapsedChange: setRightCollapsed,
    onWidthCommit: commitRightWidth,
    containerWidth: benchWidth,
    otherPanelWidth: state.leftCollapsed ? PANEL_COLLAPSED_WIDTH : state.leftWidth,
  })

  // 3. Keyboard shortcuts
  useSidebarKeyboard({
    enabled: !stacked,
    onToggleLeft: () => setLeftCollapsed(!state.leftCollapsed),
    onToggleRight: () => setRightCollapsed(!state.rightCollapsed),
  })

  const anyDragging = leftPanel.isDragging || rightPanel.isDragging

  // One closing notification when a drag ends, so charts settle at the final width.
  const wasDraggingRef = useRef(false)
  useEffect(() => {
    if (wasDraggingRef.current && !anyDragging) notifyPlots()
    wasDraggingRef.current = anyDragging
  }, [anyDragging, notifyPlots])

  const leftHidden = !stacked && state.leftCollapsed
  const rightHidden = !stacked && state.rightCollapsed

  return (
    <div ref={containerElRef} className="lab-bench">
      {/* Drag overlay — captures pointer events during resize */}
      {anyDragging && <div className="drag-overlay" />}

      {/* ── Left sidebar ── */}
      {leftHidden && <CollapsedRail side="left" onExpand={() => setLeftCollapsed(false)} />}
        <aside
          id={PANEL_IDS.left}
          aria-label={PANEL_LABELS.left.region}
          hidden={leftHidden}
          style={{ width: stacked ? undefined : leftPanel.width }}
          className={`lab-settings
            ${leftPanel.shouldTransition ? 'sidebar-transition' : ''}`}
        >
          {stacked
            ? <h2 className="text-base font-semibold mb-4">{PANEL_LABELS.left.title}</h2>
            : <PanelHeader side="left" onHide={() => setLeftCollapsed(true)} />}
          {controls}
        </aside>

      {/* Left drag handle */}
      {!stacked && !state.leftCollapsed && (
        <DragHandle
          {...leftPanel.handleProps}
          aria-label={`Resize ${PANEL_LABELS.left.title.toLowerCase()}`}
          aria-controls={PANEL_IDS.left}
          isDragging={leftPanel.isDragging}
          inSnapZone={leftPanel.inSnapZone}
        />
      )}

      {/* ── Center ── */}
      <main id="lab-observation" aria-label="Observation" className="lab-observation">
        {observation}
      </main>

      {/* Right drag handle */}
      {!stacked && !state.rightCollapsed && (
        <DragHandle
          {...rightPanel.handleProps}
          aria-label={`Resize ${PANEL_LABELS.right.title.toLowerCase()}`}
          aria-controls={PANEL_IDS.right}
          isDragging={rightPanel.isDragging}
          inSnapZone={rightPanel.inSnapZone}
        />
      )}

      {/* ── Right sidebar ── */}
      {rightHidden && <CollapsedRail side="right" onExpand={() => setRightCollapsed(false)} />}
        <aside
          id={PANEL_IDS.right}
          aria-label={PANEL_LABELS.right.region}
          hidden={rightHidden}
          style={{ width: stacked ? undefined : rightPanel.width }}
          className={`lab-notebook
            ${rightPanel.shouldTransition ? 'sidebar-transition' : ''}`}
        >
          {stacked
            ? <h2 className="text-base font-semibold mb-4">{PANEL_LABELS.right.title}</h2>
            : <PanelHeader side="right" onHide={() => setRightCollapsed(true)} />}
          {notebook}
        </aside>
    </div>
  )
}
