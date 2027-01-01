"""AI usage counters

Revision ID: e5a91c3d7b20
Revises: c41d7e0b92f3
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "e5a91c3d7b20"
down_revision: str | None = "c41d7e0b92f3"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "ai_usage",
        sa.Column("scope", sa.String(100), primary_key=True),
        sa.Column("period", sa.String(10), primary_key=True),
        sa.Column("requests", sa.Integer(), nullable=False),
        sa.Column("cost_micros", sa.BigInteger(), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("ai_usage")
