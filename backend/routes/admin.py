import uuid as uuid_module
from datetime import datetime, timedelta
from typing import Any

from flask import Blueprint, Response, jsonify, request
from sqlalchemy import Float, Integer, cast, func, or_

from db import get_db
from errors import ApiError, json_body
from models import Exercise, UnmatchedExerciseTerm, User, Workout, WorkoutAttempt
from routes.workouts import parse_id
from services.exercise_matching import invalidate_cache, try_embed_exercise
from services.sessions import require_admin

admin_bp = Blueprint("admin", __name__)

TIMESERIES_METRICS: dict[str, tuple[Any, Any]] = {
    "signups": (User, User.created_at),
    "workouts": (Workout, Workout.created_at),
    "attempts": (WorkoutAttempt, WorkoutAttempt.started_at),
}

PROGRESS_BUCKETS = 10  # decile buckets: 0-10%, 10-20%, ..., 90-100%


def _volume_counts(db: Any, model: Any, timestamp_col: Any, *extra_filters: Any) -> dict[str, int]:
    now = datetime.utcnow()
    base = db.query(func.count(model.id)).filter(*extra_filters)
    total = base.scalar()
    last_7d = base.filter(timestamp_col >= now - timedelta(days=7)).scalar()
    last_30d = base.filter(timestamp_col >= now - timedelta(days=30)).scalar()
    return {"total": total, "last_7d": last_7d, "last_30d": last_30d}


@admin_bp.route("/admin/summary", methods=["GET"])
@require_admin
def summary() -> Response:
    db = get_db()
    volume = {
        # Private rows auto-created behind ad-hoc runs (see /attempts)
        # don't count as "workouts" here - this is a content metric.
        "workouts": _volume_counts(
            db,
            Workout,
            Workout.created_at,
            or_(Workout.is_shared, Workout.link_shared),
            Workout.deleted_at.is_(None),
        ),
        "users": _volume_counts(db, User, User.created_at),
        "attempts": _volume_counts(db, WorkoutAttempt, WorkoutAttempt.started_at),
    }

    total_attempts = volume["attempts"]["total"]
    completed_attempts = (
        db.query(func.count(WorkoutAttempt.id))
        .filter(WorkoutAttempt.status == "completed")
        .scalar()
    )
    completion_rate = (completed_attempts / total_attempts) if total_attempts else None

    progress_distribution = _progress_distribution(db)
    duration_comparison = _duration_comparison(db)

    authenticated_attempts = (
        db.query(func.count(WorkoutAttempt.id)).filter(WorkoutAttempt.user_id.isnot(None)).scalar()
    )
    guest_attempts = total_attempts - authenticated_attempts
    saved_attempts = (
        db.query(func.count(WorkoutAttempt.id))
        .join(Workout, Workout.id == WorkoutAttempt.workout_id)
        .filter(or_(Workout.is_shared, Workout.link_shared))
        .scalar()
    )
    ad_hoc_attempts = total_attempts - saved_attempts
    returning_guests = (
        db.query(WorkoutAttempt.anonymous_id)
        .filter(WorkoutAttempt.anonymous_id.isnot(None))
        .group_by(WorkoutAttempt.anonymous_id)
        .having(func.count(WorkoutAttempt.id) > 1)
        .count()
    )

    return jsonify(
        {
            "volume": volume,
            "completion_rate": completion_rate,
            "progress_distribution": progress_distribution,
            "duration_comparison": duration_comparison,
            "audience": {
                "authenticated_attempts": authenticated_attempts,
                "guest_attempts": guest_attempts,
                "returning_guests": returning_guests,
                "saved_attempts": saved_attempts,
                "ad_hoc_attempts": ad_hoc_attempts,
            },
        }
    )


def _progress_distribution(db: Any) -> list[dict[str, Any]]:
    """Bucket exercises_completed/total_exercises into deciles, so a cliff at a
    specific point in a workout is visible rather than averaged away."""
    fraction = func.least(
        cast(WorkoutAttempt.exercises_completed, Float) / WorkoutAttempt.total_exercises, 1.0
    )
    bucket = func.least(
        cast(func.floor(fraction * PROGRESS_BUCKETS), Integer), PROGRESS_BUCKETS - 1
    ).label("bucket")
    rows = (
        db.query(bucket, func.count(WorkoutAttempt.id))
        .filter(WorkoutAttempt.total_exercises > 0)
        .group_by(bucket)
        .all()
    )
    counts = dict(rows)

    return [
        {"bucket": f"{i * 10}-{(i + 1) * 10}%", "count": counts.get(i, 0)}
        for i in range(PROGRESS_BUCKETS)
    ]


def _duration_comparison(db: Any) -> dict[str, Any]:
    """Actual vs. expected duration for attempts that recorded both - a rough
    sanity check on whether people run workouts at the pace we predict."""
    actual = WorkoutAttempt.duration_seconds
    expected = WorkoutAttempt.expected_duration_seconds
    sample_count, total_actual, total_expected, total_ratio = (
        db.query(
            func.count(WorkoutAttempt.id),
            func.sum(actual),
            func.sum(expected),
            func.sum(cast(actual, Float) / expected),
        )
        .filter(actual.isnot(None), expected > 0)
        .one()
    )

    if sample_count == 0:
        return {
            "sample_count": 0,
            "avg_actual_seconds": None,
            "avg_expected_seconds": None,
            "avg_ratio": None,
        }

    return {
        "sample_count": sample_count,
        "avg_actual_seconds": round(total_actual / sample_count, 1),
        "avg_expected_seconds": round(total_expected / sample_count, 1),
        "avg_ratio": round(total_ratio / sample_count, 3),
    }


@admin_bp.route("/admin/timeseries", methods=["GET"])
@require_admin
def timeseries() -> Response:
    metric = request.args.get("metric", "")
    if metric not in TIMESERIES_METRICS:
        raise ApiError(400, f"metric must be one of {sorted(TIMESERIES_METRICS)}", "bad_request")

    try:
        days = int(request.args.get("days", 30))
    except ValueError:
        raise ApiError(400, "days must be an integer", "bad_request") from None
    days = max(1, min(days, 365))

    model, timestamp_col = TIMESERIES_METRICS[metric]

    start = datetime.utcnow().date() - timedelta(days=days - 1)
    query = (
        get_db()
        .query(func.date(timestamp_col).label("day"), func.count(model.id))
        .filter(timestamp_col >= start)
    )
    if metric == "workouts":
        # Same content-metric reasoning as volume.workouts.
        query = query.filter(
            or_(Workout.is_shared, Workout.link_shared), Workout.deleted_at.is_(None)
        )
    counts_by_day = {day.isoformat(): count for day, count in query.group_by("day").all()}

    series = []
    for offset in range(days):
        day = (start + timedelta(days=offset)).isoformat()
        series.append({"date": day, "count": counts_by_day.get(day, 0)})

    return jsonify(series)


@admin_bp.route("/admin/workouts", methods=["GET"])
@require_admin
def list_workouts() -> Response:
    sort = request.args.get("sort", "recent")
    if sort not in ("popularity", "recent"):
        raise ApiError(400, "sort must be 'popularity' or 'recent'", "bad_request")

    try:
        limit = int(request.args.get("limit", 50))
    except ValueError:
        raise ApiError(400, "limit must be an integer", "bad_request") from None
    limit = max(1, min(limit, 200))

    attempt_count = func.count(WorkoutAttempt.id).label("attempt_count")
    query = (
        get_db()
        .query(Workout, attempt_count)
        .outerjoin(WorkoutAttempt, WorkoutAttempt.workout_id == Workout.id)
        .filter(Workout.is_shared.is_(True), Workout.deleted_at.is_(None))
        .group_by(Workout.id)
    )
    query = (
        query.order_by(attempt_count.desc(), Workout.created_at.desc())
        if sort == "popularity"
        else query.order_by(Workout.created_at.desc())
    )

    return jsonify(
        [
            {
                "id": str(workout.id),
                "name": workout.name,
                "created_at": workout.created_at.isoformat() if workout.created_at else None,
                "attempt_count": count,
            }
            for workout, count in query.limit(limit).all()
        ]
    )


@admin_bp.route("/admin/workouts/<workout_id>/attempts", methods=["GET"])
@require_admin
def workout_attempts(workout_id: str) -> Response:
    workout_uuid = parse_id(workout_id)
    db = get_db()
    if db.get(Workout, workout_uuid) is None:
        raise ApiError(404, "Workout not found", "not_found")

    rows = (
        db.query(WorkoutAttempt, User.email)
        .outerjoin(User, User.id == WorkoutAttempt.user_id)
        .filter(WorkoutAttempt.workout_id == workout_uuid)
        .order_by(WorkoutAttempt.started_at.desc())
        .all()
    )
    return jsonify([{**attempt.to_dict(), "user_email": email} for attempt, email in rows])


def _clean_aliases(raw: Any) -> list[str]:
    if raw is None:
        return []
    if not isinstance(raw, list) or not all(isinstance(a, str) for a in raw):
        raise ApiError(400, "aliases must be a list of strings", "bad_request")
    cleaned = []
    seen = set()
    for alias in raw:
        alias = alias.strip()
        if alias and alias.lower() not in seen:
            seen.add(alias.lower())
            cleaned.append(alias)
    return cleaned


def _check_lengths(data: dict[str, Any]) -> None:
    for key, limit in (("name", 255), ("video_url", 500)):
        if len(str(data.get(key) or "")) > limit:
            raise ApiError(400, f"{key} can be at most {limit} characters", "too_long")
    url = data.get("video_url")
    if url and not str(url).startswith(("https://", "http://")):
        raise ApiError(400, "video_url must start with https://", "bad_request")


def _get_exercise(exercise_id: uuid_module.UUID) -> Exercise:
    exercise = get_db().get(Exercise, exercise_id)
    if exercise is None:
        raise ApiError(404, "Exercise not found", "not_found")
    return exercise


def _new_exercise(name: str, aliases: list[str], data: dict[str, Any]) -> Exercise:
    return Exercise(
        name=name,
        aliases=aliases,
        description=data.get("description") or None,
        video_url=data.get("video_url") or None,
        needs_equipment=bool(data.get("needs_equipment", False)),
        embedding=try_embed_exercise(name, aliases),
    )


def _save() -> None:
    get_db().commit()
    invalidate_cache()


@admin_bp.route("/admin/exercises", methods=["GET"])
@require_admin
def list_exercises() -> Response:
    search = request.args.get("search", "").strip().lower()
    exercises = get_db().query(Exercise).order_by(Exercise.name).all()
    if search:
        exercises = [
            ex
            for ex in exercises
            if any(search in h.lower() for h in [ex.name, *(ex.aliases or [])])
        ]
    return jsonify([ex.to_dict() for ex in exercises])


@admin_bp.route("/admin/exercises", methods=["POST"])
@require_admin
def create_exercise() -> tuple[Response, int]:
    data = json_body()
    _check_lengths(data)
    name = (data.get("name") or "").strip()
    if not name:
        raise ApiError(400, "name is required", "bad_request")

    exercise = _new_exercise(name, _clean_aliases(data.get("aliases")), data)
    get_db().add(exercise)
    _save()
    return jsonify(exercise.to_dict()), 201


@admin_bp.route("/admin/exercises/<exercise_id>", methods=["PUT"])
@require_admin
def update_exercise(exercise_id: str) -> Response:
    exercise_uuid = parse_id(exercise_id)
    data = json_body()
    _check_lengths(data)
    exercise = _get_exercise(exercise_uuid)

    name = str(data.get("name") if data.get("name") is not None else exercise.name).strip()
    if not name:
        raise ApiError(400, "name is required", "bad_request")
    aliases = _clean_aliases(data.get("aliases") if "aliases" in data else exercise.aliases)

    # A missing embedding (an earlier failure) is retried on any save.
    needs_re_embed = (
        name != exercise.name or aliases != (exercise.aliases or []) or not exercise.embedding
    )

    exercise.name = name
    exercise.aliases = aliases
    if "description" in data:
        exercise.description = data.get("description") or None
    if "video_url" in data:
        exercise.video_url = data.get("video_url") or None
    if "needs_equipment" in data:
        exercise.needs_equipment = bool(data.get("needs_equipment"))
    if needs_re_embed:
        exercise.embedding = try_embed_exercise(name, aliases)

    _save()
    return jsonify(exercise.to_dict())


@admin_bp.route("/admin/exercises/<exercise_id>", methods=["DELETE"])
@require_admin
def delete_exercise(exercise_id: str) -> tuple[str, int]:
    get_db().delete(_get_exercise(parse_id(exercise_id)))
    _save()
    return "", 204


@admin_bp.route("/admin/exercises/unmatched", methods=["GET"])
@require_admin
def list_unmatched_terms() -> Response:
    show_resolved = request.args.get("resolved", "false").lower() == "true"
    terms = (
        get_db()
        .query(UnmatchedExerciseTerm)
        .filter(UnmatchedExerciseTerm.resolved == show_resolved)
        .order_by(UnmatchedExerciseTerm.seen_count.desc())
        .all()
    )
    return jsonify([term.to_dict() for term in terms])


@admin_bp.route("/admin/exercises/unmatched/<term_id>/resolve", methods=["POST"])
@require_admin
def resolve_unmatched_term(term_id: str) -> Response | tuple[Response, int]:
    term_uuid = parse_id(term_id)
    data = json_body()
    _check_lengths(data)
    action = data.get("action")
    if action not in ("alias", "create"):
        raise ApiError(400, "action must be 'alias' or 'create'", "bad_request")

    db = get_db()
    term = db.get(UnmatchedExerciseTerm, term_uuid)
    if term is None:
        raise ApiError(404, "Unmatched term not found", "not_found")

    if action == "alias":
        try:
            exercise_uuid = uuid_module.UUID(str(data.get("exercise_id")))
        except ValueError:
            raise ApiError(
                400, "exercise_id is required and must be a valid ID", "bad_request"
            ) from None
        exercise = _get_exercise(exercise_uuid)
        aliases = list(exercise.aliases or [])
        if term.raw_name not in aliases:
            aliases.append(str(term.raw_name))
            exercise.aliases = aliases
            exercise.embedding = try_embed_exercise(str(exercise.name), aliases)
        term.resolved = True
        _save()
        return jsonify(exercise.to_dict())

    name = (data.get("name") or term.raw_name).strip()
    if not name:
        raise ApiError(400, "name is required", "bad_request")
    aliases = _clean_aliases(data.get("aliases"))
    if term.raw_name != name and term.raw_name not in aliases:
        aliases.append(str(term.raw_name))

    exercise = _new_exercise(name, aliases, data)
    db.add(exercise)
    term.resolved = True
    _save()
    return jsonify(exercise.to_dict()), 201
