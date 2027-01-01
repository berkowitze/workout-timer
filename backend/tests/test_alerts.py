import logging
from types import SimpleNamespace
from typing import Any

import pytest
import requests

import config
from services import alerts, mail

log = logging.getLogger("test")


@pytest.fixture()
def inbox(monkeypatch: Any) -> list[tuple[str, str]]:
    sent: list[tuple[str, str]] = []
    monkeypatch.setattr(config, "RESEND_API_KEY", "test")
    monkeypatch.setattr(config, "ALERT_EMAIL", "owner@example.com")
    monkeypatch.setattr(mail, "in_background", lambda work: work())
    monkeypatch.setattr(mail, "send", lambda to, *rest: sent.append(rest) or True)
    return sent


def crash(c: Any, message: str = "x is undefined", **extra: Any) -> Any:
    return c.post("/api/client-errors", json={"message": message, **extra})


def test_unhandled_error_is_emailed_without_what_people_typed(
    inbox: Any, signed_in: Any, monkeypatch: Any
) -> None:
    import routes.workouts

    c = signed_in()
    monkeypatch.setattr(routes.workouts, "clean_name", lambda _: 1 / 0)
    r = c.post("/api/workouts?q=hush-hush", json={"name": "my secret"})
    assert r.status_code == 500
    [(subject, body)] = inbox
    assert subject == "Countdown: ZeroDivisionError"
    assert "POST /api/workouts\n" in body and "routes/workouts.py" in body
    assert "secret" not in body and "hush-hush" not in body


def test_database_errors_hide_their_values(inbox: Any, app: Any) -> None:
    from sqlalchemy import text

    from db import engine

    typed = {"v": "my secret"}  # on its own line, as tracebacks quote the line that failed
    try:
        with engine.connect() as c:
            c.execute(text("SELECT CAST(:v AS text) FROM missing"), typed)
    except Exception:
        log.exception("failed")
    assert "UndefinedTable" in inbox[0][1] and "my secret" not in inbox[0][1]


def test_the_same_problem_is_sent_once_an_hour(inbox: Any, app: Any, monkeypatch: Any) -> None:
    def fail() -> None:
        log.error("budget reached for %s", "someone")

    for _ in range(5):
        fail()
    log.error("something else")
    assert len(inbox) == 2
    monkeypatch.setattr(alerts, "QUIET_SECONDS", 0)
    fail()
    assert "Happened 4 more times" in inbox[2][1]


def test_daily_limit_and_browser_reports_cannot_crowd_out_the_server(
    inbox: Any, client: Any
) -> None:
    for i in range(12):
        where = {"X-Forwarded-For": f"203.0.113.{i}"}
        client.post("/api/client-errors", json={"message": f"crash {i}"}, headers=where)
    assert len(inbox) == 5
    log.error("real trouble")
    assert len(inbox) == 6


def test_browser_report(inbox: Any, client: Any) -> None:
    assert crash(client, "bad\nSubject: x", stack="at run", page="/run").status_code == 204
    [(subject, body)] = inbox
    assert "\n" not in subject and "Page: /run" in body and "at run" in body
    for junk in ({}, {"message": 5}, {"message": " "}):
        assert client.post("/api/client-errors", json=junk).status_code == 204
    assert len(inbox) == 1


def test_warnings_and_expected_errors_are_not_emailed(inbox: Any, client: Any) -> None:
    log.warning("meh")
    client.get("/api/history")
    client.get("/api/nope")
    assert inbox == []


def test_a_failing_mail_service_is_quiet(client: Any, monkeypatch: Any) -> None:
    calls = []

    def post(*args: Any, **kwargs: Any) -> Any:
        calls.append(kwargs)
        if len(calls) == 1:
            raise requests.ConnectionError("down")
        return SimpleNamespace(ok=False, status_code=403)

    monkeypatch.setattr(config, "RESEND_API_KEY", "test")
    monkeypatch.setattr(config, "ALERT_EMAIL", "owner@example.com")
    monkeypatch.setattr(mail, "in_background", lambda work: work())
    monkeypatch.setattr(mail.requests, "post", post)
    log.error("one")
    log.error("two")
    assert len(calls) == 2  # each tried once, with no alert about the alert
