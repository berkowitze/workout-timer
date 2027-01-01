from flask import Blueprint, request
from flask.typing import ResponseReturnValue

from errors import json_body
from ratelimit import limiter
from services import alerts

client_errors_bp = Blueprint("client_errors", __name__)


@client_errors_bp.post("/client-errors")
@limiter.limit("5/minute;30/hour")
def report() -> ResponseReturnValue:
    """A crash in someone's browser. Open to everyone, so nothing in it is trusted."""
    data = json_body()

    def field(key: str, limit: int) -> str:
        value = data.get(key)
        return value[:limit] if isinstance(value, str) else ""

    message = " ".join(field("message", 300).split())
    if message:
        alerts.browser_crash(
            message, field("stack", 5000), field("page", 200), (request.user_agent.string)[:300]
        )
    return "", 204
