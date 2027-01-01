"""The migration has to carry real data over, so it is run on a database with some in it."""

import uuid
from pathlib import Path
from typing import Any

from sqlalchemy import create_engine, text

from tests.conftest import _ADMIN_URL

OLD = "a6ae33e9a0a4"


def test_upgrade_gives_private_workouts_to_whoever_ran_them(monkeypatch: Any) -> None:
    from alembic import command
    from alembic.config import Config

    name = "workout_timer_migration_test"
    url = _ADMIN_URL.rsplit("/", 1)[0] + f"/{name}"
    admin = create_engine(_ADMIN_URL, isolation_level="AUTOCOMMIT")
    with admin.connect() as c:
        c.execute(text(f"DROP DATABASE IF EXISTS {name} WITH (FORCE)"))
        c.execute(text(f"CREATE DATABASE {name}"))
    backend = Path(__file__).parent.parent
    config = Config(str(backend / "alembic.ini"))
    config.set_main_option("script_location", str(backend / "migrations"))
    import config as app_config

    monkeypatch.setattr(app_config, "DATABASE_URL", url)
    monkeypatch.setenv("DATABASE_URL", url)
    command.upgrade(config, OLD)
    engine = create_engine(url)
    with engine.connect() as c:
        assert c.execute(text("SELECT version_num FROM alembic_version")).scalar() == OLD
    me, mine, shared = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    with engine.begin() as c:
        c.execute(text("INSERT INTO users (id, email) VALUES (:i, 'a@example.com')"), {"i": me})
        for w, is_shared in ((mine, False), (shared, True)):
            c.execute(
                text(
                    "INSERT INTO workouts (id, name, exercises, is_shared) VALUES (:i, 'w', '[]', :s)"
                ),
                {"i": w, "s": is_shared},
            )
            c.execute(
                text(
                    "INSERT INTO workout_attempts (id, workout_id, user_id, total_exercises, "
                    "numeric_exercise_count, exercises_completed, status) "
                    "VALUES (:i, :w, :u, 1, 0, 0, 'started')"
                ),
                {"i": uuid.uuid4(), "w": w, "u": me},
            )
    command.upgrade(config, "head")
    with engine.connect() as c:
        owners = dict(c.execute(text("SELECT id, user_id FROM workouts")).all())  # type: ignore[arg-type]
    assert owners == {mine: me, shared: None}
    command.downgrade(config, OLD)
    engine.dispose()
    with admin.connect() as c:
        c.execute(text(f"DROP DATABASE {name} WITH (FORCE)"))
