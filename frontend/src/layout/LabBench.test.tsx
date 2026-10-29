import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import LabBench from './LabBench'
import { CENTER_MIN, PANEL_CONSTRAINTS, PANEL_IDS, PANEL_LABELS, PANEL_SHORTCUTS } from './layoutConstants'

const STORAGE_KEY = 'thotsakan-sidebar-state'

let root: Root
let container: HTMLDivElement
let smallScreen: boolean
let listeners: Set<() => void>

function mount() {
  root = createRoot(container)
  act(() => root.render(<LabBench
    controls={<input aria-label="Draft setting" defaultValue="original" />}
    observation={<p>Observation</p>}
    notebook={<p>Notebook</p>}
  />))
}

// Mounts again, e.g. after changing localStorage or stubbing ResizeObserver.
function remount() {
  act(() => root.unmount())
  mount()
}

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  localStorage.clear()
  smallScreen = false
  listeners = new Set()
  vi.stubGlobal('matchMedia', () => ({
    get matches() { return smallScreen },
    addEventListener: (_: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
  }))
  container = document.createElement('div')
  document.body.append(container)
  mount()
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function findButton(name: string) {
  return [...container.querySelectorAll('button')].find(element =>
    (element.getAttribute('aria-label') ?? element.textContent) === name)
}

function clickButton(name: string) {
  const button = findButton(name)
  expect(button).toBeDefined()
  act(() => button!.click())
}

function separators() {
  return [...container.querySelectorAll<HTMLElement>('[role="separator"]')]
}
const leftSeparator = () => separators()[0]
const rightSeparator = () => separators()[1]
const valueNow = (separator: HTMLElement) => Number(separator.getAttribute('aria-valuenow'))
const savedState = () => JSON.parse(localStorage.getItem(STORAGE_KEY)!)

function press(target: HTMLElement, key: string, init: KeyboardEventInit = {}) {
  act(() => { target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...init })) })
}

function doubleClick(target: HTMLElement) {
  act(() => { target.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })) })
}

function pointer(type: 'pointerdown' | 'pointermove' | 'pointerup', target: EventTarget, clientX: number) {
  act(() => { target.dispatchEvent(new MouseEvent(type, { bubbles: true, button: 0, clientX })) })
}

// jsdom has no layout and no ResizeObserver: fake both so tests can resize the bench and the center column.
type FakeObserver = { callback: ResizeObserverCallback; targets: Element[] }
let observers: FakeObserver[]
let benchWidth: number

function stubResizeObserver() {
  observers = []
  benchWidth = 0
  vi.stubGlobal('ResizeObserver', class {
    private readonly entry: FakeObserver
    constructor(callback: ResizeObserverCallback) {
      this.entry = { callback, targets: [] }
      observers.push(this.entry)
    }
    observe(target: Element) { this.entry.targets.push(target) }
    unobserve() {}
    disconnect() { observers = observers.filter(observer => observer !== this.entry) }
  })
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
    return this.classList.contains('lab-bench') ? benchWidth : 0
  })
}

function observersOf(selector: string) {
  return observers.filter(observer => observer.targets.some(target => target.matches(selector)))
}

function resizeBench(width: number) {
  benchWidth = width
  act(() => observersOf('.lab-bench').forEach(observer => observer.callback([], {} as ResizeObserver)))
}

function resizeCenter(width: number) {
  const entries = [{ contentRect: { width } }] as ResizeObserverEntry[]
  act(() => observersOf('main').forEach(observer => observer.callback(entries, {} as ResizeObserver)))
}

describe('lab panel continuity', () => {
  it('keeps edited controls mounted through sidebar collapse and expansion', () => {
    const field = container.querySelector('input')!
    field.value = 'unfinished draft'
    clickButton(PANEL_LABELS.left.hide)
    expect(container.querySelector<HTMLElement>('#lab-settings')!.hidden).toBe(true)
    clickButton(PANEL_LABELS.left.show)
    expect(container.querySelector('input')).toBe(field)
    expect(field.value).toBe('unfinished draft')
  })

  it('shows both panels on small screens without overwriting desktop collapse preference', () => {
    clickButton(PANEL_LABELS.left.hide)
    clickButton(PANEL_LABELS.right.hide)
    act(() => { smallScreen = true; listeners.forEach(listener => listener()) })
    expect(container.querySelector<HTMLElement>('#lab-settings')!.hidden).toBe(false)
    expect(container.querySelector<HTMLElement>('#lab-notebook')!.hidden).toBe(false)
    act(() => { smallScreen = false; listeners.forEach(listener => listener()) })
    expect(container.querySelector<HTMLElement>('#lab-settings')!.hidden).toBe(true)
    expect(container.querySelector<HTMLElement>('#lab-notebook')!.hidden).toBe(true)
  })

  it('keeps the panel titles and no hide buttons or handles when stacked', () => {
    act(() => { smallScreen = true; listeners.forEach(listener => listener()) })
    expect(findButton(PANEL_LABELS.left.hide)).toBeUndefined()
    expect(separators()).toHaveLength(0)
    const titles = [...container.querySelectorAll('h2')].map(heading => heading.textContent)
    expect(titles).toEqual([PANEL_LABELS.left.title, PANEL_LABELS.right.title])
  })
})

describe('panel chrome', () => {
  it.each(['left', 'right'] as const)('labels the %s hide button and rail from PANEL_LABELS', (side) => {
    const labels = PANEL_LABELS[side]
    const hide = findButton(labels.hide)!
    expect(hide.getAttribute('aria-controls')).toBe(PANEL_IDS[side])
    expect(hide.getAttribute('aria-expanded')).toBe('true')
    expect(hide.title).toContain(PANEL_SHORTCUTS[side])
    expect(container.querySelector(`#${PANEL_IDS[side]}`)!.getAttribute('aria-label')).toBe(labels.region)
    expect(findButton(labels.show)).toBeUndefined()

    clickButton(labels.hide)
    const rail = findButton(labels.show)!
    expect(rail.getAttribute('aria-controls')).toBe(PANEL_IDS[side])
    expect(rail.getAttribute('aria-expanded')).toBe('false')
    expect(rail.title).toContain(PANEL_SHORTCUTS[side])
    expect(rail.textContent).toBe(labels.title)
    // The panel stays mounted, only hidden
    expect(container.querySelector<HTMLElement>(`#${PANEL_IDS[side]}`)!.hidden).toBe(true)
  })

  it('puts the hide button on the outer edge of each panel', () => {
    const left = findButton(PANEL_LABELS.left.hide)!.parentElement!
    const right = findButton(PANEL_LABELS.right.hide)!.parentElement!
    expect(left.firstElementChild!.tagName).toBe('BUTTON')
    expect(right.lastElementChild!.tagName).toBe('BUTTON')
  })

  it('gives the resize handles an accessible name and the panel they control', () => {
    expect(leftSeparator().getAttribute('aria-label')).toBe('Resize settings')
    expect(leftSeparator().getAttribute('aria-controls')).toBe(PANEL_IDS.left)
    expect(rightSeparator().getAttribute('aria-label')).toBe('Resize notebook')
    expect(rightSeparator().getAttribute('aria-controls')).toBe(PANEL_IDS.right)
  })
})

describe('drag handle keyboard and reset', () => {
  it('resets to the default width on double-click, not to the saved width', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      leftWidth: 360, rightWidth: 420, leftCollapsed: false, rightCollapsed: false,
    }))
    remount()
    expect(valueNow(leftSeparator())).toBe(360)
    doubleClick(leftSeparator())
    expect(valueNow(leftSeparator())).toBe(PANEL_CONSTRAINTS.left.defaultWidth)
    expect(container.querySelector<HTMLElement>('#lab-settings')!.style.width).toBe('280px')
    expect(savedState().leftWidth).toBe(280)

    doubleClick(rightSeparator())
    expect(valueNow(rightSeparator())).toBe(PANEL_CONSTRAINTS.right.defaultWidth)
    expect(savedState().rightWidth).toBe(320)
    // Double-click used to collapse the panel
    expect(container.querySelector<HTMLElement>('#lab-settings')!.hidden).toBe(false)
  })

  it('moves by 16px with the arrows and 64px with Shift, saving each change', () => {
    press(leftSeparator(), 'ArrowRight')
    expect(valueNow(leftSeparator())).toBe(296)
    expect(savedState().leftWidth).toBe(296)
    press(leftSeparator(), 'ArrowLeft', { shiftKey: true })
    expect(valueNow(leftSeparator())).toBe(232)
    // The handle sits on the other side of the right panel, so the arrows mirror
    press(rightSeparator(), 'ArrowLeft')
    expect(valueNow(rightSeparator())).toBe(336)
    press(rightSeparator(), 'ArrowRight', { shiftKey: true })
    expect(valueNow(rightSeparator())).toBe(272)
    expect(savedState()).toMatchObject({ leftWidth: 232, rightWidth: 272 })
  })

  it('jumps to the minimum with Home and the maximum with End', () => {
    press(leftSeparator(), 'End')
    expect(valueNow(leftSeparator())).toBe(PANEL_CONSTRAINTS.left.maxWidth)
    press(leftSeparator(), 'Home')
    expect(valueNow(leftSeparator())).toBe(PANEL_CONSTRAINTS.left.minWidth)
    press(rightSeparator(), 'End')
    expect(valueNow(rightSeparator())).toBe(PANEL_CONSTRAINTS.right.maxWidth)
    press(rightSeparator(), 'Home')
    expect(valueNow(rightSeparator())).toBe(PANEL_CONSTRAINTS.right.minWidth)
    expect(savedState()).toMatchObject({ leftWidth: 200, rightWidth: 240 })
  })

  it('does not move past the limits', () => {
    press(leftSeparator(), 'Home')
    press(leftSeparator(), 'ArrowLeft', { shiftKey: true })
    expect(valueNow(leftSeparator())).toBe(PANEL_CONSTRAINTS.left.minWidth)
    press(leftSeparator(), 'End')
    press(leftSeparator(), 'ArrowRight', { shiftKey: true })
    expect(valueNow(leftSeparator())).toBe(PANEL_CONSTRAINTS.left.maxWidth)
  })

  it('hides the panel with Enter', () => {
    press(leftSeparator(), 'Enter')
    expect(container.querySelector<HTMLElement>('#lab-settings')!.hidden).toBe(true)
    expect(findButton(PANEL_LABELS.left.show)).toBeDefined()
    expect(separators()).toHaveLength(1)
    press(separators()[0], 'Enter') // the right panel's handle is the only one left
    expect(container.querySelector<HTMLElement>('#lab-notebook')!.hidden).toBe(true)
    expect(findButton(PANEL_LABELS.right.show)).toBeDefined()
    expect(separators()).toHaveLength(0)
  })

  it('leaves other keys alone', () => {
    const event = new KeyboardEvent('keydown', { key: 'a', bubbles: true, cancelable: true })
    act(() => { leftSeparator().dispatchEvent(event) })
    expect(event.defaultPrevented).toBe(false)
    const home = new KeyboardEvent('keydown', { key: 'Home', bubbles: true, cancelable: true })
    act(() => { leftSeparator().dispatchEvent(home) })
    expect(home.defaultPrevented).toBe(true)
  })
})

describe('drag handle pointer', () => {
  it('resizes while dragging and saves the width on release', () => {
    pointer('pointerdown', leftSeparator(), 500)
    pointer('pointermove', document, 540)
    expect(valueNow(leftSeparator())).toBe(320)
    expect(leftSeparator().classList).toContain('is-dragging')
    expect(savedState().leftWidth).toBe(280)
    pointer('pointerup', document, 540)
    expect(leftSeparator().classList).not.toContain('is-dragging')
    expect(savedState().leftWidth).toBe(320)
  })

  it('grows the right panel when dragged to the left', () => {
    pointer('pointerdown', rightSeparator(), 900)
    pointer('pointermove', document, 860)
    pointer('pointerup', document, 860)
    expect(valueNow(rightSeparator())).toBe(360)
    expect(savedState().rightWidth).toBe(360)
  })

  it('warns when pushed past the minimum, collapses further out, and re-expands on the way back', () => {
    pointer('pointerdown', leftSeparator(), 500)
    pointer('pointermove', document, 420) // 200
    expect(leftSeparator().classList).not.toContain('is-snap')
    pointer('pointermove', document, 410) // 190: below the minimum, not yet collapsing
    expect(leftSeparator().classList).toContain('is-snap')
    expect(valueNow(leftSeparator())).toBe(PANEL_CONSTRAINTS.left.minWidth)
    pointer('pointermove', document, 380) // 160: collapses
    expect(container.querySelector<HTMLElement>('#lab-settings')!.hidden).toBe(true)
    pointer('pointermove', document, 520) // 300: comes back
    expect(container.querySelector<HTMLElement>('#lab-settings')!.hidden).toBe(false)
    expect(valueNow(leftSeparator())).toBe(300)
    pointer('pointerup', document, 520)
    expect(savedState()).toMatchObject({ leftCollapsed: false, leftWidth: 300 })
  })
})

describe('fitting the saved widths to the bench', () => {
  beforeEach(() => {
    stubResizeObserver()
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      leftWidth: 400, rightWidth: 480, leftCollapsed: false, rightCollapsed: false,
    }))
  })

  function centerWidth(width: number) {
    const left = container.querySelector<HTMLElement>('#lab-settings')!.style.width
    const right = container.querySelector<HTMLElement>('#lab-notebook')!.style.width
    return width - parseInt(left) - parseInt(right) - 16
  }

  it('keeps the center at CENTER_MIN or wider whenever the bench resizes, and restores the saved widths', () => {
    benchWidth = 1300
    remount()
    expect(valueNow(leftSeparator())).toBe(244)
    expect(leftSeparator().getAttribute('aria-valuemax')).toBe('244')
    expect(valueNow(rightSeparator())).toBe(324)
    expect(centerWidth(1300)).toBeGreaterThanOrEqual(CENTER_MIN)

    resizeBench(1200)
    expect(valueNow(leftSeparator())).toBe(PANEL_CONSTRAINTS.left.minWidth)
    expect(valueNow(rightSeparator())).toBe(PANEL_CONSTRAINTS.right.minWidth)
    expect(centerWidth(1200)).toBeGreaterThanOrEqual(CENTER_MIN)

    resizeBench(1600)
    expect(valueNow(leftSeparator())).toBe(400)
    expect(valueNow(rightSeparator())).toBe(480)
    // Clamping to a narrow window never overwrote what the user chose
    expect(savedState()).toMatchObject({ leftWidth: 400, rightWidth: 480 })
  })

  it('saves the default width on double-click even when a narrow bench shows less', () => {
    benchWidth = 1300
    remount()
    expect(valueNow(leftSeparator())).toBe(244)
    doubleClick(leftSeparator())
    expect(valueNow(leftSeparator())).toBe(244)
    expect(savedState().leftWidth).toBe(PANEL_CONSTRAINTS.left.defaultWidth)
    resizeBench(1600)
    expect(valueNow(leftSeparator())).toBe(PANEL_CONSTRAINTS.left.defaultWidth)
  })

  it('leaves the widths alone while the bench is unmeasured', () => {
    benchWidth = 0
    remount()
    expect(valueNow(leftSeparator())).toBe(400)
    expect(valueNow(rightSeparator())).toBe(480)
  })

  it('tells Plotly about the center resizing at most once per frame, and once more when a drag ends', () => {
    let frames: FrameRequestCallback[] = []
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback))
    vi.stubGlobal('cancelAnimationFrame', () => {})
    const flushFrames = () => {
      const pending = frames
      frames = []
      act(() => pending.forEach(callback => callback(0)))
    }
    const onResize = vi.fn()
    window.addEventListener('resize', onResize)
    try {
      benchWidth = 1600
      remount()

      for (const width of [1000, 1010, 1020]) resizeCenter(width)
      expect(onResize).not.toHaveBeenCalled()
      expect(frames).toHaveLength(1)
      flushFrames()
      expect(onResize).toHaveBeenCalledTimes(1)

      pointer('pointerdown', leftSeparator(), 500)
      pointer('pointermove', document, 480)
      expect(frames).toHaveLength(0)
      pointer('pointerup', document, 480)
      expect(frames).toHaveLength(1)
      flushFrames()
      expect(onResize).toHaveBeenCalledTimes(2)
    } finally {
      window.removeEventListener('resize', onResize)
    }
  })
})
