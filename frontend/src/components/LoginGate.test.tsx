import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import LoginGate from './LoginGate'

const auth = vi.hoisted(() => ({
  status: 'signedOut' as const,
  error: '',
  continueAsGuest: vi.fn(async () => {}),
  signIn: async () => {},
  config: { enabled: true, demo: false, guest: false, clientId: '', allowedDomain: 'cmkl.ac.th' },
}))
vi.mock('../context/AuthContext', () => ({ useAuth: () => auth }))

async function render() {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  const container = document.createElement('div')
  const root = createRoot(container)
  await act(async () => root.render(<LoginGate><p>app</p></LoginGate>))
  return { container, unmount: () => act(async () => root.unmount()) }
}

afterEach(() => {
  auth.config.guest = false
  auth.continueAsGuest.mockClear()
})

it('offers "Continue as guest" while the server allows guests', async () => {
  auth.config.guest = true
  const { container, unmount } = await render()
  const button = [...container.querySelectorAll('button')].find((b) => b.textContent === 'Continue as guest')
  expect(button).toBeDefined()
  await act(async () => { button!.click() })
  expect(auth.continueAsGuest).toHaveBeenCalledOnce()
  await unmount()
})

it('shows only the Google sign-in when guest access is off', async () => {
  const { container, unmount } = await render()
  expect(container.textContent).not.toContain('Continue as guest')
  expect(container.textContent).toContain('Sign in with your @cmkl.ac.th Google account.')
  await unmount()
})
