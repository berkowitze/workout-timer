"""server-side sessions, workout ownership

Revision ID: c41d7e0b92f3
Revises: a6ae33e9a0a4

Additive only: every existing row stays valid and the previous release of the app
can run against this schema.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "c41d7e0b92f3"
down_revision: str | None = "a6ae33e9a0a4"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "auth_sessions",
        sa.Column("token_hash", sa.String(64), primary_key=True),
        sa.Column(
            "user_id", sa.UUID(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("last_seen_at", sa.DateTime(), nullable=False),
        sa.Column("expires_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_auth_sessions_user_id", "auth_sessions", ["user_id"])

    op.add_column(
        "workouts", sa.Column("user_id", sa.UUID(), sa.ForeignKey("users.id"), nullable=True)
    )
    op.create_index("ix_workouts_user_id", "workouts", ["user_id"])
    # The defaults stay so the previous release can still insert during a deploy.
    op.add_column(
        "workouts", sa.Column("is_saved", sa.Boolean(), nullable=False, server_default=sa.false())
    )
    op.add_column("workouts", sa.Column("updated_at", sa.DateTime(), nullable=True))
    op.add_column("workouts", sa.Column("deleted_at", sa.DateTime(), nullable=True))

    # Workouts run by exactly one signed-in person and never shared were theirs.
    # Shared ones are left without an owner: the old app never recorded who made them.
    op.execute(
        """
        UPDATE workouts w SET user_id = a.user_id
        FROM (
            SELECT workout_id, min(user_id::text)::uuid AS user_id
            FROM workout_attempts
            GROUP BY workout_id
            HAVING count(*) = count(user_id) AND count(DISTINCT user_id) = 1
        ) a
        WHERE a.workout_id = w.id AND NOT w.is_shared
        """
    )
    op.execute("UPDATE workouts SET updated_at = created_at")


def downgrade() -> None:
    op.drop_column("workouts", "deleted_at")
    op.drop_column("workouts", "updated_at")
    op.drop_column("workouts", "is_saved")
    op.drop_index("ix_workouts_user_id", table_name="workouts")
    op.drop_column("workouts", "user_id")
    op.drop_index("ix_auth_sessions_user_id", table_name="auth_sessions")
    op.drop_table("auth_sessions")
