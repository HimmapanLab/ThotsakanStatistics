import time

import jwt
import pytest
from fastapi.testclient import TestClient

import api.routes.auth as auth_routes
from api.deps import require_user, settings_for_user
from config import Settings, get_settings, validate_settings
from main import app
from services.auth import AuthError, SESSION_COOKIE, User, is_allowed_email, issue_guest_token, read_session_token, issue_session_token

SECRET = "x" * 40


def make_settings(**kw) -> Settings:
    base = dict(auth_disabled=False, google_client_id="client-id", allowed_domain="cmkl.ac.th",
                secret_key=SECRET, session_hours=12, cookie_secure=False)
    base.update(kw)
    return Settings(**base)


@pytest.fixture
def client(request):
    settings = getattr(request, "param", None) or make_settings()
    app.dependency_overrides.pop(require_user, None)  # real gate
    app.dependency_overrides[get_settings] = lambda: settings
    yield TestClient(app)
    app.dependency_overrides.pop(get_settings, None)


def test_domain_check():
    assert is_allowed_email("Ada@CMKL.ac.th", "cmkl.ac.th")
    assert not is_allowed_email("ada@gmail.com", "cmkl.ac.th")
    assert not is_allowed_email("ada@evil-cmkl.ac.th", "cmkl.ac.th")
    assert not is_allowed_email("ada@cmkl.ac.th.evil.com", "cmkl.ac.th")
    assert not is_allowed_email("ada@sub.cmkl.ac.th", "cmkl.ac.th")


def test_data_routes_require_login(client):
    assert client.post("/api/descriptive/compute", json={}).status_code == 401
    assert client.post("/api/data/upload").status_code == 401
    assert client.get("/api/auth/me").status_code == 401


def test_open_routes(client):
    assert client.get("/api/health").status_code == 200
    body = client.get("/api/auth/config").json()
    assert body == {"enabled": True, "demo": False, "guest": False, "clientId": "client-id", "allowedDomain": "cmkl.ac.th"}


def test_login_sets_cookie_and_grants_access(client, monkeypatch):
    monkeypatch.setattr(auth_routes, "verify_google_credential",
                        lambda cred, s: User(email="ada@cmkl.ac.th", name="Ada"))
    r = client.post("/api/auth/google", json={"credential": "good"})
    assert r.status_code == 200 and r.json()["email"] == "ada@cmkl.ac.th"
    assert "httponly" in r.headers["set-cookie"].lower()
    assert client.get("/api/auth/me").json()["email"] == "ada@cmkl.ac.th"
    client.post("/api/auth/logout")
    assert client.get("/api/auth/me").status_code == 401


def test_rejected_credential(client, monkeypatch):
    def boom(cred, s):
        raise AuthError("Only @cmkl.ac.th accounts can sign in.")
    monkeypatch.setattr(auth_routes, "verify_google_credential", boom)
    r = client.post("/api/auth/google", json={"credential": "bad"})
    assert r.status_code == 401 and SESSION_COOKIE not in r.cookies


@pytest.mark.parametrize("claims,ok", [
    ({"email": "a@cmkl.ac.th", "email_verified": True}, True),
    ({"email": "a@cmkl.ac.th", "email_verified": False}, False),
    ({"email": "a@gmail.com", "email_verified": True}, False),
])
def test_google_claim_checks(monkeypatch, claims, ok):
    import services.auth as svc
    monkeypatch.setattr(svc.id_token, "verify_oauth2_token", lambda *a, **k: claims)
    if ok:
        assert svc.verify_google_credential("t", make_settings()).email == "a@cmkl.ac.th"
    else:
        with pytest.raises(AuthError):
            svc.verify_google_credential("t", make_settings())


def test_session_token_tamper_and_expiry():
    s = make_settings()
    good = issue_session_token(User(email="a@cmkl.ac.th"), s)
    assert read_session_token(good, s).email == "a@cmkl.ac.th"
    assert read_session_token(good, make_settings(secret_key="y" * 40)) is None
    assert read_session_token(good, make_settings(allowed_domain="other.ac.th")) is None
    expired = jwt.encode({"iss": "thotsakan-stats", "sub": "a@cmkl.ac.th", "exp": int(time.time()) - 5},
                         SECRET, algorithm="HS256")
    assert read_session_token(expired, s) is None
    forged = jwt.encode({"iss": "thotsakan-stats", "sub": "a@cmkl.ac.th", "exp": int(time.time()) + 99}, "z" * 40, algorithm="HS256")
    assert read_session_token(forged, s) is None


@pytest.mark.parametrize("client", [make_settings(auth_disabled=True)], indirect=True)
def test_auth_disabled_bypass(client):
    assert client.get("/api/auth/me").status_code == 200
    assert client.post("/api/auth/google", json={"credential": "x"}).status_code == 400


@pytest.mark.parametrize("client", [make_settings(demo_mode=True, google_client_id="", secret_key="")],
                         indirect=True)
def test_demo_mode_opens_the_app_without_login(client):
    body = client.get("/api/auth/config").json()
    assert body["enabled"] is False and body["demo"] is True
    assert client.get("/api/auth/me").json()["name"] == "Demo user"
    assert client.post("/api/auth/google", json={"credential": "x"}).status_code == 400


def test_demo_mode_needs_no_google_credentials():
    validate_settings(make_settings(demo_mode=True, google_client_id="", secret_key=""))
    with pytest.raises(RuntimeError):
        validate_settings(make_settings(google_client_id="", secret_key=""))


@pytest.mark.parametrize("env,upload_mb,memory_mb", [
    ({}, 100, 0),
    ({"DEMO_MODE": "true"}, 10, 1024),
    ({"DEMO_MODE": "true", "MAX_UPLOAD_MB": "5", "SESSION_MEMORY_MB": "256"}, 5, 256),
])
def test_demo_mode_limits_from_the_environment(monkeypatch, env, upload_mb, memory_mb):
    for name in ("DEMO_MODE", "MAX_UPLOAD_MB", "SESSION_MEMORY_MB"):
        monkeypatch.delenv(name, raising=False)
    for name, value in env.items():
        monkeypatch.setenv(name, value)
    get_settings.cache_clear()
    try:
        s = get_settings()
        assert (s.max_upload_mb, s.session_memory_mb) == (upload_mb, memory_mb)
    finally:
        get_settings.cache_clear()


# --- Guest access (GUEST_ACCESS): visitors from the event poster enter without a Google account ---

GUESTS_ON = make_settings(guest_access=True)


def test_guest_entry_is_closed_by_default(client):
    r = client.post("/api/auth/guest")
    assert r.status_code == 404 and SESSION_COOKIE not in r.cookies
    assert client.get("/api/auth/config").json()["guest"] is False


@pytest.mark.parametrize("client", [GUESTS_ON], indirect=True)
def test_guest_entry_opens_the_app_with_a_guest_session(client):
    assert client.get("/api/auth/config").json()["guest"] is True
    r = client.post("/api/auth/guest")
    assert r.status_code == 200
    body = r.json()
    assert body["guest"] is True and body["name"] == "Guest" and body["email"].startswith("guest-")
    assert "httponly" in r.headers["set-cookie"].lower()
    assert "max-age=7200" in r.headers["set-cookie"].lower()  # 2 h, shorter than a student's 12 h
    assert client.get("/api/auth/me").json()["guest"] is True
    assert client.post("/api/descriptive/compute", json={}).status_code != 401  # past the gate


@pytest.mark.parametrize("client", [GUESTS_ON], indirect=True)
def test_each_guest_gets_their_own_identity(client):
    first = client.post("/api/auth/guest").json()["email"]
    second = client.post("/api/auth/guest").json()["email"]
    assert first != second


def test_turning_guest_access_off_ends_every_guest_session():
    token, _ = issue_guest_token(GUESTS_ON)
    assert read_session_token(token, GUESTS_ON).guest is True
    assert read_session_token(token, make_settings()) is None


def test_a_guest_token_never_passes_as_a_cmkl_user():
    token, guest = issue_guest_token(GUESTS_ON)
    assert "@" not in guest.email  # a guest id can never match the allowed domain
    # a forged "guest" claim on a CMKL address is still only a guest, never a signed-in student
    forged = jwt.encode({"iss": "thotsakan-stats", "sub": "a@cmkl.ac.th", "guest": True,
                         "exp": int(time.time()) + 99}, SECRET, algorithm="HS256")
    assert read_session_token(forged, GUESTS_ON) is None


def test_students_are_unaffected_by_guest_access():
    s = make_settings(guest_access=True)
    student = read_session_token(issue_session_token(User(email="ada@cmkl.ac.th"), s), s)
    assert student.email == "ada@cmkl.ac.th" and student.guest is False


@pytest.mark.parametrize("client", [make_settings(demo_mode=True, guest_access=True, google_client_id="",
                                                  secret_key="")], indirect=True)
def test_guest_entry_is_not_offered_where_nobody_signs_in(client):
    assert client.get("/api/auth/config").json()["guest"] is False
    assert client.post("/api/auth/guest").status_code == 404


def test_guests_get_the_demo_upload_cap():
    s = make_settings(guest_access=True, max_upload_mb=100)
    assert settings_for_user(User(email="guest-1", guest=True), s).max_upload_mb == 10
    assert settings_for_user(User(email="ada@cmkl.ac.th"), s).max_upload_mb == 100


@pytest.mark.parametrize("env,memory_mb,hours", [
    ({"GUEST_ACCESS": "true"}, 1024, 2),
    ({"GUEST_ACCESS": "true", "SESSION_MEMORY_MB": "4096", "GUEST_SESSION_HOURS": "3"}, 4096, 3),
    ({}, 0, 2),
])
def test_guest_access_caps_server_memory_by_default(monkeypatch, env, memory_mb, hours):
    for name in ("GUEST_ACCESS", "DEMO_MODE", "SESSION_MEMORY_MB", "GUEST_SESSION_HOURS"):
        monkeypatch.delenv(name, raising=False)
    for name, value in env.items():
        monkeypatch.setenv(name, value)
    get_settings.cache_clear()
    try:
        s = get_settings()
        assert (s.session_memory_mb, s.guest_hours) == (memory_mb, hours)
    finally:
        get_settings.cache_clear()
