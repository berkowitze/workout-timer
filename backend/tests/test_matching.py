from typing import Any

import pytest

from services import exercise_matching as matching


@pytest.fixture()
def db() -> Any:
    from db import SessionLocal

    with SessionLocal() as session:
        yield session


@pytest.fixture(autouse=True)
def calls(monkeypatch: Any) -> list[list[str]]:
    """Embeddings point one way for "abs" words and another for everything else."""
    made: list[list[str]] = []

    def fake(texts: list[str]) -> list[list[float]]:
        made.append(texts)
        return [[1.0, 0.0] if "crunch" in t.lower() else [0.0, 1.0] for t in texts]

    monkeypatch.setattr(matching, "embed_texts", fake)
    matching.invalidate_cache()
    return made


def add(db: Any, name: str, aliases: list[str], embedding: Any = None) -> None:
    from models import Exercise

    db.add(Exercise(name=name, aliases=aliases, embedding=embedding))
    db.commit()


def terms(db: Any) -> dict[str, int]:
    from models import UnmatchedExerciseTerm as Term

    db.expire_all()
    return {t.raw_name: t.seen_count for t in db.query(Term)}


def test_exact_alias_and_fuzzy(db: Any, calls: list[list[str]]) -> None:
    add(db, "Sit-ups", ["situps"])
    add(db, "Mountain Climbers", [])
    result = matching.match_many(db, ["sit ups!!", "SitUps", "mountain climbrs", "!!!"])
    assert result["sit ups!!"]["name"] == "Sit-ups"
    assert result["SitUps"]["confidence"] == 1.0
    assert result["mountain climbrs"]["name"] == "Mountain Climbers"
    assert result["!!!"] is None
    assert calls == []


def test_one_embedding_request_for_all_unmatched(db: Any, calls: list[list[str]]) -> None:
    add(db, "Sit-ups", [], [1.0, 0.0])
    result = matching.match_many(db, ["crunches", "zzz", "Crunches", "sit ups"])
    assert calls == [["crunches", "zzz"]]
    assert result["crunches"]["name"] == result["Crunches"]["name"] == "Sit-ups"
    assert result["zzz"] is None
    assert terms(db) == {"zzz": 1}
    matching.match_many(db, ["crunches", "zzz"])
    assert len(calls) == 1
    assert terms(db) == {"zzz": 1}


def test_embedding_failure_is_not_cached_or_counted(db: Any, monkeypatch: Any) -> None:
    add(db, "Sit-ups", [], [1.0, 0.0])
    working = matching.embed_texts

    def broken(texts: list[str]) -> list[list[float]]:
        raise RuntimeError("no credits")

    monkeypatch.setattr(matching, "embed_texts", broken)
    assert matching.match_many(db, ["crunches"]) == {"crunches": None}
    assert terms(db) == {}
    monkeypatch.setattr(matching, "embed_texts", working)
    assert matching.match_many(db, ["crunches"])["crunches"]["name"] == "Sit-ups"


def test_repeat_unmatched_term_upserts(db: Any) -> None:
    matching.match_many(db, ["zzz"])
    matching.invalidate_cache()
    matching.match_many(db, ["zzz", "q" * 300])
    assert terms(db) == {"zzz": 2, "q" * 255: 1}


def test_cache_expires_and_is_bounded(db: Any, monkeypatch: Any) -> None:
    monkeypatch.setattr(matching, "CACHE_MAX_ENTRIES", 2)
    matching.match_many(db, ["aaa", "bbb", "ccc"])
    assert list(matching._match_cache) == ["bbb", "ccc"]
    monkeypatch.setattr(matching, "CACHE_TTL_SECONDS", -1)
    matching.invalidate_cache()
    matching.match_many(db, ["aaa"])
    add(db, "Aaa", [])
    assert matching.match_many(db, ["aaa"])["aaa"]["name"] == "Aaa"


def test_invalidation_during_lookup_is_not_cached(db: Any, monkeypatch: Any) -> None:
    add(db, "Sit-ups", [], [1.0, 0.0])

    def edit_meanwhile(texts: list[str]) -> list[list[float]]:
        matching.invalidate_cache()
        return [[1.0, 0.0] for _ in texts]

    monkeypatch.setattr(matching, "embed_texts", edit_meanwhile)
    matching.match_many(db, ["crunches"])
    assert not matching._match_cache


def test_route_limits(client: Any) -> None:
    url = "/api/exercises/match"
    assert client.post(url, json={"names": ["plank"]}).json == {"plank": None}
    for bad in (["a"] * 61, ["a" * 201], "plank", [1]):
        r = client.post(url, json={"names": bad})
        assert r.status_code == 400 and r.json["error"]
    codes = [client.post(url, json={"names": []}).status_code for _ in range(30)]
    assert codes[-1] == 429
