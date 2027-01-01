import uuid
from typing import Any

from sqlalchemy import text

from db import engine
from models import Base
from tests.conftest import WORKOUT

ME = "me@example.com"


def rows(table: str, where: str = "true") -> int:
    with engine.connect() as c:
        return int(c.execute(text(f"SELECT count(*) FROM {table} WHERE {where}")).scalar() or 0)


def save(c: Any, **extra: Any) -> str:
    r = c.post("/api/workouts", json={"name": "Legs", "exercises": WORKOUT, **extra})
    return str(r.json["id"])


def run(c: Any, **extra: Any) -> None:
    body = {"name": "Legs", "exercises": WORKOUT, "total_exercises": 8, "numeric_exercise_count": 3}
    assert c.post("/api/attempts", json=body | extra).status_code == 201


def typed(where: str) -> None:
    """Something they asked the AI for."""
    with engine.begin() as c:
        user = c.execute(text("SELECT id FROM users WHERE email = :e"), {"e": where}).scalar()
        c.execute(
            text(
                "INSERT INTO parse_events (id, session_id, turn_index, is_modification, user_id, "
                "prompt_text, success, model, retry_count) VALUES (gen_random_uuid(), "
                "gen_random_uuid(), 0, false, :u, 'my bad knee', true, 'm', 0)"
            ),
            {"u": user},
        )
        c.execute(
            text("INSERT INTO ai_usage VALUES (:s, '2027-01-01', 1, 0)"), {"s": f"user:{user}"}
        )


def delete(c: Any, email: Any = ME) -> Any:
    return c.post("/api/auth/delete-account", json={"email": email})


def test_nothing_is_left(signed_in: Any, client: Any) -> None:
    guest = str(uuid.uuid4())
    run(client, anonymous_id=guest)  # before signing in
    me, phone = signed_in(ME), client
    me.post("/api/history/claim", json={"anonymous_id": guest})
    phone.post("/api/auth/login", json={"email": ME, "password": "correct horse"})
    run(me, workout_id=save(me))
    save(me, visibility="public")
    run(me)
    typed(ME)
    me.post("/api/visits", json={"anonymous_id": guest}, headers={"User-Agent": "Firefox"})
    assert rows("visits") == 1
    with engine.begin() as c:
        c.execute(
            text("INSERT INTO password_resets SELECT 'x', id, now() + interval '1 hour' FROM users")
        )
    assert delete(me, f" {ME.upper()} ").status_code == 204
    for table in Base.metadata.tables:
        assert rows(table) == 0, table
    for c in (me, phone):
        assert c.get("/api/auth/me").json["user"] is None
    assert phone.post(
        "/api/auth/login", json={"email": ME, "password": "correct horse"}
    ).status_code == 401  # fmt: skip


def test_other_people_lose_nothing(signed_in: Any, client: Any) -> None:
    me, other = signed_in(ME), signed_in("other@example.com")
    shared, theirs = save(me, visibility="link"), save(other, visibility="public")
    run(other, workout_id=shared)
    run(me, workout_id=theirs)
    run(other)
    typed("other@example.com")
    assert delete(me).status_code == 204

    history = other.get("/api/history").json["runs"]
    assert sorted(r["name"] for r in history) == ["Legs", "Legs"]
    assert client.get(f"/api/workouts/{theirs}").status_code == 200
    assert rows("parse_events") == 1 and rows("users") == 1 and rows("ai_usage") == 1
    # The one they ran survives for their history only.
    assert client.get(f"/api/workouts/{shared}").status_code == 404
    assert rows("workouts", f"id = '{shared}' AND user_id IS NULL") == 1


def test_ownerless_community_workouts_survive(signed_in: Any, client: Any) -> None:
    me = signed_in(ME)
    old = save(me, visibility="public")
    with engine.begin() as c:  # as some were before workouts had owners
        c.execute(text("UPDATE workouts SET user_id = NULL"))
    run(me, workout_id=old)
    delete(me)
    assert client.get(f"/api/workouts/{old}").status_code == 200


def test_has_to_be_confirmed(signed_in: Any, client: Any) -> None:
    me = signed_in(ME)
    for wrong in ("other@example.com", "", None):
        assert delete(me, wrong).json["code"] == "email_mismatch"
    assert me.get("/api/auth/me").json["user"]
    assert delete(client).json["code"] == "signed_out"


def test_can_sign_up_again(signed_in: Any) -> None:
    me = signed_in(ME)
    save(me)
    delete(me)
    again = signed_in(ME)
    assert again.get("/api/workouts?scope=mine").json["workouts"] == []
