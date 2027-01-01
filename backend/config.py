"""Settings, read once from the environment."""

import hashlib
import os

from dotenv import load_dotenv

load_dotenv()


def _database_url() -> str:
    url = os.getenv("DATABASE_URL", "postgresql://localhost:5432/workout_timer")
    # Railway hands out postgres://, SQLAlchemy 2 wants postgresql://
    return url.replace("postgres://", "postgresql://", 1)


def _flask_secret() -> str:
    """Signs the short-lived cookie that carries OAuth state.

    It only has to be secret and identical across workers, so without an explicit
    value it is derived from one that already is, never from a constant in the repo.
    Sign-in itself does not depend on it: sessions live in the database.
    """
    explicit = os.getenv("SECRET_KEY") or os.getenv("JWT_SECRET_KEY")
    if explicit:
        return explicit
    seed = os.getenv("GOOGLE_CLIENT_SECRET") or _database_url()
    return hashlib.sha256(f"countdown-flask-secret:{seed}".encode()).hexdigest()


DATABASE_URL = _database_url()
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
