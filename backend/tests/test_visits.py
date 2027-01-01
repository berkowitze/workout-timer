import uuid
from datetime import datetime, timedelta
from typing import Any

import pytest
from sqlalchemy import text

from db import engine
from tests.conftest import WORKOUT

PHONE = {"User-Agent": "Mozilla/5.0 (iPhone) Safari"}


def visit(c: Any, guest: str, agent: dict[str, str] = PHONE, **body: Any) -> None:
    r = c.post("/api/visits", json={"anonymous_id": guest, **body}, headers=agent)
    assert r.status_code == 204, r.json


def new() -> str:
    return str(uuid.uuid4())


def sources() -> list[str]:
    with engine.connect() as c:
        return list(c.execute(text("SELECT source FROM visits ORDER BY created_at")).scalars())


def run(c: Any, guest: str | None = None, done: bool = False, **extra: Any) -> None:
    body = {"name": "w", "exercises": WORKOUT, "total_exercises": 8, "numeric_exercise_count": 3}
    r = c.post("/api/attempts", json=body | {"anonymous_id": guest} | extra)
    assert r.status_code == 201
    if done:
        c.patch(f"/api/attempts/{r.json['id']}", json={"status": "completed"})


def built(guest: str, success: bool = True) -> None:
    with engine.begin() as c:
        c.execute(
            text(
                "INSERT INTO parse_events (id, session_id, turn_index, is_modification, "
                "anonymous_id, prompt_text, success, model, retry_count, created_at) VALUES "
                "(gen_random_uuid(), gen_random_uuid(), 0, false, :g, 'x', :s, 'm', 0, :n)"
            ),
            {"g": guest, "s": success, "n": datetime.utcnow()},
        )


def age(days: int, guest: str) -> None:
    with engine.begin() as c:
        c.execute(
            text("UPDATE visits SET created_at = :t WHERE anonymous_id = :g"),
            {"t": datetime.utcnow() - timedelta(days=days), "g": guest},
        )


@pytest.fixture()
def report(signed_in: Any) -> Any:
    admin = signed_in(admin=True)
    return lambda days=30: admin.get(f"/api/admin/visits?days={days}").json


@pytest.mark.parametrize(
    ("body", "source"),
    [
        ({}, "direct"),
        ({"from": "HN", "referrer": "news.ycombinator.com"}, "hn"),
        ({"from": "<script>", "referrer": "www.reddit.com"}, "reddit.com"),
        ({"referrer": "localhost"}, "direct"),
        ({"referrer": "accounts.google.com"}, "direct"),
        ({"referrer": "a b/?q=secret"}, "direct"),
        ({"from": ["x"], "referrer": 7, "workout_id": "nope"}, "direct"),
    ],
)
def test_source(client: Any, body: dict[str, Any], source: str) -> None:
    visit(client, new(), **body)
    assert sources() == [source]


def test_counted_once_a_day_for_each_way_in(client: Any) -> None:
    guest = new()
    for body in ({"from": "hn"}, {"from": "hn"}, {}, {"referrer": "reddit.com"}, {}):
        visit(client, guest, **body)
    assert sources() == ["hn", "reddit.com"]
    age(1, guest)
    visit(client, guest)
    assert len(sources()) == 3


def test_not_counted(client: Any) -> None:
    visit(client, new(), {"User-Agent": "Googlebot/2.1"})
    assert client.post("/api/visits", json={}, headers=PHONE).status_code == 400
    assert sources() == []


def test_forgotten_after_a_year(client: Any) -> None:
    old, recent = new(), new()
    for guest, days in ((old, 366), (recent, 364)):
        visit(client, guest)
        age(days, guest)
    visit(client, new())
    with engine.connect() as c:
        kept = set(c.execute(text("SELECT anonymous_id FROM visits")).scalars())
    assert old not in kept and recent in kept


def test_report_follows_people_into_their_account(client: Any, signed_in: Any, report: Any) -> None:
    looked, used, failed = new(), new(), new()
    visit(client, looked, **{"from": "hn"})
    visit(client, failed, **{"from": "hn"})
    built(failed, success=False)
    visit(client, used, **{"from": "hn"})
    built(used)
    run(client, used)
    run(client, used, done=True)
    someone = signed_in()
    someone.post("/api/history/claim", json={"anonymous_id": used})
    visit(someone, used)
    assert report()["sources"] == [
        {
            "source": "hn", "people": 3, "built": 1, "started": 1, "finished": 1,
            "signed_up": 1, "came_back": 0,
        }
    ]  # fmt: skip


def test_report_leaves_out_admins_and_people_from_before(
    client: Any, signed_in: Any, report: Any
) -> None:
    visit(signed_in(admin=True), new())
    regular = new()
    run(client, regular)
    with engine.begin() as c:
        c.execute(text("UPDATE workout_attempts SET started_at = now() - interval '200 days'"))
    visit(client, regular)
    assert report()["sources"] == []


def test_report_counts_coming_back(client: Any, report: Any) -> None:
    for days in (6, 8):
        guest = new()
        visit(client, guest)
        age(days, guest)
        visit(client, guest)
    [row] = report()["sources"]
    assert (row["people"], row["came_back"]) == (2, 1)
    assert report(days=7)["sources"][0]["people"] == 1


def test_shared_links(client: Any, signed_in: Any, report: Any) -> None:
    owner, guest = signed_in(), new()
    made = {"name": "Legs", "exercises": WORKOUT}
    shared = owner.post("/api/workouts", json=made | {"visibility": "link"}).json["id"]
    private = owner.post("/api/workouts", json=made).json["id"]
    visit(owner, new(), workout_id=shared)
    visit(client, guest, workout_id=shared, referrer="reddit.com")
    visit(client, new(), workout_id=shared)
    visit(client, new(), workout_id=private)
    run(client, guest, workout_id=shared)
    run(client, guest, workout_id=shared)
    assert report()["links"] == {"shared": 1, "opened": 2, "started": 1}
    assert sorted(sources()) == ["direct", "direct", "shared-link", "shared-link"]
