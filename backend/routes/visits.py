import uuid

from flask import Blueprint, Response, jsonify, request
from flask.typing import ResponseReturnValue

from db import get_db
from errors import ApiError, json_body
from ratelimit import limiter
from services import visits
from services.sessions import current_user, require_admin

visits_bp = Blueprint("visits", __name__)


@visits_bp.post("/visits")
@limiter.limit("30/minute")
def arrive() -> ResponseReturnValue:
    """Someone opened the site. The browser does not send this if it asks not to be tracked."""
    data = json_body()
    user = current_user()
    try:
        anonymous_id = str(uuid.UUID(str(data.get("anonymous_id"))))
    except ValueError:
        raise ApiError(400, "anonymous_id is required.", "bad_request") from None
    if not visits.is_bot(request.user_agent.string):
        visits.record(
            get_db(), user, anonymous_id,
            tag=data.get("from"), referrer=data.get("referrer"),
            workout_id=data.get("workout_id"), site=request.host.partition(":")[0],
        )  # fmt: skip
    return "", 204


@visits_bp.get("/admin/visits")
@require_admin
def report() -> Response:
    days = request.args.get("days", 30, type=int)
    return jsonify(visits.report(get_db(), max(1, min(days, 365))))
