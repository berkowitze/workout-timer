import logging
import re
from typing import Any

import bcrypt
from authlib.integrations.base_client import OAuthError
from authlib.integrations.flask_client import OAuth
from flask import Blueprint, Response, jsonify, redirect, request, session, url_for
from flask.typing import ResponseReturnValue
from sqlalchemy.exc import IntegrityError

from config import FRONTEND_URL, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI
from db import get_db
from errors import ApiError, json_body
from models import User
from ratelimit import limiter
from services import password_reset
from services.account_deletion import delete_account
from services.sessions import current_user, end_all_sessions, require_user, sign_in, sign_out

log = logging.getLogger(__name__)
auth_bp = Blueprint("auth", __name__)

oauth = OAuth()
oauth.register(
    name="google",
    client_id=GOOGLE_CLIENT_ID,
    client_secret=GOOGLE_CLIENT_SECRET,
    server_metadata_url="https://accounts.google.com/.well-known/openid-configuration",
    client_kwargs={"scope": "openid email profile"},
)

MIN_PASSWORD = 8
MAX_PASSWORD_BYTES = 72  # bcrypt ignores anything past this
# Compared against when an email is unknown, so timing does not reveal who has an account.
_DUMMY_HASH = bcrypt.hashpw(b"unused", bcrypt.gensalt())


def _user_json(user: User) -> dict[str, Any]:
    return {"id": str(user.id), "email": user.email, "is_admin": bool(user.is_admin)}


def _credentials() -> tuple[str, str]:
    data = json_body()
    email, password = data.get("email"), data.get("password")
    if not isinstance(email, str) or not isinstance(password, str) or not email or not password:
        raise ApiError(400, "Enter your email and password.", "missing_fields")
    return email.strip().lower(), password


def _hash_new(password: str) -> str:
    if len(password) < MIN_PASSWORD:
        raise ApiError(400, f"Use at least {MIN_PASSWORD} characters.", "weak_password")
    if len(password.encode()) > MAX_PASSWORD_BYTES:
        raise ApiError(400, "That password is too long.", "weak_password")
    return bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()


@auth_bp.get("/auth/me")
def me() -> Response:
    """Always 200. "Nobody is signed in" is an answer, not an error."""
    user = current_user()
    response = jsonify({"user": _user_json(user) if user else None})
    response.headers["Cache-Control"] = "no-store"
    return response


@auth_bp.post("/auth/register")
@limiter.limit("10/minute")
def register() -> ResponseReturnValue:
    email, password = _credentials()
    if len(email) > 255 or not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
        raise ApiError(400, "That doesn't look like an email address.", "bad_email")
    db = get_db()
    user = User(email=email, password_hash=_hash_new(password))
    db.add(user)
    try:
        db.commit()
    except IntegrityError as e:
        db.rollback()
        raise ApiError(409, "You already have an account. Sign in instead.", "email_taken") from e
    sign_in(user)
    return jsonify({"user": _user_json(user)}), 201


@auth_bp.post("/auth/login")
@limiter.limit("10/minute")
def login() -> Response:
    email, password = _credentials()
    user = get_db().query(User).filter(User.email == email).first()
    stored = user.password_hash.encode() if user and user.password_hash else _DUMMY_HASH
    ok = bcrypt.checkpw(password.encode()[:MAX_PASSWORD_BYTES], stored)
    if not ok or not user or not user.password_hash:
        raise ApiError(
            401,
            "That email and password don't match. If you signed up with Google, use that button.",
            "bad_credentials",
        )
    sign_in(user)
    return jsonify({"user": _user_json(user)})


@auth_bp.post("/auth/password/forgot")
@limiter.limit("5/minute;20/hour")
def forgot_password() -> ResponseReturnValue:
    """Always the same answer, so it does not reveal who has an account."""
    email = json_body().get("email")
    if not isinstance(email, str) or not email.strip():
        raise ApiError(400, "Enter your email.", "missing_fields")
    if not password_reset.is_available():
        raise ApiError(503, "Password reset isn't available right now.", "reset_unavailable")
    password_reset.request(email.strip().lower())
    return "", 204


@auth_bp.post("/auth/password/reset")
@limiter.limit("10/minute")
def reset_password() -> Response:
    data = json_body()
    token, password = data.get("token"), data.get("password")
    if not isinstance(token, str) or not isinstance(password, str):
        raise ApiError(400, "Enter a new password.", "missing_fields")
    hashed = _hash_new(password)  # before the link is used up, so a bad one can be retried
    user = password_reset.redeem(get_db(), token)
    if user is None:
        raise ApiError(
            400, "This link has expired or was already used. Ask for a new one.", "bad_link"
        )
    user.password_hash = hashed
    end_all_sessions(user.id)  # whoever else was signed in may be why it is being changed
    sign_in(user)
    return jsonify({"user": _user_json(user)})


@auth_bp.post("/auth/logout")
def logout() -> ResponseReturnValue:
    sign_out()
    return "", 204


@auth_bp.post("/auth/delete-account")
@limiter.limit("10/minute")
def delete_my_account() -> ResponseReturnValue:
    """Typing the address confirms it. A password would not do: Google accounts have none."""
    user = require_user()
    typed = json_body().get("email")
    if not isinstance(typed, str) or typed.strip().lower() != user.email:
        raise ApiError(400, "That isn't this account's email address.", "email_mismatch")
    delete_account(get_db(), user)
    sign_out()
    return "", 204


def _safe_path(path: str | None) -> str:
    """Only ever return to a path on this site."""
    if path and re.fullmatch(r"/(?![/\\])[^\\\s]*", path):
        return path
    return "/"


@auth_bp.get("/auth/google/login")
def google_login() -> Any:
    session["next"] = _safe_path(request.args.get("next"))
    callback = GOOGLE_REDIRECT_URI or url_for("auth.google_callback", _external=True)
    return oauth.google.authorize_redirect(callback)


@auth_bp.get("/auth/google/callback")
def google_callback() -> Any:
    target = FRONTEND_URL + _safe_path(session.pop("next", None))
    failed = f"{FRONTEND_URL}/login?error=google"
    try:
        token = oauth.google.authorize_access_token()
    except OAuthError as e:  # cancelled, or the state cookie expired
        log.warning("google sign-in failed: %s", e)
        return redirect(failed)

    info = token.get("userinfo") or oauth.google.userinfo()
    google_id, email = info["sub"], (info.get("email") or "").strip().lower()
    db = get_db()
    user = db.query(User).filter(User.google_id == google_id).first()
    if user is None:
        if not email or not info.get("email_verified"):
            return redirect(failed)
        user = db.query(User).filter(User.email == email).first()
        if user is None:
            user = User(email=email, google_id=google_id)
            db.add(user)
        else:
            # Passwords here were never proven to belong to the owner of the address,
            # so someone could have registered it first and waited. Google has now
            # proven ownership: drop the password and whoever was using it.
            user.google_id = google_id
            user.password_hash = None
            end_all_sessions(user.id)
        db.commit()
    sign_in(user)
    return redirect(target)
