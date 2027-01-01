import uuid
from typing import Any

from tests.conftest import WORKOUT


def _save(c: Any, **extra: Any) -> dict[str, Any]:
    r = c.post("/api/workouts", json={"name": "Legs", "exercises": WORKOUT, **extra})
    assert r.status_code == 201, r.json
    return r.json  # type: ignore[no-any-return]


def _run(c: Any, **extra: Any) -> Any:
    body = {"name": "Legs", "exercises": WORKOUT, "total_exercises": 8, "numeric_exercise_count": 3}
    return c.post("/api/attempts", json=body | extra)


def test_only_the_owner_sees_and_changes_a_private_workout(signed_in: Any, client: Any) -> None:
    owner, other = signed_in(), signed_in()
    w = _save(owner)
    url = f"/api/workouts/{w['id']}"
    assert owner.get(url).json["is_mine"] is True
    for c in (other, client):
        assert c.get(url).status_code == 404
    assert other.patch(url, json={"name": "mine now"}).status_code == 404
    assert other.delete(url).status_code == 404
    assert client.patch(url, json={"name": "x"}).status_code == 401
    assert owner.patch(url, json={"name": "Arms"}).json["name"] == "Arms"


def test_shared_workout_is_readable_but_not_writable(signed_in: Any, client: Any) -> None:
    owner, other = signed_in(), signed_in()
    url = f"/api/workouts/{_save(owner, is_shared=True)['id']}"
    assert client.get(url).json["is_mine"] is False
    assert other.patch(url, json={"exercises": WORKOUT}).status_code == 404
    owner.patch(url, json={"is_shared": False})
    assert client.get(url).status_code == 404


def test_deleted_workout_disappears_but_history_stays(signed_in: Any) -> None:
    c = signed_in()
    w = _save(c, is_shared=True)
    assert _run(c, workout_id=w["id"]).json["workout_id"] == w["id"]
    assert c.delete(f"/api/workouts/{w['id']}").status_code == 204
    assert c.get(f"/api/workouts/{w['id']}").status_code == 404
    assert c.get("/api/workouts?scope=mine").json["workouts"] == []
    assert c.get("/api/workouts?scope=community").json["workouts"] == []
    assert [r["name"] for r in c.get("/api/history").json["runs"]] == ["Legs"]


def test_library_lists_saved_workouts_not_one_off_runs(signed_in: Any) -> None:
    c = signed_in()
    _save(c)
    _run(c, name="one-off")
    assert [w["name"] for w in c.get("/api/workouts?scope=mine").json["workouts"]] == ["Legs"]


def test_community_search_and_popularity(signed_in: Any, client: Any) -> None:
    c = signed_in()
    quiet = _save(c, name="100% legs", is_shared=True)
    busy = _save(c, name="Arms", is_shared=True)
    _save(c, name="Secret")
    _run(c, workout_id=busy["id"])
    _run(c, workout_id=busy["id"])
    _run(c, workout_id=quiet["id"])

    def found(query: str) -> list[str]:
        return [w["name"] for w in client.get(f"/api/workouts?{query}").json["workouts"]]

    assert found("sort=popular") == ["Arms", "100% legs"]
    assert found("q=LEG") == ["100% legs"]
    assert found("q=%25") == ["100% legs"]  # a literal percent sign, not a wildcard
    assert client.get("/api/workouts?scope=mine").status_code == 401


def test_pages(signed_in: Any) -> None:
    from ratelimit import limiter

    c = signed_in()
    limiter.enabled = False
    try:
        for i in range(25):
            _save(c, name=f"w{i}")
    finally:
        limiter.enabled = True
    first = c.get("/api/workouts?scope=mine").json
    second = c.get("/api/workouts?scope=mine&page=2").json
    assert first["has_more"] and not second["has_more"]
    assert len({w["id"] for w in first["workouts"] + second["workouts"]}) == 25


def test_rejects_broken_workouts(signed_in: Any) -> None:
    c = signed_in()
    bad: list[Any] = [
        None, [], [{"type": "timed", "name": "plank"}], [{"type": "rest", "duration": 0}],
        [{"type": "numeric", "name": "run", "count": 5, "unit": "minutes"}],
        [{"type": "loop", "rounds": 3, "exercises": []}],
        [{"type": "loop", "rounds": 500, "exercises": WORKOUT * 5}],
    ]  # fmt: skip
    for exercises in bad:
        r = c.post("/api/workouts", json={"name": "x", "exercises": exercises})
        assert r.status_code == 400, exercises


def test_guest_run_follows_them_into_their_account(client: Any, signed_in: Any) -> None:
    guest = str(uuid.uuid4())
    run = _run(client, anonymous_id=guest)
    assert run.status_code == 201
    done = {"exercises_completed": 99, "duration_seconds": 300, "status": "completed"}
    assert client.patch(f"/api/attempts/{run.json['id']}", json=done).status_code == 200
    c = signed_in()
    assert c.post("/api/history/claim", json={"anonymous_id": guest}).json == {"claimed": 1}
    [mine] = c.get("/api/history").json["runs"]
    assert mine["status"] == "completed" and mine["exercises_completed"] == 8
    assert signed_in().post("/api/history/claim", json={"anonymous_id": guest}).json["claimed"] == 0


def test_guest_run_needs_an_id(client: Any) -> None:
    assert _run(client).status_code == 400


def test_running_someones_private_workout_records_a_copy(signed_in: Any) -> None:
    w = _save(signed_in())
    other = signed_in()
    r = _run(other, workout_id=w["id"])
    assert r.status_code == 201 and r.json["workout_id"] != w["id"]
