from datetime import datetime, timedelta
from typing import Any

from sqlalchemy import text

from tests.conftest import WORKOUT


def _sql(query: str, **params: Any) -> Any:
    from db import engine

    with engine.begin() as c:
        return c.execute(text(query), params)


def test_nobody_signed_in_is_an_answer_not_an_error(client: Any) -> None:
    r = client.get("/api/auth/me")
    assert r.status_code == 200 and r.json == {"user": None}


def test_register_then_still_signed_in(signed_in: Any) -> None:
    c = signed_in("Me@Example.com")
    assert c.get("/api/auth/me").json["user"]["email"] == "me@example.com"


def test_cookie_is_long_lived_and_hidden_from_scripts(client: Any) -> None:
    r = client.post(
        "/api/auth/register",
        json={"email": "a@example.com", "password": "correct horse"},
        headers={"X-Forwarded-Proto": "https"},
    )
    cookie = r.headers["Set-Cookie"]
    for part in ("HttpOnly", "Secure", "SameSite=Lax", f"Max-Age={180 * 86400}"):
        assert part in cookie


def test_wrong_password_keeps_the_existing_session(signed_in: Any) -> None:
    c = signed_in("a@example.com")
    r = c.post("/api/auth/login", json={"email": "a@example.com", "password": "nope nope"})
    assert r.status_code == 401 and r.json["code"] == "bad_credentials"
    assert c.get("/api/auth/me").json["user"] is not None


def test_session_slides_forward_with_use(signed_in: Any) -> None:
    c = signed_in()
    soon = datetime.utcnow() + timedelta(days=2)
    _sql("UPDATE auth_sessions SET last_seen_at = :t, expires_at = :e",
         t=datetime.utcnow() - timedelta(days=170), e=soon)  # fmt: skip
    r = c.get("/api/auth/me")
    assert r.json["user"] and "Max-Age" in r.headers["Set-Cookie"]
    expires = _sql("SELECT expires_at FROM auth_sessions").scalar()
    assert expires > datetime.utcnow() + timedelta(days=179)
    assert "Set-Cookie" not in c.get("/api/auth/me").headers  # once a day is enough


def test_expired_session_is_signed_out(signed_in: Any) -> None:
    c = signed_in()
    _sql("UPDATE auth_sessions SET expires_at = :t", t=datetime.utcnow() - timedelta(seconds=1))
    assert c.get("/api/auth/me").json == {"user": None}
    assert c.get("/api/history").json["code"] == "signed_out"


def test_signing_out_ends_the_session_on_the_server(app: Any, signed_in: Any) -> None:
    c = signed_in()
    token = c.get_cookie("countdown_session").value
    assert c.post("/api/auth/logout").status_code == 204
    stolen = app.test_client()
    stolen.set_cookie("countdown_session", token)
    assert stolen.get("/api/auth/me").json == {"user": None}


def test_register_rejects_bad_input(client: Any, signed_in: Any) -> None:
    signed_in("taken@example.com")
    for email, password, code in [
        ("nope", "correct horse", "bad_email"),
        ("b@example.com", "short", "weak_password"),
        ("TAKEN@example.com", "correct horse", "email_taken"),
    ]:
        r = client.post("/api/auth/register", json={"email": email, "password": password})
        assert r.json["code"] == code


def _google(client: Any, monkeypatch: Any, info: dict[str, Any], next: str = "/") -> Any:
    from routes.auth import oauth

    monkeypatch.setattr(oauth.google, "authorize_access_token", lambda: {"userinfo": info})
    with client.session_transaction() as s:
        s["next"] = next
    return client.get("/api/auth/google/callback")


def test_google_sign_in_returns_to_the_page(client: Any, monkeypatch: Any) -> None:
    info = {"sub": "1", "email": "g@example.com", "email_verified": True}
    r = _google(client, monkeypatch, info, "/w/abc")
    assert r.headers["Location"].endswith("/w/abc") and "token" not in r.headers["Location"]
    assert client.get("/api/auth/me").json["user"]["email"] == "g@example.com"


def test_google_linking_evicts_whoever_set_a_password(
    app: Any, signed_in: Any, monkeypatch: Any
) -> None:
    squatter = signed_in("victim@example.com")
    owner = app.test_client()
    _google(owner, monkeypatch, {"sub": "1", "email": "victim@example.com", "email_verified": True})
    assert owner.get("/api/auth/me").json["user"]["email"] == "victim@example.com"
    assert squatter.get("/api/auth/me").json == {"user": None}
    r = squatter.post(
        "/api/auth/login", json={"email": "victim@example.com", "password": "correct horse"}
    )
    assert r.status_code == 401


def test_google_rejects_unverified_email(client: Any, monkeypatch: Any) -> None:
    r = _google(
        client, monkeypatch, {"sub": "1", "email": "x@example.com", "email_verified": False}
    )
    assert "error=google" in r.headers["Location"]
    assert client.get("/api/auth/me").json == {"user": None}


def test_only_returns_to_this_site() -> None:
    from routes.auth import _safe_path

    for bad in ("https://evil.com", "//evil.com", "/\\evil.com", "javascript:x", None, "/a b"):
        assert _safe_path(bad) == "/"
    assert _safe_path("/w/1?x=2") == "/w/1?x=2"


def test_visitors_behind_the_proxy_have_separate_limits(client: Any) -> None:
    body = {"email": "a@example.com", "password": "wrong password"}
    for _ in range(11):
        last = client.post("/api/auth/login", json=body, headers={"X-Forwarded-For": "1.1.1.1"})
    assert last.status_code == 429 and "error" in last.json
    other = client.post("/api/auth/login", json=body, headers={"X-Forwarded-For": "2.2.2.2"})
    assert other.status_code == 401


def test_unknown_api_path_is_json_404(client: Any) -> None:
    r = client.get("/api/nope")
    assert r.status_code == 404 and r.json["code"] == "not_found"


def test_database_outage_is_not_a_sign_out(signed_in: Any, monkeypatch: Any) -> None:
    from sqlalchemy.exc import OperationalError

    import services.sessions

    c = signed_in()

    def down() -> Any:
        raise OperationalError("select 1", {}, Exception("gone"))

    monkeypatch.setattr(services.sessions, "get_db", down)
    r = c.get("/api/auth/me")
    assert r.status_code == 503 and "Set-Cookie" not in r.headers
    monkeypatch.undo()
    assert c.get("/api/auth/me").json["user"]


def test_saving_requires_an_account(client: Any) -> None:
    r = client.post("/api/workouts", json={"name": "x", "exercises": WORKOUT})
    assert r.status_code == 401 and r.json["code"] == "signed_out"


def test_hash_stored_by_bcrypt_4_still_signs_in(client: Any) -> None:
    stored = "$2b$12$ColwQPTpAh/wXbkYkC7nTe1U1RV7VlOlGCqicNOaUEoTSXt7Rnf4G"  # "correct horse", hashed by bcrypt 4.2.1
    _sql(
        "INSERT INTO users (id, email, password_hash) VALUES (gen_random_uuid(), :e, :h)",
        e="old@example.com",
        h=stored,
    )
    r = client.post(
        "/api/auth/login", json={"email": "old@example.com", "password": "correct horse"}
    )
    assert r.status_code == 200, r.json


def test_overlong_password_is_refused_not_a_crash(client: Any, signed_in: Any) -> None:
    signed_in("a@example.com")
    for email in ("a@example.com", "nobody@example.com"):
        r = client.post("/api/auth/login", json={"email": email, "password": "é" * 100})
        assert r.status_code == 401 and r.json["code"] == "bad_credentials"


def test_database_urls_name_the_installed_driver(monkeypatch: Any) -> None:
    from config import database_url

    for given in ("postgres://u:p@host/db", "postgresql://u:p@host/db"):
        monkeypatch.setenv("DATABASE_URL", given)
        assert database_url() == "postgresql+psycopg2://u:p@host/db"
