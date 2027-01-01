"""Sign-in state.

The browser holds an HttpOnly cookie with a random token; the server holds its hash.
Every visit pushes the expiry back, so people stay signed in for as long as they keep
using the app, and signing out really does end the session.
"""

import hashlib
import secrets
import uuid
from datetime import datetime, timedelta
from functools import wraps
from typing import Any

from flask import Flask, Response, g, request

from db import get_db
from errors import ApiError
from models import AuthSession, User

COOKIE = "countdown_session"
LIFETIME = timedelta(days=180)
# Writing on every request would be wasteful; once a day keeps the expiry moving.
REFRESH_AFTER = timedelta(days=1)


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _set_cookie(response: Response, token: str) -> None:
    response.set_cookie(
        COOKIE,
        token,
        max_age=int(LIFETIME.total_seconds()),
        httponly=True,
        secure=request.is_secure,
        samesite="Lax",
        path="/",
    )


def sign_in(user: User) -> None:
    db = get_db()
    now = datetime.utcnow()
    db.query(AuthSession).filter(
        AuthSession.user_id == user.id, AuthSession.expires_at < now
    ).delete()
    token = secrets.token_urlsafe(32)
    db.add(AuthSession(token_hash=_hash(token), user_id=user.id, expires_at=now + LIFETIME))
    db.commit()
    g.user = user
    g.session_cookie = token


def sign_out() -> None:
    token = request.cookies.get(COOKIE)
    if token:
        db = get_db()
        db.query(AuthSession).filter(AuthSession.token_hash == _hash(token)).delete()
        db.commit()
    g.user = None
    g.session_cookie = None


def end_all_sessions(user_id: uuid.UUID) -> None:
    get_db().query(AuthSession).filter(AuthSession.user_id == user_id).delete()


def current_user() -> User | None:
    if "user" in g:
        return g.user  # type: ignore[no-any-return]
    g.user = None
    token = request.cookies.get(COOKIE)
    if not token:
        return None
    db = get_db()
    now = datetime.utcnow()
    row = (
        db.query(AuthSession, User)
        .join(User, User.id == AuthSession.user_id)
        .filter(AuthSession.token_hash == _hash(token), AuthSession.expires_at > now)
        .first()
    )
    if row is None:
        return None
    session, user = row
    if now - session.last_seen_at > REFRESH_AFTER:
        session.last_seen_at = now
        session.expires_at = now + LIFETIME
        db.commit()
        g.session_cookie = token
    g.user = user
    return user  # type: ignore[no-any-return]


def require_user() -> User:
    user = current_user()
    if user is None:
        raise ApiError(401, "Sign in to do that.", "signed_out")
    return user


def require_auth(f: Any) -> Any:
    @wraps(f)
    def decorated(*args: Any, **kwargs: Any) -> Any:
        require_user()
        return f(*args, **kwargs)

    return decorated


def require_admin(f: Any) -> Any:
    """The actual boundary for /api/admin. The frontend's check is only cosmetic."""

    @wraps(f)
    def decorated(*args: Any, **kwargs: Any) -> Any:
        if not require_user().is_admin:
            raise ApiError(403, "Admins only.", "forbidden")
        return f(*args, **kwargs)

    return decorated


def init_app(app: Flask) -> None:
    @app.after_request
    def _write_cookie(response: Response) -> Response:
        if "session_cookie" in g:
            if g.session_cookie:
                _set_cookie(response, g.session_cookie)
            else:
                response.delete_cookie(COOKIE, path="/")
        return response
