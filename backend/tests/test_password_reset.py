import re
from datetime import datetime, timedelta
from typing import Any

import pytest
from sqlalchemy import text

import config
from db import engine
from services import mail

EMAIL = "me@example.com"
NEW = "a brand new one"


@pytest.fixture()
def inbox(monkeypatch: Any) -> list[tuple[str, str, str]]:
    sent: list[tuple[str, str, str]] = []
    monkeypatch.setattr(config, "RESEND_API_KEY", "test")
    monkeypatch.setattr(config, "MAIL_FROM", "hello@timer.example")
    monkeypatch.setattr(config, "SITE_URL", "https://timer.example")
    monkeypatch.setattr(mail, "in_background", lambda work: work())
    monkeypatch.setattr(mail, "send", lambda *a: sent.append(a) or True)
    return sent


def forgot(c: Any, email: str = EMAIL, **kwargs: Any) -> Any:
    return c.post("/api/auth/password/forgot", json={"email": email}, **kwargs)


def reset(c: Any, token: str, password: str = NEW) -> Any:
    return c.post("/api/auth/password/reset", json={"token": token, "password": password})


def login(c: Any, password: str) -> int:
    r = c.post("/api/auth/login", json={"email": EMAIL, "password": password})
    return int(r.status_code)


def token_in(body: str) -> str:
    found = re.search(r"https://timer\.example/reset-password#(\S+)", body)
    assert found, body
    return found[1]


def test_reset_signs_you_in_and_everyone_else_out(inbox: Any, signed_in: Any, app: Any) -> None:
    other = signed_in(EMAIL)
    c = app.test_client()
    assert forgot(c, " Me@Example.com ").status_code == 204
    [(to, _, body)] = inbox
    assert to == EMAIL
    assert reset(c, token_in(body)).json["user"]["email"] == EMAIL
    assert c.get("/api/auth/me").json["user"]["email"] == EMAIL
    assert other.get("/api/auth/me").json["user"] is None
    assert login(app.test_client(), "correct horse") == 401
    assert login(app.test_client(), NEW) == 200


def test_a_link_works_once_and_using_one_cancels_the_rest(
    inbox: Any, signed_in: Any, client: Any
) -> None:
    signed_in(EMAIL)
    forgot(client)
    forgot(client)
    first, second = (token_in(body) for _, _, body in inbox)
    assert reset(client, first).status_code == 200
    for used in (first, second, "made-up"):
        assert reset(client, used).json["code"] == "bad_link"


def test_a_weak_password_does_not_use_up_the_link(inbox: Any, signed_in: Any, client: Any) -> None:
    signed_in(EMAIL)
    forgot(client)
    token = token_in(inbox[0][2])
    assert reset(client, token, "short").json["code"] == "weak_password"
    assert reset(client, token).status_code == 200


def test_links_expire(inbox: Any, signed_in: Any, client: Any) -> None:
    signed_in(EMAIL)
    forgot(client)
    with engine.begin() as c:
        past = datetime.utcnow() - timedelta(seconds=1)
        c.execute(text("UPDATE password_resets SET expires_at = :t"), {"t": past})
    assert reset(client, token_in(inbox[0][2])).json["code"] == "bad_link"


def test_does_not_reveal_who_has_an_account(inbox: Any, signed_in: Any, client: Any) -> None:
    signed_in(EMAIL)
    known, unknown = forgot(client), forgot(client, "nobody@example.com")
    assert (known.status_code, known.data) == (unknown.status_code, unknown.data)
    assert len(inbox) == 1


def test_cannot_flood_an_inbox(inbox: Any, signed_in: Any, client: Any) -> None:
    signed_in(EMAIL)
    for i in range(6):
        forgot(client, headers={"X-Forwarded-For": f"203.0.113.{i}"})
    assert len(inbox) == 3


def test_a_forged_host_does_not_change_the_link(inbox: Any, signed_in: Any, client: Any) -> None:
    signed_in(EMAIL)
    forgot(client, headers={"Host": "evil.example", "X-Forwarded-Host": "evil.example"})
    assert "evil" not in inbox[0][2]


def test_only_a_hash_of_the_token_is_stored(inbox: Any, signed_in: Any, client: Any) -> None:
    signed_in(EMAIL)
    forgot(client)
    with engine.connect() as c:
        stored = c.execute(text("SELECT token_hash FROM password_resets")).scalar()
    assert stored and stored != token_in(inbox[0][2])


def test_google_only_account_can_add_a_password(inbox: Any, client: Any) -> None:
    with engine.begin() as c:
        c.execute(
            text("INSERT INTO users (id, email, google_id, is_admin) "
                 "VALUES (gen_random_uuid(), :e, 'g1', false)"), {"e": EMAIL}
        )  # fmt: skip
    forgot(client)
    assert reset(client, token_in(inbox[0][2])).status_code == 200
    assert login(client, NEW) == 200


def test_says_so_when_email_can_only_reach_the_owner(client: Any, monkeypatch: Any) -> None:
    monkeypatch.setattr(config, "RESEND_API_KEY", "test")  # enough for alerts, but not this
    monkeypatch.setattr(config, "SITE_URL", "https://timer.example")
    r = forgot(client)
    assert r.status_code == 503 and r.json["code"] == "reset_unavailable"
