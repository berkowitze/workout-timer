import uuid
from collections.abc import Callable
from datetime import datetime, timedelta
from typing import Any

import pytest

from services import exercise_matching as matching

ID = str(uuid.uuid4())
ROUTES = [
    ("get", "/api/admin/summary"),
    ("get", "/api/admin/timeseries?metric=signups"),
    ("get", "/api/admin/visits"),
    ("get", "/api/admin/workouts"),
    ("get", f"/api/admin/workouts/{ID}/attempts"),
    ("get", "/api/admin/exercises"),
    ("post", "/api/admin/exercises"),
    ("put", f"/api/admin/exercises/{ID}"),
    ("delete", f"/api/admin/exercises/{ID}"),
    ("get", "/api/admin/exercises/unmatched"),
    ("post", f"/api/admin/exercises/unmatched/{ID}/resolve"),
]


@pytest.fixture(autouse=True)
def _embed(monkeypatch: Any) -> None:
    monkeypatch.setattr(matching, "embed_texts", lambda texts: [[1.0, 0.0] for _ in texts])
    matching.invalidate_cache()


@pytest.fixture()
def admin(signed_in: Callable[..., Any]) -> Any:
    return signed_in(admin=True)


def save(*rows: Any) -> None:
    from db import SessionLocal

    with SessionLocal(expire_on_commit=False) as db:
        db.add_all(rows)
        db.commit()


def fail(texts: list[str]) -> list[list[float]]:
    raise RuntimeError("offline")


def embedding_of(exercise_id: str) -> Any:
    from db import SessionLocal
    from models import Exercise

    with SessionLocal() as db:
        return db.get(Exercise, uuid.UUID(exercise_id)).embedding


def test_every_route_is_guarded(client: Any, signed_in: Callable[..., Any]) -> None:
    served = {
        (method.lower(), rule.rule)
        for rule in client.application.url_map.iter_rules()
        if rule.rule.startswith("/api/admin")
        for method in rule.methods - {"HEAD", "OPTIONS"}
    }
    assert len(served) == len(ROUTES)
    user = signed_in()
    for method, url in ROUTES:
        assert getattr(client, method)(url, json={}).status_code == 401, url
        assert getattr(user, method)(url, json={}).status_code == 403, url


def seed() -> tuple[str, str]:
    from models import Workout, WorkoutAttempt

    old = datetime.utcnow() - timedelta(days=10)
    shared = Workout(name="Shared", exercises=[], is_shared=True)
    older = Workout(name="Older", exercises=[], is_shared=True, created_at=old)
    gone = Workout(name="Gone", exercises=[], is_shared=True, deleted_at=datetime.utcnow())
    private = Workout(name="Private", exercises=[])
    save(shared, older, gone, private)

    def attempt(workout: Any, done: int, total: int, **kwargs: Any) -> Any:
        return WorkoutAttempt(
            workout_id=workout.id,
            exercises_completed=done,
            total_exercises=total,
            numeric_exercise_count=0,
            **kwargs,
        )

    save(
        attempt(
            shared,
            10,
            10,
            status="completed",
            anonymous_id="g",
            duration_seconds=110,
            expected_duration_seconds=100,
        ),
        attempt(
            shared, 7, 10, anonymous_id="g", duration_seconds=50, expected_duration_seconds=200
        ),
        attempt(private, 0, 10),
        attempt(private, 1, 3, started_at=old),
    )
    return str(shared.id), str(older.id)


def test_summary(admin: Any) -> None:
    seed()
    data = admin.get("/api/admin/summary").json
    assert data["volume"]["workouts"] == {"total": 2, "last_7d": 1, "last_30d": 2}
    assert data["volume"]["attempts"] == {"total": 4, "last_7d": 3, "last_30d": 4}
    assert data["completion_rate"] == 0.25
    counts = [b["count"] for b in data["progress_distribution"]]
    assert counts == [1, 0, 0, 1, 0, 0, 0, 1, 0, 1]
    assert data["duration_comparison"] == {
        "sample_count": 2,
        "avg_actual_seconds": 80.0,
        "avg_expected_seconds": 150.0,
        "avg_ratio": 0.675,
    }
    assert data["audience"] == {
        "authenticated_attempts": 0,
        "guest_attempts": 4,
        "returning_guests": 1,
        "saved_attempts": 2,
        "ad_hoc_attempts": 2,
    }


def test_empty_summary(admin: Any) -> None:
    data = admin.get("/api/admin/summary").json
    assert data["completion_rate"] is None
    assert data["duration_comparison"]["sample_count"] == 0


def test_timeseries_and_workouts(admin: Any) -> None:
    shared, older = seed()
    series = admin.get("/api/admin/timeseries?metric=workouts&days=30").json
    assert len(series) == 30 and series[-1]["count"] == 1
    assert sum(d["count"] for d in series) == 2
    assert admin.get("/api/admin/timeseries?metric=nope").status_code == 400
    assert admin.get("/api/admin/timeseries?metric=signups&days=x").status_code == 400

    rows = admin.get("/api/admin/workouts?sort=popularity").json
    assert [(r["id"], r["attempt_count"]) for r in rows] == [(shared, 2), (older, 0)]
    assert admin.get("/api/admin/workouts?sort=x").status_code == 400

    attempts = admin.get(f"/api/admin/workouts/{shared}/attempts").json
    assert len(attempts) == 2 and attempts[0]["user_email"] is None
    assert admin.get(f"/api/admin/workouts/{ID}/attempts").status_code == 404


def test_exercise_crud(admin: Any) -> None:
    r = admin.post("/api/admin/exercises", json={"name": "Dips", "aliases": ["dip", "Dip"]})
    assert r.status_code == 201 and r.json["aliases"] == ["dip"]
    assert "embedding" not in r.json
    url = f"/api/admin/exercises/{r.json['id']}"
    assert embedding_of(r.json["id"]) == [1.0, 0.0]
    assert admin.put(url, json={"name": "Bench Dips"}).json["name"] == "Bench Dips"
    assert [e["name"] for e in admin.get("/api/admin/exercises?search=bench").json] == [
        "Bench Dips"
    ]
    assert admin.put(url, json={"aliases": "x"}).status_code == 400
    assert admin.post("/api/admin/exercises", json={"name": " "}).status_code == 400
    assert admin.delete(url).status_code == 204
    assert admin.delete(url).status_code == 404


def test_saving_survives_embedding_failure(admin: Any, monkeypatch: Any) -> None:
    created = admin.post("/api/admin/exercises", json={"name": "Dips"}).json
    monkeypatch.setattr(matching, "embed_texts", fail)
    url = f"/api/admin/exercises/{created['id']}"
    assert admin.put(url, json={"name": "Ring Dips"}).status_code == 200
    assert embedding_of(created["id"]) is None
    r = admin.post("/api/admin/exercises", json={"name": "Row"})
    assert r.status_code == 201 and embedding_of(r.json["id"]) is None


@pytest.mark.parametrize("broken", [False, True])
def test_resolve_unmatched(admin: Any, client: Any, monkeypatch: Any, broken: bool) -> None:
    client.post("/api/exercises/match", json={"names": ["skullcrushers", "wall angels"]})
    terms = {t["raw_name"]: t["id"] for t in admin.get("/api/admin/exercises/unmatched").json}
    exercise = admin.post("/api/admin/exercises", json={"name": "Tricep Extension"}).json
    if broken:
        monkeypatch.setattr(matching, "embed_texts", fail)

    def resolve(name: str, body: dict[str, Any]) -> Any:
        return admin.post(f"/api/admin/exercises/unmatched/{terms[name]}/resolve", json=body)

    assert resolve("skullcrushers", {"action": "alias"}).status_code == 400
    r = resolve("skullcrushers", {"action": "alias", "exercise_id": exercise["id"]})
    assert r.status_code == 200 and r.json["aliases"] == ["skullcrushers"]
    r = resolve("wall angels", {"action": "create", "name": "Wall Angels"})
    assert r.status_code == 201 and r.json["aliases"] == ["wall angels"]
    assert (embedding_of(r.json["id"]) is None) == broken

    assert admin.get("/api/admin/exercises/unmatched").json == []
    assert len(admin.get("/api/admin/exercises/unmatched?resolved=true").json) == 2
    found = client.post("/api/exercises/match", json={"names": ["skullcrushers"]}).json
    assert found["skullcrushers"]["exercise_id"] == exercise["id"]
