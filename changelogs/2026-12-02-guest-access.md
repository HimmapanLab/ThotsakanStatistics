# 2026-12-02 — Guest access from the showcase poster (pending Irving's approval)

Visitors who scan the showcase poster's QR code can try the app without a Google account. Off by default; it reopens the 2026-10-28 demo-mode decision, so it stays off until Irving approves the proposed entry in `docs/decisions.md`.

- `GUEST_ACCESS=true` adds `POST /api/auth/guest`: a 2-hour (`GUEST_SESSION_HOURS`) HttpOnly session for a random `guest-…` id. `/api/auth/config` reports `"guest": true`; `/api/auth/me` reports `"guest"` for the signed-in user.
- Guest tokens carry their own claim and are re-checked on every request: turning the switch off ends every guest session, and a guest token can never pass the `@cmkl.ac.th` check. Students are unaffected.
- Guests get the demo upload cap (10 MB, `api/deps.settings_for_user`); with guests on, `SESSION_MEMORY_MB` defaults to 1024 for the whole server.
- Frontend: opening `/try` enters as a guest and then shows `/`; the sign-in screen offers **Continue as guest**; the logo bar shows a "Guest" label (never the random id) next to Sign out. With guests off, `/try` is the normal sign-in page.

Tests: `backend/tests/api/test_auth.py` (closed by default, guest session, separate identities, switch-off revokes, no domain bypass, students unaffected, demo/dev ignore it, upload cap, env defaults), `frontend/src/context/AuthContext.test.tsx`, `frontend/src/components/LoginGate.test.tsx`, `frontend/src/layout/LogoBar.test.tsx`.
