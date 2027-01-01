"""Letting someone back in who can prove they receive the account's email."""

import hashlib
import logging
import secrets
from datetime import datetime, timedelta

from sqlalchemy.orm import Session

import config
from db import SessionLocal
from models import PasswordReset, User
from services import mail

log = logging.getLogger(__name__)

LIFETIME = timedelta(hours=1)
MAX_PER_HOUR = 3  # per account, so this cannot be used to flood someone's inbox


def is_available() -> bool:
    return mail.is_configured() and bool(config.MAIL_FROM and config.SITE_URL)


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def request(email: str) -> None:
    """Returns at once, and the same way whether or not the account exists."""
    mail.in_background(lambda: _send_link(email))


def _send_link(email: str) -> None:
    try:
        now = datetime.utcnow()
        with SessionLocal.begin() as db:
            db.query(PasswordReset).filter(PasswordReset.expires_at < now).delete()
            # Locked, so that several requests at once cannot all find room.
            user = db.query(User).filter(User.email == email).with_for_update().first()
            if user is None:
                return
            if db.query(PasswordReset).filter_by(user_id=user.id).count() >= MAX_PER_HOUR:
                return
            token = secrets.token_urlsafe(32)
            db.add(
                PasswordReset(token_hash=_hash(token), user_id=user.id, expires_at=now + LIFETIME)
            )
        # The address is from our settings, never the request: someone could ask for a
        # reset with a forged Host header and have the link point at their own site. The
        # token follows a #, which browsers keep to themselves, so it is in no server log.
        sent = mail.send(
            email,
            "Set a new Countdown password",
            "Someone asked to set a new password for your Countdown account. "
            "If it was you, open this link within an hour:\n\n"
            f"{config.SITE_URL}/reset-password#{token}\n\n"
            "If it wasn't you, ignore this email. Your password hasn't changed.",
        )
        if not sent:
            log.error("a password reset email could not be sent")
    except Exception:
        log.exception("password reset request failed")


def redeem(db: Session, token: str) -> User | None:
    """The account a link belongs to. Uses up every link that account has, if committed."""
    found = (
        db.query(PasswordReset)
        .filter(
            PasswordReset.token_hash == _hash(token),
            PasswordReset.expires_at > datetime.utcnow(),
        )
        .with_for_update()
        .first()
    )
    if found is None:
        return None
    user = db.get(User, found.user_id)
    db.query(PasswordReset).filter_by(user_id=found.user_id).delete()
    return user
