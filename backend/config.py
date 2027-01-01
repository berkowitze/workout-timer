"""Settings, read once from the environment."""

import hashlib
import os
import re

from dotenv import load_dotenv

load_dotenv()


def database_url() -> str:
    url = os.getenv("DATABASE_URL", "postgresql://localhost:5432/workout_timer")
    # Railway hands out postgres://, which SQLAlchemy rejects. The driver is named
    # because SQLAlchemy 2.1 otherwise picks psycopg 3, and we install psycopg2.
    return re.sub(r"^postgres(ql)?://", "postgresql+psycopg2://", url)


def _flask_secret() -> str:
    """Signs the short-lived cookie that carries OAuth state.

    It only has to be secret and identical across workers, so without an explicit
    value it is derived from one that already is, never from a constant in the repo.
    Sign-in itself does not depend on it: sessions live in the database.
    """
    explicit = os.getenv("SECRET_KEY") or os.getenv("JWT_SECRET_KEY")
    if explicit:
        return explicit
    seed = os.getenv("GOOGLE_CLIENT_SECRET") or database_url()
    return hashlib.sha256(f"countdown-flask-secret:{seed}".encode()).hexdigest()


DATABASE_URL = database_url()
SECRET_KEY = _flask_secret()

# Only set for local development, where Vite serves the frontend on another port.
FRONTEND_URL = os.getenv("FRONTEND_URL", "").rstrip("/")
GOOGLE_REDIRECT_URI = os.getenv("GOOGLE_REDIRECT_URI")
GOOGLE_CLIENT_ID = os.getenv("GOOGLE_CLIENT_ID")
GOOGLE_CLIENT_SECRET = os.getenv("GOOGLE_CLIENT_SECRET")


def _limit(name: str, default: float) -> float:
    return max(0.0, float(os.getenv(name) or default))


# What the AI may cost, and who may use it how often. See services/ai_budget.py.
# Days are UTC. A budget of 0 switches the AI off.
AI_DAILY_BUDGET = int(_limit("AI_DAILY_BUDGET_USD", 5) * 1_000_000)  # millionths of a dollar
AI_USER_DAILY = int(_limit("AI_USER_DAILY", 100))
AI_GUEST_TRIES = int(_limit("AI_GUEST_TRIES", 3))  # in total, not per day
AI_GUEST_IP_DAILY = int(_limit("AI_GUEST_IP_DAILY", 15))

# Email. Without a key nothing is sent: password reset says so, and alerts are only logged.
RESEND_API_KEY = os.getenv("RESEND_API_KEY", "")
# Resend's shared test address only reaches the Resend account's own inbox. Reaching
# anyone else takes an address on a domain verified there.
MAIL_FROM = os.getenv("MAIL_FROM") or "Countdown <onboarding@resend.dev>"
ALERT_EMAIL = os.getenv("ALERT_EMAIL", "")


def _site_url() -> str:
    """Where links in emails point."""
    domain = os.getenv("RAILWAY_PUBLIC_DOMAIN")  # set by Railway itself
    url = os.getenv("SITE_URL") or FRONTEND_URL or (f"https://{domain}" if domain else "")
    return url.rstrip("/")


SITE_URL = _site_url()
