"""Removing a person and everything kept about them. There is no undo."""

from sqlalchemy import exists, or_, select
from sqlalchemy.orm import Session

from models import AiUsage, ParseEvent, User, Workout, WorkoutAttempt


def delete_account(db: Session, user: User) -> None:
    """Sessions, visits and password reset links go with the user row, by cascade."""
    # Includes copies made for runs from before they signed in, which have no owner.
    ran = list(
        db.scalars(
            select(WorkoutAttempt.workout_id).where(WorkoutAttempt.user_id == user.id).distinct()
        )
    )
    for table in (WorkoutAttempt, ParseEvent):
        db.query(table).filter(table.user_id == user.id).delete(synchronize_session=False)
    db.query(AiUsage).filter(AiUsage.scope == f"user:{user.id}").delete(synchronize_session=False)

    still_in_a_history = exists().where(WorkoutAttempt.workout_id == Workout.id)
    nobodys_copy = (
        Workout.id.in_(ran)
        & Workout.user_id.is_(None)
        & ~or_(Workout.is_saved, Workout.is_shared, Workout.link_shared)
    )
    db.query(Workout).filter(
        or_(Workout.user_id == user.id, nobodys_copy), ~still_in_a_history
    ).delete(synchronize_session=False)
    # What is left was run by someone else, whose history needs it. It stops being
    # anyone's, and can no longer be opened or listed.
    for workout in db.query(Workout).filter(Workout.user_id == user.id):
        workout.user_id = None
        workout.is_saved = False
        workout.visibility = "private"
    db.flush()
    db.query(User).filter(User.id == user.id).delete(synchronize_session=False)
    db.commit()
