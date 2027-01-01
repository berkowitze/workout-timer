"""Correct the burpee and row descriptions

Revision ID: a91e6c2f5d38
Revises: f7b20d4a918c
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "a91e6c2f5d38"
down_revision: str | None = "f7b20d4a918c"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# (name, old, new). The seed script skips exercises that already exist.
CHANGES = [
    (
        "Burpees",
        "Drop into a squat, kick back to a plank, push up, then jump up.",
        "Drop down and do a push-up, then get back up and jump.",
    ),
    (
        "Row",
        "Rowing machine intervals, measured by distance.",
        "Push back with your legs, lean back slightly, then pull the handle to your ribs. "
        "Straighten your arms, lean forward and bend your knees to return.",
    ),
]


def _replace(name: str, before: str, after: str) -> None:
    # Matching on the old text leaves anything edited in admin alone.
    op.get_bind().execute(
        sa.text(
            "UPDATE exercises SET description = :after WHERE name = :name AND description = :before"
        ),
        {"name": name, "before": before, "after": after},
    )


def upgrade() -> None:
    for name, old, new in CHANGES:
        _replace(name, old, new)


def downgrade() -> None:
    for name, old, new in CHANGES:
        _replace(name, new, old)
