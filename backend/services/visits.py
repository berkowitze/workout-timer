"""Where people come from and what they go on to do.

Kept in our own database, with no outside trackers. A person is their account or, signed
out, the random code their browser keeps, which is also what their runs are stored under.
What is kept here is described on the privacy page (frontend/src/pages/Privacy.tsx), so
change both together.
"""

import re
import uuid
from datetime import datetime, timedelta
from typing import Any

from sqlalchemy import text
from sqlalchemy.orm import Session

from models import User, Visit, Workout

KEEP = timedelta(days=365)
DIRECT, SHARED_LINK = "direct", "shared-link"
BACK_AFTER = timedelta(days=7)

_BOT = re.compile(r"bot|crawl|spider|preview|headless|lighthouse", re.I)
# Returning from signing in is not arriving from somewhere.
_NOT_A_SOURCE = {"accounts.google.com"}


def is_bot(user_agent: str) -> bool:
    return not user_agent or bool(_BOT.search(user_agent))


def _source(tag: Any, referrer: Any, site: str, shared: bool) -> str:
    """`tag` is ?from= on a link we posted ourselves, so it says the most."""
    if isinstance(tag, str) and re.fullmatch(r"[a-z0-9_-]{1,40}", tag.lower()):
        return tag.lower()
    if shared:
        return SHARED_LINK
    host = referrer.lower().removeprefix("www.") if isinstance(referrer, str) else ""
    if host == site.removeprefix("www.") or host in _NOT_A_SOURCE:
        return DIRECT
    return host if re.fullmatch(r"[a-z0-9.-]{1,60}", host) else DIRECT


def record(
    db: Session, user: User | None, anonymous_id: str | None, *,
    tag: Any, referrer: Any, workout_id: Any, site: str,
) -> None:  # fmt: skip
    """At most one row a day for each way a person arrived."""
    workout = None
    if workout_id:
        try:
            workout = db.get(Workout, uuid.UUID(str(workout_id)))
        except ValueError:
            pass
        if workout and (not workout.is_open or (user and workout.user_id == user.id)):
            workout = None
    source = _source(tag, referrer, site, shared=workout is not None)
    now = datetime.utcnow()
    today = db.query(Visit).filter(
        Visit.created_at >= now.replace(hour=0, minute=0, second=0, microsecond=0),
        Visit.user_id == user.id if user else Visit.anonymous_id == anonymous_id,
    )
    if source != DIRECT:
        today = today.filter(
            Visit.source == source, Visit.workout_id == (workout.id if workout else None)
        )
    if today.first():
        return
    db.add(
        Visit(
            user_id=user.id if user else None,
            anonymous_id=None if user else anonymous_id,
            source=source,
            workout_id=workout.id if workout else None,
            created_at=now,
        )
    )
    db.query(Visit).filter(Visit.created_at < now - KEEP).delete(synchronize_session=False)
    db.commit()


# People count as new from the first sign of them anywhere, so those who were here before
# visits were recorded are not mistaken for new ones. Admins are left out.
_PEOPLE = """
WITH signs AS (
    SELECT COALESCE(user_id::text, anonymous_id) AS person, created_at AS at FROM visits
    UNION ALL SELECT COALESCE(user_id::text, anonymous_id), started_at FROM workout_attempts
    UNION ALL SELECT COALESCE(user_id::text, anonymous_id), created_at FROM parse_events
    UNION ALL SELECT id::text, created_at FROM users
), arrived AS (
    SELECT person, MIN(at) AS at, MAX(at) AS last_at FROM signs GROUP BY person
    HAVING MIN(at) >= :since
), first_visit AS (
    SELECT DISTINCT ON (COALESCE(user_id::text, anonymous_id))
        COALESCE(user_id::text, anonymous_id) AS person, source
    FROM visits ORDER BY COALESCE(user_id::text, anonymous_id), created_at
), built AS (
    SELECT DISTINCT COALESCE(user_id::text, anonymous_id) AS person
    FROM parse_events WHERE success
), ran AS (
    SELECT COALESCE(user_id::text, anonymous_id) AS person,
        BOOL_OR(status = 'completed') AS finished
    FROM workout_attempts GROUP BY 1
)
SELECT v.source, COUNT(*) AS people, COUNT(built.person) AS built, COUNT(ran.person) AS started,
    COUNT(*) FILTER (WHERE ran.finished) AS finished, COUNT(users.id) AS signed_up,
    COUNT(*) FILTER (WHERE a.last_at >= a.at + :back_after) AS came_back
FROM arrived a
JOIN first_visit v USING (person)
LEFT JOIN built USING (person)
LEFT JOIN ran USING (person)
LEFT JOIN users ON users.id::text = a.person
WHERE users.is_admin IS NOT TRUE
GROUP BY v.source ORDER BY people DESC, v.source
"""

_LINKS = """
WITH opened AS (
    SELECT v.workout_id, COALESCE(v.user_id::text, v.anonymous_id) AS person,
        MIN(v.created_at) AS at
    FROM visits v LEFT JOIN users u ON u.id = v.user_id
    WHERE v.workout_id IS NOT NULL AND v.created_at >= :since AND u.is_admin IS NOT TRUE
    GROUP BY 1, 2
)
SELECT
    (SELECT COUNT(*) FROM workouts WHERE created_at >= :since AND deleted_at IS NULL
        AND (is_shared OR link_shared)) AS shared,
    (SELECT COUNT(*) FROM opened) AS opened,
    (SELECT COUNT(*) FROM opened o WHERE EXISTS (
        SELECT 1 FROM workout_attempts t WHERE t.workout_id = o.workout_id
        AND COALESCE(t.user_id::text, t.anonymous_id) = o.person AND t.started_at >= o.at
    )) AS started
"""


def report(db: Session, days: int) -> dict[str, Any]:
    values = {"since": datetime.utcnow() - timedelta(days=days), "back_after": BACK_AFTER}
    sources = [dict(r) for r in db.execute(text(_PEOPLE), values).mappings()]
    links = db.execute(text(_LINKS), {"since": values["since"]}).mappings().one()
    return {"sources": sources, "links": dict(links)}
