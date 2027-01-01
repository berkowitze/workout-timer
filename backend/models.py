import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import BigInteger, Boolean, DateTime, ForeignKey, Integer, String, Text, false
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    pass


class Workout(Base):
    __tablename__ = "workouts"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    exercises: Mapped[Any] = mapped_column(JSONB, nullable=False)
    # Null for rows from before workouts had owners, and for guests' runs.
    user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id"), nullable=True, index=True
    )
    # True when it belongs in the owner's library. False for the snapshot kept behind
    # a one-off run so its attempt has something to point at.
    is_saved: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    # Use visibility rather than these two. is_shared: listed in the community library and
    # openable by anyone. link_shared: openable by anyone who has the link, listed nowhere.
    is_shared: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    link_shared: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=false()
    )
    created_at: Mapped[datetime | None] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime | None] = mapped_column(
        DateTime, default=datetime.utcnow, onupdate=datetime.utcnow
    )
    # Deleting hides the workout but keeps the row, because past attempts refer to it.
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    @property
    def visibility(self) -> str:
        return "public" if self.is_shared else "link" if self.link_shared else "private"

    @visibility.setter
    def visibility(self, value: str) -> None:
        self.is_shared = value == "public"
        self.link_shared = value == "link"

    @property
    def is_open(self) -> bool:
        """Whether someone other than the owner may see it, given its id."""
        return self.deleted_at is None and self.visibility != "private"

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": str(self.id),
            "name": self.name,
            "exercises": self.exercises,
            "visibility": self.visibility,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }


class User(Base):
    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False, index=True)
    password_hash: Mapped[str | None] = mapped_column(
        String(255), nullable=True
    )  # null for Google-only users
    google_id: Mapped[str | None] = mapped_column(
        String(255), unique=True, nullable=True, index=True
    )
    is_admin: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime | None] = mapped_column(DateTime, default=datetime.utcnow)


class AuthSession(Base):
    """One signed-in browser. The cookie holds a random token; only its hash is stored."""

    __tablename__ = "auth_sessions"

    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=datetime.utcnow)
    last_seen_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, default=datetime.utcnow
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)


class PasswordReset(Base):
    """An emailed link that has not been used yet. Only the hash of its token is stored."""

    __tablename__ = "password_resets"

    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)


class WorkoutAttempt(Base):
    __tablename__ = "workout_attempts"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    workout_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("workouts.id"), nullable=False, index=True
    )
    # Nullable: set from a valid JWT when present, else null for a guest attempt.
    user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id"), nullable=True, index=True
    )
    # Client-generated UUID identifying a returning guest, sent only when there's no user_id.
    anonymous_id: Mapped[str | None] = mapped_column(String(255), nullable=True, index=True)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="started")
    total_exercises: Mapped[int] = mapped_column(Integer, nullable=False)
    numeric_exercise_count: Mapped[int] = mapped_column(Integer, nullable=False)
    exercises_completed: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    # Null whenever the workout has any rep-based exercise (no fixed expected length).
    expected_duration_seconds: Mapped[int | None] = mapped_column(Integer, nullable=True)
    duration_seconds: Mapped[int | None] = mapped_column(Integer, nullable=True)
    started_at: Mapped[datetime | None] = mapped_column(DateTime, default=datetime.utcnow)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    updated_at: Mapped[datetime | None] = mapped_column(
        DateTime, default=datetime.utcnow, onupdate=datetime.utcnow
    )

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": str(self.id),
            "workout_id": str(self.workout_id),
            "user_id": str(self.user_id) if self.user_id else None,
            "anonymous_id": self.anonymous_id,
            "status": self.status,
            "total_exercises": self.total_exercises,
            "numeric_exercise_count": self.numeric_exercise_count,
            "exercises_completed": self.exercises_completed,
            "expected_duration_seconds": self.expected_duration_seconds,
            "duration_seconds": self.duration_seconds,
            "started_at": self.started_at.isoformat() if self.started_at else None,
            "completed_at": self.completed_at.isoformat() if self.completed_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }


class ParseEvent(Base):
    """Log of every prompt -> workout parse/modification call, for later analytics
    (e.g. spotting recurring misparses or feeding prompt-tuning). session_id groups
    a fresh parse with any follow-up modification calls made against its result;
    turn_index orders turns within that session."""

    __tablename__ = "parse_events"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    session_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False, index=True)
    turn_index: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    is_modification: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    # A guest has anonymous_id instead, until they sign in and it is claimed.
    user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id"), nullable=True, index=True
    )
    anonymous_id: Mapped[str | None] = mapped_column(String(255), nullable=True, index=True)
    prompt_text: Mapped[str] = mapped_column(Text, nullable=False)
    # Exercises sent as context for a modification call; null for a fresh parse.
    input_exercises: Mapped[Any] = mapped_column(JSONB, nullable=True)
    # Null if the call failed after exhausting retries.
    output_exercises: Mapped[Any] = mapped_column(JSONB, nullable=True)
    success: Mapped[bool] = mapped_column(Boolean, nullable=False)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    model: Mapped[str] = mapped_column(String(100), nullable=False)
    retry_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    created_at: Mapped[datetime | None] = mapped_column(
        DateTime, default=datetime.utcnow, index=True
    )


class Visit(Base):
    """Someone arriving at the site, at most once a day for each way they came.
    Only services/visits.py reads and writes these."""

    __tablename__ = "visits"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    # A guest has anonymous_id instead, until they sign in and it is claimed.
    user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True
    )
    anonymous_id: Mapped[str | None] = mapped_column(String(255), nullable=True, index=True)
    source: Mapped[str] = mapped_column(String(60), nullable=False)
    # Set when they arrived on someone else's shared workout.
    workout_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("workouts.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, index=True)


class AiUsage(Base):
    """Running counts behind the AI limits. Only services/ai_budget.py writes here.

    scope is "total", "guests", "model:<spec>", "user:<id>", "guest:<id>", or a hashed
    address. period is a UTC date, or "all" for counts that never reset."""

    __tablename__ = "ai_usage"

    scope: Mapped[str] = mapped_column(String(100), primary_key=True)
    period: Mapped[str] = mapped_column(String(10), primary_key=True)
    requests: Mapped[int] = mapped_column(Integer, nullable=False)
    cost_micros: Mapped[int] = mapped_column(BigInteger, nullable=False)


class Exercise(Base):
    """A canonical exercise in the admin-managed library, matched against free-text
    exercise names typed/parsed into workouts. See plans/02-exercise-library-matching.md."""

    __tablename__ = "exercises"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    aliases: Mapped[Any] = mapped_column(JSONB, nullable=False, default=list)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    video_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    needs_equipment: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    # Embedding of "name + aliases" (OpenAI text-embedding-3-small), recomputed
    # whenever name/aliases change. Brute-force cosine-compared in Python at
    # match time rather than a pgvector column - see the matching plan doc.
    embedding: Mapped[Any] = mapped_column(JSONB, nullable=True)
    created_at: Mapped[datetime | None] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime | None] = mapped_column(
        DateTime, default=datetime.utcnow, onupdate=datetime.utcnow
    )

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": str(self.id),
            "name": self.name,
            "aliases": self.aliases,
            "description": self.description,
            "video_url": self.video_url,
            "needs_equipment": self.needs_equipment,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }


class UnmatchedExerciseTerm(Base):
    """A normalized exercise name that failed to match the library, so admins have
    a queue of real-world gaps to alias or add rather than a one-time seed."""

    __tablename__ = "unmatched_exercise_terms"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    raw_name: Mapped[str] = mapped_column(String(255), nullable=False, unique=True, index=True)
    seen_count: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    last_seen_at: Mapped[datetime | None] = mapped_column(
        DateTime, default=datetime.utcnow, onupdate=datetime.utcnow
    )
    resolved: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": str(self.id),
            "raw_name": self.raw_name,
            "seen_count": self.seen_count,
            "last_seen_at": self.last_seen_at.isoformat() if self.last_seen_at else None,
            "resolved": self.resolved,
        }
