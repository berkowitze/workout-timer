import logging
from pathlib import Path
from typing import Any

from flask import Flask, Response, jsonify, request, send_from_directory
from flask.typing import ResponseReturnValue
from werkzeug.middleware.proxy_fix import ProxyFix

import config
import db
import errors
from ratelimit import limiter
from routes.admin import admin_bp
from routes.ai import ai_bp
from routes.attempts import attempts_bp
from routes.auth import auth_bp, oauth
from routes.client_errors import client_errors_bp
from routes.exercises import exercises_bp
from routes.visits import visits_bp
from routes.workouts import workouts_bp
from services import alerts, previews, sessions

FRONTEND_DIST = Path(__file__).parent.parent / "frontend" / "dist"


def create_app() -> Flask:
    logging.basicConfig(level=logging.INFO)
    alerts.init_app()
    # static_folder=None: Flask's own static route would answer deep links with a 404
    # before the single-page fallback below got a look in.
    app = Flask(__name__, static_folder=None)
    app.secret_key = config.SECRET_KEY
    app.config.update(MAX_CONTENT_LENGTH=1_000_000, SESSION_COOKIE_SAMESITE="Lax")
    # Railway terminates TLS in front of us. Without this every visitor shares the
    # proxy's address, and so shares one rate limit, and cookies are never Secure.
    app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1, x_host=1)  # type: ignore[method-assign]

    for module in (db, errors, sessions):
        module.init_app(app)
    limiter.init_app(app)
    oauth.init_app(app)
    for bp in (
        auth_bp, workouts_bp, ai_bp, attempts_bp, admin_bp, exercises_bp, client_errors_bp,
        visits_bp,
    ):  # fmt: skip
        app.register_blueprint(bp, url_prefix="/api")

    @app.get("/api/health")
    def health() -> dict[str, Any]:
        return {"status": "ok"}

    @app.route("/api/", defaults={"path": ""}, methods=["GET", "POST", "PATCH", "PUT", "DELETE"])
    @app.route("/api/<path:path>", methods=["GET", "POST", "PATCH", "PUT", "DELETE"])
    def unknown_api(path: str) -> ResponseReturnValue:
        return jsonify({"error": "Not found.", "code": "not_found"}), 404

    @app.get("/w/<workout_id>/preview.png")
    @limiter.limit("60/minute")
    def preview_image(workout_id: str) -> ResponseReturnValue:
        workout = previews.find_open(workout_id)
        if workout is None:
            return "Not found", 404
        response = Response(previews.draw(workout.name, workout.exercises), mimetype="image/png")
        # Short, so it does not long outlive the sharing.
        response.headers["Cache-Control"] = "public, max-age=3600"
        response.headers["X-Robots-Tag"] = "noindex"
        return response

    @app.get("/", defaults={"path": ""})
    @app.get("/<path:path>")
    def frontend(path: str) -> ResponseReturnValue:
        if not FRONTEND_DIST.exists():
            return jsonify({"error": "The frontend has not been built."}), 404
        if path and (FRONTEND_DIST / path).is_file():
            response = send_from_directory(FRONTEND_DIST, path)
            if path.startswith("assets/"):  # names contain a content hash
                response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
            return response
        if path.startswith("assets/"):
            return "Not found", 404
        html = (FRONTEND_DIST / "index.html").read_text(encoding="utf-8")
        root, listed = request.url_root.rstrip("/"), True
        if path.startswith("w/"):
            html, listed = previews.workout_page(html, path[2:].rstrip("/"), root)
        else:
            html = previews.site_page(html, root)
        response = Response(html, mimetype="text/html")
        if not listed:
            response.headers["X-Robots-Tag"] = "noindex"
        # Always revalidated, or a phone keeps running last month's build.
        response.headers["Cache-Control"] = "no-cache"
        response.add_etag()
        return response.make_conditional(request)

    return app


app = create_app()

if __name__ == "__main__":
    app.run(debug=True, port=5001)
