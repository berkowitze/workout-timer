from flask import Blueprint, Response, jsonify

from db import get_db
from errors import ApiError, json_body
from ratelimit import limiter
from services.exercise_matching import match_many

exercises_bp = Blueprint("exercises", __name__)

MAX_NAMES = 60
MAX_NAME_LENGTH = 200


@exercises_bp.post("/exercises/match")
@limiter.limit("30/minute")
def match() -> Response:
    names = json_body().get("names")
    if not isinstance(names, list) or not all(isinstance(n, str) for n in names):
        raise ApiError(400, "names must be a list of strings", "bad_request")
    if len(names) > MAX_NAMES or any(len(n) > MAX_NAME_LENGTH for n in names):
        raise ApiError(
            400,
            f"Send at most {MAX_NAMES} names of at most {MAX_NAME_LENGTH} characters.",
            "too_large",
        )
    return jsonify(match_many(get_db(), names))
