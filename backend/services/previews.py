"""What a link to this site looks like when it is pasted into a chat.

Chat apps read <meta> tags and do not run JavaScript, so the tags for a workout are
written into the page here. Everything in them is visible to anyone with the link.
"""

import io
import logging
import re
import uuid
from functools import lru_cache
from pathlib import Path
from typing import Any

from markupsafe import escape
from PIL import Image, ImageDraw, ImageFont

from db import get_db
from models import Workout

log = logging.getLogger(__name__)

SITE_TITLE = "Countdown"
SITE_DESCRIPTION = "Describe a workout and get a timer that runs it."
FONT = Path(__file__).parent.parent / "assets" / "sofia-sans-800.ttf"

Step = dict[str, Any]


# The next few functions say the same thing as frontend/src/lib/workout.ts.


def expand(exercises: list[Step]) -> list[Step]:
    def walk(items: list[Step]) -> list[Step]:
        out: list[Step] = []
        for ex in items:
            out += walk(ex["exercises"]) * ex["rounds"] if ex["type"] == "loop" else [ex]
        return out

    steps = walk(exercises)
    while steps and steps[-1]["type"] == "rest":
        steps.pop()
    return steps


_PACE = [
    (r"^(m|meters?|metres?)$", 0.3),
    (r"^(km|kilomet(er|re)s?)$", 330),
    (r"^miles?$", 540),
    (r"^cal(orie)?s?$", 4),
    (r"side|leg|arm|each", 6),
    (r"^breaths?$", 5),
]


def step_seconds(step: Step) -> float:
    if step["type"] != "numeric":
        return float(step["duration"])
    unit = step.get("unit") or ""
    pace = next((p for pattern, p in _PACE if re.search(pattern, unit, re.I)), 3)
    count = step.get("count")
    return max(5.0, float(15 if count is None else count) * pace)


def format_total(steps: list[Step]) -> str:
    seconds = sum(map(step_seconds, steps))
    if any(s["type"] == "numeric" for s in steps):
        return f"about {max(1, int(seconds / 60 + 0.5))} min"
    s = int(seconds)
    if s < 60:
        return f"{s}s"
    if s % 60 == 0 and s < 3600:
        return f"{s // 60} min"
    h, m = divmod(s // 60, 60)
    return f"{h}:{m:02}:{s % 60:02}" if h else f"{m}:{s % 60:02}"


def summary(steps: list[Step]) -> str:
    return f"{format_total(steps)}, {len(steps)} {'step' if len(steps) == 1 else 'steps'}"


def _names(steps: list[Step]) -> str:
    names = list(dict.fromkeys(s["name"].strip() for s in steps if s["type"] != "rest"))
    text = ", ".join(names[:5]) + (f" and {len(names) - 5} more" if len(names) > 5 else "")
    return text[:1].upper() + text[1:]


def find_open(raw_id: str) -> Workout | None:
    """A workout anyone with the link may see. Who is asking makes no difference."""
    try:
        workout = get_db().get(Workout, uuid.UUID(raw_id))
    except ValueError:
        return None
    return workout if workout and workout.is_open else None


def workout_page(html: str, raw_id: str, root: str) -> tuple[str, bool]:
    """The page with this workout's preview in it, and whether search engines may list it."""
    try:
        workout = find_open(raw_id)
        if workout is None:
            return site_page(html, root), False
        steps = expand(workout.exercises)
        version = int(workout.updated_at.timestamp()) if workout.updated_at else 0
        page = _with_tags(
            html,
            title=workout.name,
            description=f"{summary(steps)}. {_names(steps)}. Open it and press Start.",
            url=f"{root}/w/{workout.id}",
            image=f"{root}/w/{workout.id}/preview.png?v={version}",
            size=(WIDTH, HEIGHT),
        )
        return page, workout.is_shared
    except Exception:
        # The preview is a nicety. The page has to open regardless.
        log.exception("could not build the preview for a shared workout")
        return site_page(html, root), False


def site_page(html: str, root: str) -> str:
    return _with_tags(
        html, SITE_TITLE, SITE_DESCRIPTION, f"{root}/", f"{root}/icon-512.png", (512, 512)
    )


def _with_tags(
    html: str, title: str, description: str, url: str, image: str, size: tuple[int, int]
) -> str:
    tags = {
        "og:site_name": SITE_TITLE, "og:type": "website", "og:title": title,
        "og:description": description, "og:url": url, "og:image": image,
        "og:image:width": str(size[0]), "og:image:height": str(size[1]),
    }  # fmt: skip
    large = size[0] > size[1]
    head = "".join(f'<meta property="{k}" content="{escape(v)}" />\n' for k, v in tags.items())
    head += (
        f'<meta name="twitter:card" content="{"summary_large_image" if large else "summary"}" />\n'
    )
    html = html.replace(
        f"<title>{SITE_TITLE}</title>", f"<title>{escape(title)}</title>", 1
    ).replace(f'content="{SITE_DESCRIPTION}"', f'content="{escape(description)}"', 1)
    return html.replace("</head>", head + "</head>", 1)


WIDTH, HEIGHT, MARGIN = 1200, 630, 72
BOARD, INK, SOFT = "#ffffff", "#000000", "#5e5e5e"
TONE = {"timed": "#2340e8", "rest": "#0a7a5b", "numeric": "#c93a14"}


@lru_cache(maxsize=16)
def _font(size: int) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(str(FONT), size)


def _drawable(text: str) -> str:
    """Without the characters the font has no shape for, such as emoji."""
    font = _font(40)
    missing = bytes(font.getmask("\uffff"))
    kept = "".join(c for c in text if c == " " or bytes(font.getmask(c)) != missing)
    return " ".join(kept.split())


def _fit(text: str) -> tuple[ImageFont.FreeTypeFont, list[str]]:
    """The largest size at which the name fits on two lines, cut short if none does."""
    lines: list[str] = []
    for size in (108, 96, 84, 72):
        font, lines = _font(size), [""]
        for word in text.split():
            longer = f"{lines[-1]} {word}".strip()
            if font.getlength(longer) <= WIDTH - 2 * MARGIN:
                lines[-1] = longer
            else:
                lines.append(word)
        lines = [line for line in lines if line]
        if len(lines) <= 2 and all(font.getlength(x) <= WIDTH - 2 * MARGIN for x in lines):
            return font, lines
    cut = len(lines) > 2
    lines = lines[:2]
    for i, line in enumerate(lines):
        end = "…" if (cut and i == 1) else ""
        while line and font.getlength(line + end) > WIDTH - 2 * MARGIN:
            line, end = line[:-1], "…"
        lines[i] = line + end
    return font, lines


def draw(name: str, exercises: list[Step]) -> bytes:
    """A PNG of the name, the length and the shape of the workout."""
    steps = expand(exercises)
    image = Image.new("RGB", (WIDTH, HEIGHT), BOARD)
    pen = ImageDraw.Draw(image)
    font, lines = _fit(_drawable(name[:255]) or "Workout")
    y = 52
    for line in lines:
        pen.text((MARGIN, y), line, font=font, fill=INK)
        y += int(font.size * 1.05)
    pen.text((MARGIN, y + 20), summary(steps).capitalize(), font=_font(48), fill=SOFT)

    left, right, top, bottom = MARGIN, WIDTH - MARGIN, 405, 495
    total = sum(map(step_seconds, steps)) or 1
    gap = 0 if len(steps) > 120 else 2 if len(steps) > 50 else 5
    x = float(left)
    for step in steps:
        end = x + step_seconds(step) / total * (right - left)
        pen.rectangle((int(x), top, max(int(x), int(end) - gap - 1), bottom), TONE[step["type"]])
        x = end
    pen.text((MARGIN, HEIGHT - 50), SITE_TITLE, font=_font(40), fill=INK, anchor="ls")

    out = io.BytesIO()
    image.save(out, "PNG", optimize=True)
    return out.getvalue()
