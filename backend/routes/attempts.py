"""Workout runs: recorded for everyone, readable by the person who did them."""

import uuid
from datetime import datetime
from typing import Any

from flask import Blueprint, Response, jsonify, request
from flask.typing import ResponseReturnValue

from db import get_db
from errors import ApiError, json_body
from models import ParseEvent, Visit, Workout, WorkoutAttempt
from ratelimit import limiter
from routes.workouts import clean_exercises, parse_id
from services.sessions import current_user, require_user

attempts_bp = Blueprint("attempts", __name__)

MAX_SECONDS = 7 * 86_400


def _int(data: dict[str, Any], key: str, maximum: int, required: bool = False) -> int | None:
    value = data.get(key)
    if value is None and not required:
        return None
    if not isinstance(value, int) or isinstance(value, bool) or not 0 <= value <= maximum:
        raise ApiError(400, f"{key} must be a number from 0 to {maximum}.", "bad_request")
    return value


@attempts_bp.post("/attempts")
@limiter.limit("30/minute")
def start_attempt() -> ResponseReturnValue:
    """Body: workout_id of a saved workout, or exercises (and name) for a one-off run."""
    db = get_db()
    data = json_body()
    user = current_user()
    anonymous_id = data.get("anonymous_id")
    if user is None and (not isinstance(anonymous_id, str) or not 1 <= len(anonymous_id) <= 255):
        raise ApiError(400, "anonymous_id is required when signed out.", "bad_request")

    workout: Workout | None = None
    if data.get("workout_id"):
        workout = db.get(Workout, parse_id(str(data["workout_id"])))
        mine = workout is not None and user is not None and workout.user_id == user.id
        if workout is None or workout.deleted_at or not (workout.is_open or mine):
            workout = None  # deleted or unshared since it was opened: still worth recording
    if workout is None:
        name = data.get("name")
        workout = Workout(
            name=name.strip()[:255] if isinstance(name, str) else "",
            exercises=clean_exercises(data.get("exercises")),
            user_id=user.id if user else None,
        )
        db.add(workout)
        db.flush()

    attempt = WorkoutAttempt(
        workout_id=workout.id,
        user_id=user.id if user else None,
        anonymous_id=None if user else anonymous_id,
        total_exercises=_int(data, "total_exercises", 10_000, required=True),
        numeric_exercise_count=_int(data, "numeric_exercise_count", 10_000, required=True),
        expected_duration_seconds=_int(data, "expected_duration_seconds", MAX_SECONDS),
    )
    db.add(attempt)
    db.commit()
    return jsonify({"id": str(attempt.id), "workout_id": str(workout.id)}), 201


@attempts_bp.patch("/attempts/<attempt_id>")
@limiter.limit("120/minute")
def update_attempt(attempt_id: str) -> Response:
    # Guests need this too, so the unguessable id is the credential. It is only ever
    # returned to whoever started the run.
    attempt = get_db().get(WorkoutAttempt, parse_id(attempt_id))
    if attempt is None:
        raise ApiError(404, "That run doesn't exist.", "not_found")
    data = json_body()
    done = _int(data, "exercises_completed", 10_000)
    seconds = _int(data, "duration_seconds", MAX_SECONDS)
    if done is not None:
        attempt.exercises_completed = min(done, attempt.total_exercises)
    if seconds is not None:
        attempt.duration_seconds = seconds
    if "status" in data:
        if data["status"] not in ("started", "completed"):
            raise ApiError(400, "status must be started or completed.", "bad_request")
        attempt.status = data["status"]
        if attempt.status == "completed" and attempt.completed_at is None:
            attempt.completed_at = datetime.utcnow()
    get_db().commit()
    return jsonify({"id": str(attempt.id), "status": attempt.status})


@attempts_bp.get("/history")
def history() -> Response:
    """Your runs, newest first. ?before=<ISO time> pages back."""
    user = require_user()
    query = (
        get_db()
        .query(WorkoutAttempt, Workout)
        .join(Workout, Workout.id == WorkoutAttempt.workout_id)
        .filter(WorkoutAttempt.user_id == user.id)
    )
    if before := request.args.get("before"):
        try:
            query = query.filter(
                WorkoutAttempt.started_at < datetime.fromisoformat(before).replace(tzinfo=None)
            )
        except ValueError:
            raise ApiError(400, "before must be an ISO time.", "bad_request") from None
    rows = query.order_by(WorkoutAttempt.started_at.desc()).limit(201).all()
    return jsonify(
        {
            "runs": [
                {
                    "id": str(a.id),
                    "workout_id": str(w.id),
                    "name": w.name,
                    "exercises": w.exercises,
                    "status": a.status,
                    "total_exercises": a.total_exercises,
                    "exercises_completed": a.exercises_completed,
                    "duration_seconds": a.duration_seconds,
                    "started_at": a.started_at.isoformat() + "Z" if a.started_at else None,
                }
                for a, w in rows[:200]
            ],
            "has_more": len(rows) > 200,
        }
    )


@attempts_bp.post("/history/claim")
@limiter.limit("10/minute")
def claim_guest_runs() -> Response:
    """After signing in, move what this browser did as a guest into the account."""
    user = require_user()
    anonymous_id = json_body().get("anonymous_id")
    try:
        uuid.UUID(str(anonymous_id))
    except ValueError:
        raise ApiError(400, "anonymous_id is required.", "bad_request") from None
    db = get_db()
    claimed = (
        db.query(WorkoutAttempt)
        .filter(WorkoutAttempt.anonymous_id == str(anonymous_id), WorkoutAttempt.user_id.is_(None))
        .update({"user_id": user.id, "anonymous_id": None}, synchronize_session=False)
    )
    for table in (ParseEvent, Visit):
        db.query(table).filter(
            table.anonymous_id == str(anonymous_id), table.user_id.is_(None)
        ).update({"user_id": user.id, "anonymous_id": None}, synchronize_session=False)
    db.commit()
    return jsonify({"claimed": claimed})
