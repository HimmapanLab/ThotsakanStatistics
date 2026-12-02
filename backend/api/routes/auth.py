from fastapi import APIRouter, Depends, HTTPException, Response, status
from pydantic import BaseModel

from api.deps import require_user
from config import Settings, get_settings
from services.auth import (
    SESSION_COOKIE, AuthError, User, issue_guest_token, issue_session_token, verify_google_credential,
)

router = APIRouter()


class GoogleLoginRequest(BaseModel):
    credential: str


def _user_json(user: User) -> dict:
    return {"email": user.email, "name": user.name, "picture": user.picture, "guest": user.guest}


def _set_session_cookie(response: Response, token: str, hours: int, settings: Settings) -> None:
    response.set_cookie(
        SESSION_COOKIE,
        token,
        max_age=hours * 3600,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        path="/",
    )


@router.get("/config")
def auth_config(settings: Settings = Depends(get_settings)):
    """Public: lets the frontend get the (non-secret) client ID at runtime,
    so the same built image works for any deployment."""
    return {
        "enabled": settings.login_required,
        "demo": settings.demo_mode,
        "guest": settings.guests_allowed,
        "clientId": settings.google_client_id,
        "allowedDomain": settings.allowed_domain,
    }


@router.post("/google")
def google_login(body: GoogleLoginRequest, response: Response,
                 settings: Settings = Depends(get_settings)):
    if not settings.login_required:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Authentication is disabled.")
    try:
        user = verify_google_credential(body.credential, settings)
    except AuthError as exc:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, str(exc))
    _set_session_cookie(response, issue_session_token(user, settings), settings.session_hours, settings)
    return _user_json(user)


@router.post("/guest")
def guest_login(response: Response, settings: Settings = Depends(get_settings)):
    """Public, only while GUEST_ACCESS is on: a visitor (for example from the event poster's QR code)
    enters without a Google account and gets a short guest session with the demo upload limit."""
    if not settings.guests_allowed:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Guest access is off. Sign in with your CMKL Google account.")
    token, guest = issue_guest_token(settings)
    _set_session_cookie(response, token, settings.guest_hours, settings)
    return _user_json(guest)


@router.get("/me")
def me(user: User = Depends(require_user)):
    return _user_json(user)


@router.post("/logout")
def logout(response: Response):
    response.delete_cookie(SESSION_COOKIE, path="/")
    return {"status": "ok"}
