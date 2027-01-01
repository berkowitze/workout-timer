"""Password reset links

Revision ID: a91e5c7f2d34
Revises: f7b20d4a918c
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "a91e5c7f2d34"
down_revision: str | None = "f7b20d4a918c"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "password_resets",
        sa.Column("token_hash", sa.String(64), primary_key=True),
        sa.Column(
            "user_id", sa.UUID(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column("expires_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_password_resets_user_id", "password_resets", ["user_id"])


def downgrade() -> None:
    op.drop_table("password_resets")
