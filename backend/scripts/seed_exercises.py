"""One-off seed for the exercise library. Safe to re-run: skips any name that
already exists (case-insensitive) rather than overwriting admin edits.

Usage: venv/bin/python -m scripts.seed_exercises
"""

from db import SessionLocal
from models import Exercise
from services.exercise_matching import embedding_input, try_embed

# Starter batch: PRESET_EXERCISES (frontend/src/types/workout.ts) plus a
# handful of obvious additions. Only sit-ups ships with a real video link;
# the rest can get one added later via the admin CRUD.
SEED_EXERCISES: list[dict] = [
    {
        "name": "Plank",
        "aliases": ["planks"],
        "description": "Hold a straight-body position on forearms and toes, core braced.",
        "needs_equipment": False,
    },
    {
        "name": "Push-ups",
        "aliases": ["pushups", "push ups", "push up", "pushup"],
        "description": "From a plank position, lower your chest to the floor and press back up.",
        "needs_equipment": False,
    },
    {
        "name": "Sit-ups",
        "aliases": ["situps", "sit ups", "sit up"],
        "description": "Lying on your back with knees bent, curl your torso up to your knees.",
        "video_url": "https://www.youtube.com/shorts/H8apFXZI500",
        "needs_equipment": False,
    },
    {
        "name": "Squats",
        "aliases": ["squat", "bodyweight squats", "air squats"],
        "description": "Feet shoulder-width apart, bend knees and hips to lower down, then stand.",
        "needs_equipment": False,
    },
    {
        "name": "Burpees",
        "aliases": ["burpee"],
        "description": "Drop down and do a push-up, then get back up and jump.",
        "needs_equipment": False,
    },
    {
        "name": "Lunges",
        "aliases": ["lunge", "walking lunges"],
        "description": "Step forward and lower your hips until both knees are bent ~90 degrees.",
        "needs_equipment": False,
    },
    {
        "name": "Jumping Jacks",
        "aliases": ["jumping jack", "star jumps"],
        "description": "Jump while spreading legs and raising arms overhead, then return to start.",
        "needs_equipment": False,
    },
    {
        "name": "Mountain Climbers",
        "aliases": ["mountain climber"],
        "description": "From a plank, drive knees toward your chest one at a time at pace.",
        "needs_equipment": False,
    },
    {
        "name": "High Knees",
        "aliases": ["high knee", "high knee running"],
        "description": "Jog in place, driving your knees up toward hip height each step.",
        "needs_equipment": False,
    },
    {
        "name": "Row",
        "aliases": ["rowing", "rowing machine", "erg"],
        "description": (
            "Push back with your legs, lean back slightly, then pull the handle to your ribs. "
            "Straighten your arms, lean forward and bend your knees to return."
        ),
        "needs_equipment": True,
    },
    {
        "name": "Pull-ups",
        "aliases": ["pullups", "pull ups", "pull up", "chin ups"],
        "description": "Hang from a bar and pull your chin above it, then lower with control.",
        "needs_equipment": True,
    },
    {
        "name": "Dips",
        "aliases": ["tricep dips", "bench dips"],
        "description": "Lower your body by bending your elbows, then press back up.",
        "needs_equipment": True,
    },
    {
        "name": "Side Plank",
        "aliases": ["side planks", "side plank hold"],
        "description": "Balance on one forearm and the side of one foot, hips lifted and stacked.",
        "needs_equipment": False,
    },
    {
        "name": "Jump Rope",
        "aliases": ["jumping rope", "skipping rope", "jump-rope"],
        "description": "Turn a rope under your feet and jump over it with each turn.",
        "needs_equipment": True,
    },
    {
        "name": "Bicycle Crunches",
        "aliases": ["bicycle crunch", "bicycles"],
        "description": "Alternate touching elbow to opposite knee in a pedaling motion.",
        "needs_equipment": False,
    },
    {
        "name": "Glute Bridge",
        "aliases": ["glute bridges", "hip bridge", "hip thrust"],
        "description": "Lying on your back with knees bent, drive your hips up, squeezing glutes.",
        "needs_equipment": False,
    },
    {
        "name": "Wall Sit",
        "aliases": ["wall sits", "wall squat"],
        "description": "Back flat against a wall, hold a seated position with knees at 90 degrees.",
        "needs_equipment": False,
    },
    {
        "name": "Russian Twists",
        "aliases": ["russian twist"],
        "description": "Seated, lean back slightly and rotate your torso side to side.",
        "needs_equipment": False,
    },
]


def main() -> None:
    with SessionLocal() as db:
        existing = {name.lower() for (name,) in db.query(Exercise.name).all()}
        new = [e for e in SEED_EXERCISES if e["name"].lower() not in existing]
        vectors = try_embed([embedding_input(e["name"], e["aliases"]) for e in new]) if new else []
        if vectors is None:
            print("Embedding failed; seeding without embeddings. Re-save in admin to add them.")
        for entry, vector in zip(new, vectors or [None] * len(new), strict=True):
            db.add(Exercise(**entry, embedding=vector))
            print(f"created: {entry['name']}")
        db.commit()
        print(f"\nDone. {len(new)} created, {len(SEED_EXERCISES) - len(new)} skipped.")


if __name__ == "__main__":
    main()
