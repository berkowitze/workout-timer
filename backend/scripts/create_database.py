"""Create the development database if it is missing. `make setup` runs this before migrating."""

import sys

from sqlalchemy import create_engine, make_url, text
from sqlalchemy.exc import OperationalError

from config import DATABASE_URL


def main() -> None:
    url = make_url(DATABASE_URL)
    host = str(url.query.get("host") or url.host or "localhost")
    # What follows migrates this database, which must not happen to production by accident.
    if host not in ("localhost", "127.0.0.1", "::1") and not host.startswith("/"):
        sys.exit(f"DATABASE_URL points at {host}. Setup only touches a database on this machine.")
    admin = create_engine(url.set(database="postgres"), isolation_level="AUTOCOMMIT")
    try:
        with admin.connect() as c:
            found = c.execute(
                text("SELECT 1 FROM pg_database WHERE datname = :n"), {"n": url.database}
            ).scalar()
            if not found:
                name = admin.dialect.identifier_preparer.quote(str(url.database))
                c.execute(text(f"CREATE DATABASE {name}"))
                print(f"Created database {url.database}")
    except OperationalError as e:
        sys.exit(f"Could not connect to Postgres. Is it running?\n{e.orig}")


if __name__ == "__main__":
    main()
