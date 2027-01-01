"""Every API error is JSON shaped ``{"error": "...", "code": "..."}``.

``error`` is written for the person using the app. ``code`` is for the frontend.
"""

import logging
from typing import Any

from flask import Flask, jsonify, request
from flask.typing import ResponseReturnValue
from sqlalchemy.exc import OperationalError
from werkzeug.exceptions import HTTPException

log = logging.getLogger(__name__)


class ApiError(Exception):
    def __init__(self, status: int, message: str, code: str = "error") -> None:
        super().__init__(message)
        self.status, self.message, self.code = status, message, code


def json_body() -> dict[str, Any]:
    # Requiring a JSON content type also means another site cannot post a form here
    # with someone's cookie: cross-origin JSON needs a CORS preflight we never grant.
    data = request.get_json()
    if not isinstance(data, dict):
        raise ApiError(400, "Expected a JSON object.", "bad_request")
    return data


def init_app(app: Flask) -> None:
    @app.errorhandler(ApiError)
    def _api(e: ApiError) -> ResponseReturnValue:
        return jsonify({"error": e.message, "code": e.code}), e.status

    @app.errorhandler(HTTPException)
    def _http(e: HTTPException) -> ResponseReturnValue:
        if not request.path.startswith("/api/"):
            return e
        message = (
            "Too many requests. Wait a minute and try again." if e.code == 429 else e.description
        )
        return jsonify({"error": message, "code": f"http_{e.code}"}), e.code or 500

    @app.errorhandler(OperationalError)
    def _database(e: OperationalError) -> ResponseReturnValue:
        # Must never look like a 401: a database blip should not sign anyone out.
        log.error("database unavailable", exc_info=e)
        return (
            jsonify(
                {"error": "The server is briefly unavailable. Try again.", "code": "unavailable"}
            ),
            503,
        )

    @app.errorhandler(Exception)
    def _unexpected(e: Exception) -> ResponseReturnValue:
        log.exception("unhandled error on %s %s", request.method, request.path)
        return (
            jsonify({"error": "Something went wrong on our side. Try again.", "code": "internal"}),
            500,
        )
