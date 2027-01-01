"""Visits, for seeing where people come from and whether they return

Revision ID: b3d08c64e1a7
Revises: a91e5c7f2d34
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "b3d08c64e1a7"
down_revision: str | None = "a91e5c7f2d34"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "visits",
        sa.Column("id", sa.UUID(), primary_key=True),
        sa.Column(
            "user_id", sa.UUID(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=True
        ),
        sa.Column("anonymous_id", sa.String(255), nullable=True),
        sa.Column("source", sa.String(60), nullable=False),
        sa.Column(
            "workout_id",
            sa.UUID(),
            sa.ForeignKey("workouts.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("created_at", sa.DateTime(), nullable=False),
    )
    for column in ("user_id", "anonymous_id", "workout_id", "created_at"):
        op.create_index(f"ix_visits_{column}", "visits", [column])


def downgrade() -> None:
    op.drop_table("visits")
