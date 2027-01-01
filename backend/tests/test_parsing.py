import time
from typing import Any

import pytest

from parsing import service
from parsing.llm import LLMError
from parsing.schema import LLM_SCHEMA
from services import ai_budget
from tests.conftest import WORKOUT

GOOD = {"name": "Circuit", "exercises": WORKOUT}


@pytest.fixture()
def models(monkeypatch: Any) -> Any:
    """models(a=..., b=...) sets the chain. Values: a reply, an exception, or (delay, reply)."""
    calls: list[tuple[str, str]] = []

    def setup(**replies: Any) -> list[tuple[str, str]]:
        def complete(
            spec: str, system: str, content: str, schema: Any, timeout: float, report: Any
        ) -> Any:
            calls.append((spec, content))
            reply = replies[spec]
            if isinstance(reply, tuple):
                time.sleep(reply[0])
                reply = reply[1]
            if isinstance(reply, Exception):
                raise reply
            return reply

        monkeypatch.setattr(service, "PARSE_MODELS", list(replies))
        monkeypatch.setattr(service, "is_configured", lambda spec: True)
        monkeypatch.setattr(service, "complete_json", complete)
        monkeypatch.setattr(ai_budget, "PRICES", dict.fromkeys(["", *replies], (1.0, 5.0)))
        monkeypatch.setattr(service, "HEDGE_SECONDS", 0.1)
        return calls

    return setup


def test_first_good_answer_is_used_alone(models: Any) -> None:
    calls = models(a=GOOD, b=GOOD)
    workout, model, extra = service.parse_with_ai("x")
    assert (workout["name"], model, extra, len(calls)) == ("Circuit", "a", 0, 1)


def test_provider_down_moves_on_at_once(models: Any) -> None:
    models(a=LLMError("503"), b=GOOD)
    assert service.parse_with_ai("x")[1:] == ("b", 1)


def test_next_model_hears_why_the_last_was_rejected(models: Any) -> None:
    calls = models(a={"name": "", "exercises": [{"type": "rest", "duration": 0}]}, b=GOOD)
    service.parse_with_ai("x")
    assert "rejected" in calls[1][1] and "duration" in calls[1][1]


def test_slow_model_is_raced(models: Any) -> None:
    models(a=(1.0, GOOD), b=GOOD)
    start = time.monotonic()
    assert service.parse_with_ai("x")[1] == "b"
    assert time.monotonic() - start < 0.6


def test_slow_first_model_can_still_win(models: Any) -> None:
    models(a=(0.2, GOOD), b=(0.8, GOOD))
    assert service.parse_with_ai("x")[1] == "a"


def test_gives_up(models: Any) -> None:
    models(a=LLMError("down"), b={"nonsense": 1})
    with pytest.raises(service.ParseFailed):
        service.parse_with_ai("x")


def test_whole_request_has_a_deadline(models: Any, monkeypatch: Any) -> None:
    models(a=(1.5, GOOD), b=(1.5, GOOD))
    monkeypatch.setattr(service, "TIMEOUT_SECONDS", 0.3)
    start = time.monotonic()
    with pytest.raises(service.ParseFailed):
        service.parse_with_ai("x")
    assert time.monotonic() - start < 0.6


def test_request_copied_into_one_step_is_rejected() -> None:
    lazy = [{"type": "timed", "name": "10 minute ab workout", "duration": 600}]
    with pytest.raises(ValueError):
        service._check_effort(lazy)
    service._check_effort([{"type": "timed", "name": "AMRAP", "duration": 600}])


def test_route(models: Any, client: Any, signed_in: Any) -> None:
    calls = models(a=GOOD)
    assert client.post("/api/parse-workout", json={"text": "x"}).json["code"] == "signed_out"
    c = signed_in()
    assert c.post("/api/parse-workout", json={"text": "  "}).status_code == 400
    first = c.post("/api/parse-workout", json={"text": "legs"})
    assert first.status_code == 200 and first.json["exercises"] == WORKOUT
    edit = {
        "text": "add a round",
        "current_exercises": WORKOUT,
        "current_name": "Legs",
        "session_id": first.json["session_id"],
    }
    assert c.post("/api/parse-workout", json=edit).json["session_id"] == first.json["session_id"]
    assert "Earlier requests" in calls[-1][1] and "- legs" in calls[-1][1]


def test_route_failure_is_readable(models: Any, signed_in: Any) -> None:
    models(a=LLMError("secret provider detail"))
    r = signed_in().post("/api/parse-workout", json={"text": "x"})
    assert r.status_code == 502 and r.json["code"] == "parse_failed"
    assert "secret" not in r.json["error"]


def test_schema_is_strict_everywhere() -> None:
    def walk(node: Any) -> None:
        if isinstance(node, dict):
            if node.get("type") == "object":
                assert node["additionalProperties"] is False
                assert set(node["required"]) == set(node["properties"])
            for v in node.values():
                walk(v)
        elif isinstance(node, list):
            for v in node:
                walk(v)

    walk(LLM_SCHEMA)
