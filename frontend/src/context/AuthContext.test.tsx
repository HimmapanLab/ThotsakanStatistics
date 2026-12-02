import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { AuthProvider, GUEST_PATH, useAuth } from './AuthContext'

type Seen = ReturnType<typeof useAuth>
let seen: Seen | null = null
function Probe() {
  seen = useAuth()
  return null
}

const GUEST = { email: 'guest-ab12', name: 'Guest', picture: '', guest: true }

/** Fake backend: the config says whether guests are allowed; nobody is signed in yet. */
function backend(guestAllowed: boolean) {
  const calls: string[] = []
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    calls.push(url)
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
    if (url.endsWith('/api/auth/config')) {
      return json({ enabled: true, demo: false, guest: guestAllowed, clientId: 'id', allowedDomain: 'cmkl.ac.th' })
    }
    if (url.endsWith('/api/auth/me')) return json({ detail: 'Sign in' }, 401)
    if (url.endsWith('/api/auth/guest')) return guestAllowed ? json(GUEST) : json({ detail: 'Guest access is off.' }, 404)
    return json({}, 404)
  })
  vi.stubGlobal('fetch', fetchMock)
  return calls
}

let root: Root | null = null
async function mount() {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  const container = document.createElement('div')
  root = createRoot(container)
  await act(async () => root!.render(<AuthProvider><Probe /></AuthProvider>))
  await act(async () => { await new Promise((r) => setTimeout(r, 0)) })
}

beforeEach(() => { seen = null })
afterEach(async () => {
  if (root) await act(async () => root!.unmount())
  root = null
  vi.unstubAllGlobals()
  window.history.replaceState(null, '', '/')
})

it('enters as a guest straight from the poster link when guests are allowed', async () => {
  window.history.replaceState(null, '', GUEST_PATH)
  const calls = backend(true)
  await mount()
  expect(calls.some((u) => u.endsWith('/api/auth/guest'))).toBe(true)
  expect(seen?.status).toBe('signedIn')
  expect(seen?.user?.guest).toBe(true)
  expect(window.location.pathname).toBe('/')  // the guest link is replaced by the app's normal address
})

it('does not create a guest session on the normal address', async () => {
  const calls = backend(true)
  await mount()
  expect(calls.some((u) => u.endsWith('/api/auth/guest'))).toBe(false)
  expect(seen?.status).toBe('signedOut')
})

it('falls back to the sign-in screen when the server has guest access off', async () => {
  window.history.replaceState(null, '', GUEST_PATH)
  const calls = backend(false)
  await mount()
  expect(calls.some((u) => u.endsWith('/api/auth/guest'))).toBe(false)
  expect(seen?.status).toBe('signedOut')
})

it('lets a visitor continue as a guest from the sign-in screen', async () => {
  backend(true)
  await mount()
  await act(async () => { await seen!.continueAsGuest() })
  expect(seen?.status).toBe('signedIn')
  expect(seen?.user?.name).toBe('Guest')
})
