"""Sharing by link, without being listed

Revision ID: f7b20d4a918c
Revises: e5a91c3d7b20
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "f7b20d4a918c"
down_revision: str | None = "e5a91c3d7b20"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # A new column rather than a new meaning for is_shared: the previous release lists
    # everything with is_shared set, so it must never be set on a link-only workout, even
    # if that release is running during a deploy or after a rollback.
    op.add_column(
        "workouts",
        sa.Column("link_shared", sa.Boolean(), nullable=False, server_default=sa.false()),
    )


def downgrade() -> None:
    op.drop_column("workouts", "link_shared")
