import json
import logging
import time
import uuid
from typing import Any

from flask import Blueprint, Response, jsonify
from flask_limiter.util import get_remote_address

from db import get_db
from errors import ApiError, json_body
from models import ParseEvent
from parsing.service import ParseFailed, parse_with_ai
from ratelimit import limiter
from routes.workouts import clean_exercises
from services.sessions import current_user, require_user

log = logging.getLogger(__name__)
ai_bp = Blueprint("ai", __name__)

MAX_TEXT = 8000
MAX_CURRENT = 60_000
HISTORY_TURNS = 6


def _rate_key() -> str:
    user = current_user()
    return f"user:{user.id}" if user else f"ip:{get_remote_address()}"


def _session_id(raw: Any) -> uuid.UUID:
    try:
        return uuid.UUID(str(raw))
    except ValueError:
        return uuid.uuid4()


@ai_bp.post("/parse-workout")
@limiter.limit("20/minute;300/day", key_func=_rate_key)
def parse_workout() -> Response:
    """Text (and optionally the workout it changes) in, workout out."""
    user = require_user()
    data = json_body()
    text = data.get("text")
    if not isinstance(text, str) or not text.strip():
        raise ApiError(400, "Describe a workout first.", "text_required")
    if len(text) > MAX_TEXT:
        raise ApiError(400, f"That's too long. Keep it under {MAX_TEXT} characters.", "too_long")
    text = text.strip()
    current = clean_exercises(data["current_exercises"]) if data.get("current_exercises") else None
    if current and len(json.dumps(current)) > MAX_CURRENT:
        raise ApiError(400, "This workout is too big to edit with AI.", "too_long")
    current_name = str(data.get("current_name") or "")[:255]
    session_id = _session_id(data.get("session_id"))

    db = get_db()
    turns = (
        db.query(ParseEvent)
        .filter(ParseEvent.session_id == session_id, ParseEvent.user_id == user.id)
        .order_by(ParseEvent.turn_index)
        .all()
    )
    event = ParseEvent(
        session_id=session_id,
        turn_index=len(turns),
        is_modification=current is not None,
        user_id=user.id,
        prompt_text=text,
        input_exercises=current,
    )
    history = [str(t.prompt_text)[:500] for t in turns if t.success][-HISTORY_TURNS:]
    db.commit()  # hand the connection back while the model thinks

    started = time.monotonic()
    try:
        workout, model, retries = parse_with_ai(text, current, current_name, history)
    except ParseFailed as e:
        event.success, event.error_message = False, str(e)
        event.model, event.retry_count = "none", 0
        _record(event)
        raise ApiError(
            502, "Couldn't turn that into a workout. Try rewording it, or try again shortly.",
            "parse_failed",
        ) from e  # fmt: skip
    log.info("parse: %s in %.2fs, %d retries", model, time.monotonic() - started, retries)
    event.success, event.output_exercises = True, workout["exercises"]
    event.model, event.retry_count = model[:100], retries
    _record(event)
    return jsonify({**workout, "session_id": str(session_id)})


def _record(event: ParseEvent) -> None:
    """Keep the prompt for later tuning. Never let that fail the request."""
    db = get_db()
    try:
        db.add(event)
        db.commit()
    except Exception:
        log.exception("could not record parse event")
        db.rollback()
