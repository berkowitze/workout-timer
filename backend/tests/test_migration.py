"""The migration has to carry real data over, so it is run on a database with some in it."""

import uuid
from pathlib import Path
from typing import Any

from sqlalchemy import create_engine, text

from scripts.seed_exercises import SEED_EXERCISES
from tests.conftest import _ADMIN_URL, TEST_DB

OLD = "a6ae33e9a0a4"


def test_upgrade_carries_existing_data_over(monkeypatch: Any) -> None:
    from alembic import command
    from alembic.config import Config

    name = f"{TEST_DB}_migration"
    url = _ADMIN_URL.rsplit("/", 1)[0] + f"/{name}"
    admin = create_engine(_ADMIN_URL, isolation_level="AUTOCOMMIT")
    with admin.connect() as c:
        c.execute(text(f"DROP DATABASE IF EXISTS {name} WITH (FORCE)"))
        c.execute(text(f"CREATE DATABASE {name}"))
    backend = Path(__file__).parent.parent
    config = Config(str(backend / "alembic.ini"))
    config.set_main_option("script_location", str(backend / "migrations"))
    config.config_file_name = None  # or alembic replaces this process's logging setup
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
    old_burpee = "Drop into a squat, kick back to a plank, push up, then jump up."
    with engine.begin() as c:
        for exercise, description in (("Burpees", old_burpee), ("Row", "Edited in admin")):
            c.execute(
                text(
                    "INSERT INTO exercises (id, name, aliases, description, needs_equipment) "
                    "VALUES (:i, :n, '[]', :d, false)"
                ),
                {"i": uuid.uuid4(), "n": exercise, "d": description},
            )
    command.upgrade(config, "head")
    with engine.connect() as c:
        described = dict(c.execute(text("SELECT name, description FROM exercises")).all())  # type: ignore[arg-type]
        owners = dict(c.execute(text("SELECT id, user_id FROM workouts")).all())  # type: ignore[arg-type]
    assert owners == {mine: me, shared: None}
    seeded = {e["name"]: e["description"] for e in SEED_EXERCISES}
    assert described == {"Burpees": seeded["Burpees"], "Row": "Edited in admin"}
    command.downgrade(config, OLD)
    engine.dispose()
    with admin.connect() as c:
        c.execute(text(f"DROP DATABASE {name} WITH (FORCE)"))
