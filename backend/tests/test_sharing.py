import io
import re
import uuid
from pathlib import Path
from typing import Any

import pytest
from PIL import Image

import app as app_module
from services import previews
from tests.conftest import WORKOUT

INDEX = Path(__file__).parent.parent.parent / "frontend" / "index.html"


@pytest.fixture(autouse=True)
def _built(tmp_path: Path, monkeypatch: Any) -> None:
    (tmp_path / "index.html").write_text(INDEX.read_text())
    monkeypatch.setattr(app_module, "FRONTEND_DIST", tmp_path)


def save(c: Any, **extra: Any) -> str:
    r = c.post("/api/workouts", json={"name": "Legs", "exercises": WORKOUT, **extra})
    assert r.status_code == 201, r.json
    return str(r.json["id"])


def listed(c: Any) -> list[str]:
    return [w["id"] for w in c.get("/api/workouts?scope=community").json["workouts"]]


def tag(html: str, name: str) -> str:
    found = re.search(f'<meta (?:property|name)="{name}" content="([^"]*)"', html)
    assert found, name
    return found[1]


def test_link_sharing_opens_it_but_lists_it_nowhere(signed_in: Any, client: Any) -> None:
    owner, other = signed_in(), signed_in()
    admin = signed_in(admin=True)
    w = save(owner, visibility="link")
    for c in (client, other):
        r = c.get(f"/api/workouts/{w}")
        assert r.status_code == 200 and r.json["visibility"] == "link"
    assert listed(client) == listed(other) == listed(owner) == []
    assert client.get("/api/workouts?q=legs").json["workouts"] == []
    assert admin.get("/api/admin/workouts").json == []


def test_listing_is_a_separate_choice(signed_in: Any, client: Any) -> None:
    owner = signed_in()
    w = save(owner)
    url = f"/api/workouts/{w}"
    assert client.get(url).status_code == 404
    for visibility, status, shown in (
        ("link", 200, []), ("public", 200, [w]), ("link", 200, []), ("private", 404, [])
    ):  # fmt: skip
        assert owner.patch(url, json={"visibility": visibility}).json["visibility"] == visibility
        assert client.get(url).status_code == status
        assert listed(client) == shown
    assert owner.patch(url, json={"visibility": "everyone"}).status_code == 400
    assert signed_in().patch(url, json={"visibility": "public"}).status_code == 404


def test_saving_changes_leaves_sharing_alone(signed_in: Any) -> None:
    c = signed_in()
    for visibility in ("link", "public"):
        url = f"/api/workouts/{save(c, visibility=visibility)}"
        assert c.patch(url, json={"name": "New"}).json["visibility"] == visibility
    # A tab from before link sharing says is_shared: false when it saves.
    link = f"/api/workouts/{save(c, visibility='link')}"
    assert c.patch(link, json={"is_shared": False}).json["visibility"] == "link"


def test_guest_runs_count_towards_a_link_only_workout(signed_in: Any, client: Any) -> None:
    w = save(signed_in(), visibility="link")
    body = {
        "workout_id": w, "name": "Legs", "exercises": WORKOUT, "total_exercises": 8,
        "numeric_exercise_count": 3, "anonymous_id": str(uuid.uuid4()),
    }  # fmt: skip
    assert client.post("/api/attempts", json=body).json["workout_id"] == w


def test_preview_tags(signed_in: Any, client: Any) -> None:
    w = save(signed_in(), name='Legs & "core" <script>', visibility="link")
    r = client.get(
        f"/w/{w}", headers={"X-Forwarded-Proto": "https", "X-Forwarded-Host": "timer.example"}
    )
    html = r.text
    assert tag(html, "og:title") == "Legs &amp; &#34;core&#34; &lt;script&gt;"
    assert "<script>" not in html.partition("</head>")[0]
    assert tag(html, "og:description").startswith("about 7 min, 8 steps. Air squats, plank.")
    assert tag(html, "og:url") == f"https://timer.example/w/{w}"
    image = tag(html, "og:image")
    assert image.startswith(f"https://timer.example/w/{w}/preview.png?v=")
    assert "<title>Countdown</title>" not in html and previews.SITE_DESCRIPTION not in html
    assert r.headers["X-Robots-Tag"] == "noindex"


def test_only_listed_workouts_may_be_indexed(signed_in: Any, client: Any) -> None:
    w = save(signed_in(), visibility="public")
    assert "X-Robots-Tag" not in client.get(f"/w/{w}").headers
    assert "X-Robots-Tag" not in client.get("/").headers


def test_private_and_deleted_workouts_give_nothing_away(signed_in: Any) -> None:
    c = signed_in()
    private = save(c, name="Secret")
    deleted = save(c, name="Secret", visibility="link")
    c.delete(f"/api/workouts/{deleted}")
    for w in (private, deleted, str(uuid.uuid4()), "nonsense"):
        r = c.get(f"/w/{w}")  # even for the owner: the tags are for whoever it is sent to
        assert r.status_code == 200 and "Secret" not in r.text
        assert tag(r.text, "og:title") == "Countdown"
        assert c.get(f"/w/{w}/preview.png").status_code == 404


def test_other_pages_have_a_preview_and_revalidate(client: Any) -> None:
    r = client.get("/library")
    assert tag(r.text, "og:image") == "http://localhost/icon-512.png"
    assert r.headers["Cache-Control"] == "no-cache"
    again = client.get("/library", headers={"If-None-Match": r.headers["ETag"]})
    assert again.status_code == 304


def test_page_opens_even_if_the_preview_fails(
    signed_in: Any, client: Any, monkeypatch: Any
) -> None:
    w = save(signed_in(), visibility="link")
    monkeypatch.setattr(previews, "expand", lambda _: 1 / 0)
    assert tag(client.get(f"/w/{w}").text, "og:title") == "Countdown"


def test_preview_image(signed_in: Any, client: Any) -> None:
    w = save(signed_in(), visibility="link")
    r = client.get(f"/w/{w}/preview.png")
    image = Image.open(io.BytesIO(r.data))
    assert (r.mimetype, image.size) == ("image/png", (1200, 630))
    colours = {c for _, c in image.convert("RGB").getcolors(100_000) or []}
    assert {(0x23, 0x40, 0xE8), (0x0A, 0x7A, 0x5B), (0xC9, 0x3A, 0x14)} <= colours


@pytest.mark.parametrize("name", ["🔥🔥", "W" * 255, "word " * 50, "Żółta łydka", "日本語"])
def test_any_name_can_be_drawn(name: str) -> None:
    assert previews.draw(name, WORKOUT).startswith(b"\x89PNG")


def test_totals_read_the_same_as_in_the_app() -> None:
    # The same cases as "formatTotal" in frontend/src/lib/workout.test.ts.
    def timed(*seconds: int) -> list[dict[str, Any]]:
        return [{"type": "timed", "name": "x", "duration": s} for s in seconds]

    def reps(count: float | None, unit: str | None = None) -> list[dict[str, Any]]:
        return [{"type": "numeric", "name": "x", "count": count, "unit": unit}]

    for steps, text in (
        (timed(45), "45s"), (timed(60, 60), "2 min"), (timed(60, 30), "1:30"),
        (timed(3600, 300), "1:05:00"), (reps(20), "about 1 min"), (reps(None), "about 1 min"),
        (reps(5, "km"), "about 28 min"), (reps(400, "meters"), "about 2 min"),
    ):  # fmt: skip
        assert previews.format_total(steps) == text
