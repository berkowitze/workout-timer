import uuid
from typing import Any

from flask import Blueprint, Response, jsonify, request
from flask.typing import ResponseReturnValue
from sqlalchemy import func

from db import get_db
from errors import ApiError, json_body
from models import User, Workout, WorkoutAttempt
from parsing.schema import validate_exercises
from ratelimit import limiter
from services.sessions import current_user, require_user

workouts_bp = Blueprint("workouts", __name__)

PAGE_SIZE = 24


def parse_id(raw: str) -> uuid.UUID:
    try:
        return uuid.UUID(raw)
    except ValueError:
        raise ApiError(404, "That doesn't exist.", "not_found") from None


def clean_name(raw: Any) -> str:
    if not isinstance(raw, str) or not raw.strip():
        raise ApiError(400, "Give the workout a name.", "name_required")
    return raw.strip()[:255]


def clean_exercises(raw: Any) -> list[dict[str, Any]]:
    try:
        return validate_exercises(raw)
    except ValueError as e:
        raise ApiError(400, "That workout has a step that isn't valid.", "bad_workout") from e


def _visibility(data: dict[str, Any], now: str = "private") -> str:
    if "visibility" in data:
        if data["visibility"] not in ("private", "link", "public"):
            raise ApiError(400, "visibility must be private, link or public.", "bad_request")
        return str(data["visibility"])
    # Tabs opened before link sharing existed send this instead.
    if data.get("is_shared") is True:
        return "public"
    return "private" if "is_shared" in data and now == "public" else now


def _json(workout: Workout, user: User | None, runs: int | None = None) -> dict[str, Any]:
    data = workout.to_dict()
    data["is_mine"] = bool(user and workout.user_id == user.id)
    if runs is not None:
        data["runs"] = runs
    return data


def _owned(workout_id: str) -> Workout:
    user = require_user()
    workout = get_db().get(Workout, parse_id(workout_id))
    if workout is None or workout.deleted_at or workout.user_id != user.id:
        raise ApiError(404, "That workout isn't in your library.", "not_found")
    return workout


@workouts_bp.get("/workouts")
def list_workouts() -> Response:
    """?scope=mine | community, plus q, sort=popular|recent and page."""
    db = get_db()
    scope = request.args.get("scope", "community")
    page = max(1, request.args.get("page", 1, type=int))
    runs = (
        db.query(func.count(WorkoutAttempt.id))
        .filter(WorkoutAttempt.workout_id == Workout.id)
        .correlate(Workout)
        .scalar_subquery()
    )
    query = db.query(Workout, runs).filter(Workout.deleted_at.is_(None))
    if scope == "mine":
        query = query.filter(Workout.user_id == require_user().id, Workout.is_saved.is_(True))
    else:
        query = query.filter(Workout.is_shared.is_(True))
    if q := request.args.get("q", "").strip():
        query = query.filter(Workout.name.icontains(q, autoescape=True))
    if request.args.get("sort") == "popular":
        query = query.order_by(runs.desc())
    rows = (
        query.order_by(Workout.updated_at.desc(), Workout.id)
        .offset((page - 1) * PAGE_SIZE)
        .limit(PAGE_SIZE + 1)
        .all()
    )
    user = current_user()
    return jsonify(
        {
            "workouts": [_json(w, user, n) for w, n in rows[:PAGE_SIZE]],
            "has_more": len(rows) > PAGE_SIZE,
        }
    )


@workouts_bp.post("/workouts")
@limiter.limit("30/minute")
def create_workout() -> ResponseReturnValue:
    user = require_user()
    data = json_body()
    workout = Workout(
        name=clean_name(data.get("name")),
        exercises=clean_exercises(data.get("exercises")),
        user_id=user.id,
        is_saved=True,
        visibility=_visibility(data),
    )
    db = get_db()
    db.add(workout)
    db.commit()
    return jsonify(_json(workout, user)), 201


@workouts_bp.get("/workouts/<workout_id>")
def get_workout(workout_id: str) -> Response:
    user = current_user()
    workout = get_db().get(Workout, parse_id(workout_id))
    mine = bool(workout and user and workout.user_id == user.id)
    if workout is None or workout.deleted_at or not (workout.is_open or mine):
        raise ApiError(404, "This workout was deleted or is private.", "not_found")
    return jsonify(_json(workout, user))


@workouts_bp.patch("/workouts/<workout_id>")
@limiter.limit("60/minute")
def update_workout(workout_id: str) -> Response:
    workout = _owned(workout_id)
    data = json_body()
    if "name" in data:
        workout.name = clean_name(data["name"])
    if "exercises" in data:
        workout.exercises = clean_exercises(data["exercises"])
    workout.visibility = _visibility(data, workout.visibility)
    workout.is_saved = True
    get_db().commit()
    return jsonify(_json(workout, current_user()))


@workouts_bp.delete("/workouts/<workout_id>")
def delete_workout(workout_id: str) -> ResponseReturnValue:
    workout = _owned(workout_id)
    workout.deleted_at = func.now()
    workout.visibility = "private"
    get_db().commit()
    return "", 204
