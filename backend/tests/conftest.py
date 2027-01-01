"""Tests run against a real Postgres database, created on demand and wiped per test."""

import hashlib
import os
import uuid
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any

import bcrypt
import pytest
from sqlalchemy import create_engine, text

# Named after this checkout's path, so worktrees can run their tests at the same time.
_CHECKOUT = hashlib.sha256(str(Path(__file__).resolve()).encode()).hexdigest()[:8]
TEST_DB = os.getenv("TEST_DB") or f"workout_timer_test_{_CHECKOUT}"
_ADMIN_URL = os.getenv("TEST_ADMIN_URL", "postgresql+psycopg2://localhost:5432/postgres")
os.environ["DATABASE_URL"] = _ADMIN_URL.rsplit("/", 1)[0] + f"/{TEST_DB}"
os.environ["FRONTEND_URL"] = ""
os.environ.pop("GOOGLE_REDIRECT_URI", None)
# Nothing here may reach a real provider. load_dotenv does not override these.
for key in ("OPENAI_API_KEY", "ANTHROPIC_API_KEY", "GROQ_API_KEY", "CEREBRAS_API_KEY"):
    os.environ[key] = "test"
os.environ["GOOGLE_CLIENT_ID"] = os.environ["GOOGLE_CLIENT_SECRET"] = "test"
os.environ["GOOGLE_REDIRECT_URI"] = ""
os.environ["RESEND_API_KEY"] = os.environ["ALERT_EMAIL"] = os.environ["MAIL_FROM"] = ""

# Real hashing is slow on purpose, which only wastes time here.
_gensalt = bcrypt.gensalt
bcrypt.gensalt = lambda rounds=4, prefix=b"2b": _gensalt(4, prefix)


@pytest.fixture(scope="session", autouse=True)
def _database() -> Iterator[None]:
    admin = create_engine(_ADMIN_URL, isolation_level="AUTOCOMMIT")
    with admin.connect() as c:
        c.execute(text(f"DROP DATABASE IF EXISTS {TEST_DB} WITH (FORCE)"))
        c.execute(text(f"CREATE DATABASE {TEST_DB}"))
    from alembic import command
    from alembic.config import Config

    backend = Path(__file__).parent.parent
    config = Config(str(backend / "alembic.ini"))
    config.set_main_option("script_location", str(backend / "migrations"))
    config.config_file_name = None  # or alembic replaces this process's logging setup
    command.upgrade(config, "head")
    yield
    from db import engine

    engine.dispose()
    with admin.connect() as c:
        c.execute(text(f"DROP DATABASE {TEST_DB} WITH (FORCE)"))


@pytest.fixture(autouse=True)
def _clean(_database: None) -> Iterator[None]:
    from db import engine
    from models import Base
    from ratelimit import limiter
    from services import alerts

    yield
    limiter.reset()
    alerts.reset()
    with engine.begin() as c:
        c.execute(text("TRUNCATE " + ", ".join(Base.metadata.tables) + " CASCADE"))


@pytest.fixture()
def app() -> Any:
    from app import app as flask_app

    flask_app.config["TESTING"] = False  # exercise the real error handlers
    return flask_app


@pytest.fixture()
def client(app: Any) -> Any:
    return app.test_client()


@pytest.fixture()
def signed_in(app: Any) -> Callable[..., Any]:
    """signed_in() -> a new client with its own account; signed_in(admin=True) for an admin."""

    def make(email: str | None = None, admin: bool = False) -> Any:
        c = app.test_client()
        email = email or f"{uuid.uuid4().hex[:8]}@example.com"
        r = c.post("/api/auth/register", json={"email": email, "password": "correct horse"})
        assert r.status_code == 201, r.json
        if admin:
            from db import engine

            with engine.begin() as conn:
                conn.execute(
                    text("UPDATE users SET is_admin = true WHERE email = :e"), {"e": email}
                )
        return c

    return make


WORKOUT = [
    {
        "type": "loop",
        "rounds": 3,
        "exercises": [
            {"type": "numeric", "name": "air squats", "count": 20},
            {"type": "timed", "name": "plank", "duration": 45},
            {"type": "rest", "duration": 60},
        ],
    }
]
