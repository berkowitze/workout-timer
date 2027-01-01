import uuid
from concurrent.futures import ThreadPoolExecutor
from types import SimpleNamespace
from typing import Any

import anthropic
import httpx2
import pytest
from sqlalchemy import text

import config
from db import SessionLocal, engine
from errors import ApiError
from parsing import llm, service
from services import ai_budget, exercise_matching
from tests.conftest import WORKOUT

SPEC = "anthropic:claude-sonnet-5-6@low"
BACKUP = "openai:gpt-6.1-terra@none"


@pytest.fixture()
def ai(monkeypatch: Any) -> Any:
    """A model that answers well, costing 1000 tokens in and 500 out. Set ai.error to fail."""
    state = SimpleNamespace(calls=0, error=None)

    def complete(*args: Any, report: Any, **kwargs: Any) -> Any:
        state.calls += 1
        report(1000, 500)
        if state.error:
            raise state.error
        return {"name": "Circuit", "exercises": WORKOUT}

    monkeypatch.setattr(service, "PARSE_MODELS", [SPEC, BACKUP])
    monkeypatch.setattr(service, "complete_json", complete)
    return state


def usage(scope: str) -> tuple[int, int]:
    with engine.connect() as c:
        row = c.execute(
            text("SELECT requests, cost_micros FROM ai_usage WHERE scope = :s"), {"s": scope}
        ).first()
    return (row.requests, row.cost_micros) if row else (0, 0)


def ask(client: Any, guest: str | None = None, **kwargs: Any) -> Any:
    body = {"text": "legs", **({"anonymous_id": guest} if guest else {})}
    return client.post("/api/parse-workout", json=body, **kwargs)


def guest() -> str:
    return str(uuid.uuid4())


def test_only_the_real_cost_is_kept(ai: Any, signed_in: Any) -> None:
    assert ask(signed_in()).status_code == 200
    # 1000 x $2 + 500 x $10 per million. The backup was never called, so it costs nothing.
    assert usage("total") == (1, 7000)
    assert usage(f"model:{SPEC}") == (1, 7000)
    assert usage(f"model:{BACKUP}") == (0, 0)


def test_budget_stops_everyone_before_a_model_is_called(
    ai: Any, signed_in: Any, monkeypatch: Any
) -> None:
    monkeypatch.setattr(config, "AI_DAILY_BUDGET", 0)
    r = ask(signed_in())
    assert (r.status_code, r.json["code"], ai.calls) == (503, "ai_paused", 0)


def test_requests_at_once_cannot_overshoot_the_budget(monkeypatch: Any) -> None:
    each = ai_budget.worst_cost(SPEC, 100)
    monkeypatch.setattr(config, "AI_DAILY_BUDGET", each * 5 + 1)

    def go(_: int) -> bool:
        with SessionLocal() as db:
            try:
                ai_budget.reserve(
                    db, [SPEC], 100, user_id=uuid.uuid4(), guest_id=None, ip="203.0.113.1"
                )
                return True
            except ApiError:
                return False

    with ThreadPoolExecutor(12) as pool:
        assert sum(pool.map(go, range(40))) == 5
    assert usage("total") == (5, each * 5)


def test_a_refused_request_counts_towards_nothing(
    ai: Any, signed_in: Any, monkeypatch: Any
) -> None:
    monkeypatch.setattr(config, "AI_DAILY_BUDGET", 0)
    ask(signed_in())
    with engine.connect() as c:
        assert c.execute(text("SELECT count(*) FROM ai_usage")).scalar() == 0


def test_user_daily_limit(ai: Any, signed_in: Any, monkeypatch: Any) -> None:
    monkeypatch.setattr(config, "AI_USER_DAILY", 2)
    me = signed_in()
    assert [ask(me).status_code for _ in range(3)] == [200, 200, 429]
    assert ask(signed_in()).status_code == 200


def test_guest_gets_three_tries_then_signs_in(ai: Any, client: Any, signed_in: Any) -> None:
    me = guest()
    assert [ask(client, me).json["guest_tries_left"] for _ in range(3)] == [2, 1, 0]
    r = ask(client, me)
    assert (r.status_code, r.json["code"], ai.calls) == (403, "guest_limit", 3)
    account = signed_in()
    r = ask(account, me)
    assert r.status_code == 200 and r.json["guest_tries_left"] is None


def test_new_guest_ids_do_not_get_round_the_address_limit(
    ai: Any, client: Any, monkeypatch: Any
) -> None:
    monkeypatch.setattr(config, "AI_GUEST_IP_DAILY", 2)
    here = {"headers": {"X-Forwarded-For": "2001:db8:1:1::1"}}
    neighbour = {"headers": {"X-Forwarded-For": "2001:db8:1:1:ffff::9"}}  # the same /64
    elsewhere = {"headers": {"X-Forwarded-For": "2001:db8:1:2::1"}}
    assert ask(client, guest(), **here).status_code == 200
    assert ask(client, guest(), **neighbour).status_code == 200
    assert ask(client, guest(), **here).status_code == 403
    assert ask(client, guest(), **elsewhere).status_code == 200


def test_guests_cannot_use_up_the_whole_budget(
    ai: Any, client: Any, signed_in: Any, monkeypatch: Any
) -> None:
    one = sum(ai_budget.worst_cost(s, 200) for s in (SPEC, BACKUP))
    monkeypatch.setattr(config, "AI_DAILY_BUDGET", int(one * 1.5))  # half is under one request
    assert ask(client, guest()).json["code"] == "guest_limit"
    assert ask(signed_in()).status_code == 200


def test_failed_guest_try_is_given_back(ai: Any, client: Any) -> None:
    me = guest()
    ai.error = llm.LLMError("down")
    assert ask(client, me).status_code == 502
    assert usage("total")[1] == 7000 + 3500  # both models were called, and are paid for
    ai.error = None
    assert ask(client, me).json["guest_tries_left"] == 2


def test_no_account_and_no_guest_id_means_signed_out(ai: Any, client: Any) -> None:
    for bad in (None, "not-a-uuid"):
        assert ask(client, bad).json["code"] == "signed_out"


def test_guest_requests_move_into_the_account(ai: Any, app: Any, signed_in: Any) -> None:
    me = guest()
    ask(app.test_client(), me)
    signed_in().post("/api/history/claim", json={"anonymous_id": me})
    with engine.connect() as c:
        row = c.execute(text("SELECT user_id, anonymous_id FROM parse_events")).one()
    assert row.user_id and row.anonymous_id is None


def test_timeout_keeps_its_reservation_but_a_refusal_does_not(monkeypatch: Any) -> None:
    request = httpx2.Request("POST", "https://example.com")
    refused = anthropic.RateLimitError(
        "busy", response=httpx2.Response(429, request=request), body=None
    )
    for error, kept in ((anthropic.APITimeoutError(request), True), (refused, False)):
        with engine.begin() as c:
            c.execute(text("TRUNCATE ai_usage"))

        def fail(*_: Any, error: Exception = error) -> str:
            raise error

        monkeypatch.setattr(llm, "_ask_anthropic", fail)
        monkeypatch.setattr(service, "PARSE_MODELS", [SPEC])
        with SessionLocal() as db:
            meter = ai_budget.reserve(
                db, [SPEC], 100, user_id=uuid.uuid4(), guest_id=None, ip="203.0.113.1"
            )
        with pytest.raises(service.ParseFailed):
            service.parse_with_ai("x", meter=meter)
        assert usage("total")[1] == (ai_budget.worst_cost(SPEC, 100) if kept else 0)


def test_an_unpriced_model_is_assumed_expensive() -> None:
    assert ai_budget.cost("openai:new-thing@low", 1_000_000, 0) >= 10_000_000


def test_default_models_have_prices() -> None:
    for spec in service.DEFAULT_MODELS.split(","):
        assert spec.partition(":")[2].partition("@")[0] in ai_budget.PRICES


def test_old_personal_counts_are_dropped(ai: Any, signed_in: Any) -> None:
    with engine.begin() as c:
        for scope, period in (
            ("ip:x", "2020-01-01"), ("total", "2020-01-01"), ("guest:x", "all")
        ):  # fmt: skip
            c.execute(text("INSERT INTO ai_usage VALUES (:s, :p, 1, 1)"), {"s": scope, "p": period})
    ask(signed_in())
    with engine.connect() as c:
        old = c.execute(text("SELECT scope FROM ai_usage WHERE period IN ('2020-01-01', 'all')"))
        assert set(old.scalars()) == {"total", "guest:x"}


def test_exercise_matching_stops_at_the_budget(monkeypatch: Any) -> None:
    assert exercise_matching.allow_embedding(["push-ups"])
    monkeypatch.setattr(config, "AI_DAILY_BUDGET", 0)
    assert not exercise_matching.allow_embedding(["push-ups"])
