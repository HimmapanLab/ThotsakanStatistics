// Layout numbers and panel names shared by LabBench, its hooks and the panel chrome.

/** Narrowest the center (results) column may get while both panels are docked. */
export const CENTER_MIN = 560

/** Width of a drag handle in the layout. Keep equal to --drag-handle-width in style.css. */
export const DRAG_HANDLE_WIDTH = 8

/** Width of a collapsed panel's rail. Keep equal to --sidebar-collapsed-width in style.css. */
export const PANEL_COLLAPSED_WIDTH = 40

/** Default, minimum and maximum width of each side panel, in px. */
export const PANEL_CONSTRAINTS = {
  left: { defaultWidth: 280, minWidth: 200, maxWidth: 400 },
  right: { defaultWidth: 320, minWidth: 240, maxWidth: 480 },
} as const

/** DOM ids of the side panels, used for aria-controls. */
export const PANEL_IDS = { left: 'lab-settings', right: 'lab-notebook' } as const

/** One name per panel; every header, rail and aria-label reads from here. */
export const PANEL_LABELS = {
  left: { title: 'Settings', hide: 'Hide settings', show: 'Show settings', region: 'Analysis settings' },
  right: { title: 'Notebook', hide: 'Hide notebook', show: 'Show notebook', region: 'Analysis notebook' },
} as const

/** Keyboard shortcut that toggles each panel (see useSidebarKeyboard), for tooltips. */
export const PANEL_SHORTCUTS = { left: 'Ctrl+B', right: 'Ctrl+J' } as const
