// context/AuthContext.tsx
// Google sign-in state. The backend owns verification and the session cookie;
// this only drives the UI (config → /me → login gate → app).

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'

export interface AuthUser {
  email: string
  name: string
  picture: string
  guest?: boolean
}

interface AuthConfig {
  enabled: boolean
  demo?: boolean
  /** The server lets visitors in as guests (GUEST_ACCESS). */
  guest?: boolean
  clientId: string
  allowedDomain: string
}

/** The link printed on the event poster's QR code: opening it enters as a guest, no sign-in. */
export const GUEST_PATH = '/try'

function onGuestLink(): boolean {
  return window.location.pathname.replace(/\/+$/, '') === GUEST_PATH
}

/** Once in, show the app's normal address instead of the guest link. */
function leaveGuestLink(): void {
  if (onGuestLink()) window.history.replaceState(window.history.state, '', '/' + window.location.search + window.location.hash)
}

type Status = 'loading' | 'signedOut' | 'signedIn' | 'error'

interface AuthContextValue {
  status: Status
  user: AuthUser | null
  config: AuthConfig | null
  error: string
  signIn: (googleCredential: string) => Promise<void>
  continueAsGuest: () => Promise<void>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

async function errorDetail(res: Response): Promise<string> {
  try {
    const body = await res.json()
    if (typeof body.detail === 'string') return body.detail
  } catch {
    // not JSON
  }
  return `Request failed (status ${res.status})`
}

/** Asks the server for a guest session; the user on success, otherwise the error to show. */
async function requestGuest(): Promise<AuthUser | string> {
  const res = await fetch('/api/auth/guest', { method: 'POST' })
  return res.ok ? (await res.json() as AuthUser) : errorDetail(res)
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading')
  const [user, setUser] = useState<AuthUser | null>(null)
  const [config, setConfig] = useState<AuthConfig | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const cfgRes = await fetch('/api/auth/config')
        if (!cfgRes.ok) throw new Error(await errorDetail(cfgRes))
        const cfg: AuthConfig = await cfgRes.json()
        if (cancelled) return
        setConfig(cfg)

        const meRes = await fetch('/api/auth/me')
        if (cancelled) return
        if (meRes.ok) {
          setUser(await meRes.json())
          setStatus('signedIn')
          leaveGuestLink()
        } else if (cfg.guest && onGuestLink()) {
          const guest = await requestGuest()
          if (cancelled) return
          if (typeof guest === 'string') {
            setError(guest)
            setStatus('signedOut')
          } else {
            setUser(guest)
            setStatus('signedIn')
            leaveGuestLink()
          }
        } else {
          setStatus('signedOut')
        }
      } catch (e) {
        if (cancelled) return
        setError(e instanceof Error ? e.message : String(e))
        setStatus('error')
      }
    })()
    return () => { cancelled = true }
  }, [])

  // Any data call that comes back 401 means the session cookie expired:
  // drop to the login screen instead of leaving every tab showing errors.
  useEffect(() => {
    const original = window.fetch
    window.fetch = async (...args) => {
      const res = await original(...args)
      const input = args[0]
      const url = typeof input === 'string' ? input : input instanceof URL ? input.pathname : input.url
      if (res.status === 401 && url.includes('/api/') && !url.includes('/api/auth/')) {
        setUser(null)
        setError('Your session expired. Please sign in again.')
        setStatus('signedOut')
      }
      return res
    }
    return () => { window.fetch = original }
  }, [])

  const signIn = useCallback(async (credential: string) => {
    setError('')
    const res = await fetch('/api/auth/google', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ credential }),
    })
    if (!res.ok) {
      setError(await errorDetail(res))
      return
    }
    setUser(await res.json())
    setStatus('signedIn')
  }, [])

  const continueAsGuest = useCallback(async () => {
    setError('')
    const guest = await requestGuest()
    if (typeof guest === 'string') {
      setError(guest)
      return
    }
    setUser(guest)
    setStatus('signedIn')
    leaveGuestLink()
  }, [])

  const signOut = useCallback(async () => {
    await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {})
    window.google?.accounts.id.disableAutoSelect()
    setUser(null)
    setError('')
    setStatus('signedOut')
  }, [])

  const value = useMemo(
    () => ({ status, user, config, error, signIn, continueAsGuest, signOut }),
    [status, user, config, error, signIn, continueAsGuest, signOut],
  )
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}
