"""One engine for the whole app, and one session per request."""

from flask import Flask, g
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from config import DATABASE_URL

# pre_ping + recycle: Railway drops idle connections. hide_parameters: what people typed
# stays out of the logs.
engine = create_engine(DATABASE_URL, pool_pre_ping=True, pool_recycle=300, hide_parameters=True)
SessionLocal = sessionmaker(bind=engine, autoflush=False)


def get_db() -> Session:
    """The request's session. Closed (rolling back anything uncommitted) at the end."""
    if "db" not in g:
        g.db = SessionLocal()
    return g.db  # type: ignore[no-any-return]


def init_app(app: Flask) -> None:
    @app.teardown_appcontext
    def _close(_: BaseException | None) -> None:
        db = g.pop("db", None)
        if db is not None:
            db.close()
