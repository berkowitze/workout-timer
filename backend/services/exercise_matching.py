import logging
import os
import re
import threading
import time
import unicodedata
from collections import OrderedDict
from datetime import datetime
from math import sqrt
from typing import Any

from openai import OpenAI
from sqlalchemy import text as sql_text
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from models import Exercise, UnmatchedExerciseTerm
from services.ai_budget import allow_embedding

log = logging.getLogger(__name__)

EMBEDDING_MODEL = "text-embedding-3-small"
EMBEDDING_TIMEOUT = 5.0

# Tuned per plans/02-exercise-library-matching.md; revisit once there's real
# match-quality data to tune against.
TRIGRAM_THRESHOLD = 0.45
EMBEDDING_THRESHOLD = 0.80

CACHE_TTL_SECONDS = 600
CACHE_MAX_ENTRIES = 5000

_client: OpenAI | None = None

# normalized name -> (expiry, match dict or None for "no match"). Per worker, so
# the lifetime bounds how long another worker's admin edit goes unnoticed.
_match_cache: OrderedDict[str, tuple[float, dict[str, Any] | None]] = OrderedDict()
# Bumped on invalidation so a lookup already in flight cannot cache a stale answer.
_generation = 0
_lock = threading.Lock()


def invalidate_cache() -> None:
    """Call after any admin write to the library."""
    global _generation
    with _lock:
        _generation += 1
        _match_cache.clear()


def _remember(key: str, value: dict[str, Any] | None, generation: int) -> None:
    with _lock:
        if generation != _generation:
            return
        _match_cache[key] = (time.monotonic() + CACHE_TTL_SECONDS, value)
        _match_cache.move_to_end(key)
        while len(_match_cache) > CACHE_MAX_ENTRIES:
            _match_cache.popitem(last=False)


def normalize(name: str) -> str:
    """Lowercase, strip punctuation, collapse whitespace."""
    folded = unicodedata.normalize("NFKD", name).lower()
    stripped = re.sub(r"[^a-z0-9\s]", "", folded)
    return re.sub(r"\s+", " ", stripped).strip()


def embedding_input(name: str, aliases: list[str]) -> str:
    return ", ".join([name, *aliases])


def embed_texts(texts: list[str]) -> list[list[float]]:
    global _client
    if _client is None:
        _client = OpenAI(
            api_key=os.getenv("OPENAI_API_KEY"), timeout=EMBEDDING_TIMEOUT, max_retries=0
        )
    response = _client.embeddings.create(model=EMBEDDING_MODEL, input=texts)
    return [item.embedding for item in sorted(response.data, key=lambda d: d.index)]


def try_embed(texts: list[str]) -> list[list[float]] | None:
    try:
        return embed_texts(texts)
    except Exception as e:
        log.warning("embedding failed: %s", e)
        return None


def try_embed_exercise(name: str, aliases: list[str]) -> list[float] | None:
    vectors = try_embed([embedding_input(name, aliases)])
    return vectors[0] if vectors else None


def _cosine_similarity(a: list[float], b: list[float]) -> float:
    dot = sum(x * y for x, y in zip(a, b, strict=True))
    norm_a = sqrt(sum(x * x for x in a))
    norm_b = sqrt(sum(y * y for y in b))
    if norm_a == 0 or norm_b == 0:
        return 0.0
    return dot / (norm_a * norm_b)


def _match_dict(exercise: Exercise, confidence: float) -> dict[str, Any]:
    return {
        "exercise_id": str(exercise.id),
        "name": exercise.name,
        "confidence": round(confidence, 3),
        "needs_equipment": exercise.needs_equipment,
        # The frontend's info popover is driven entirely by this response.
        "description": exercise.description,
        "video_url": exercise.video_url,
    }


def _match_trigram(
    db: Session, normalized: str, by_id: dict[Any, Exercise]
) -> dict[str, Any] | None:
    row = db.execute(
        sql_text(
            """
            SELECT id, MAX(sim) AS best_sim
            FROM (
                SELECT id, similarity(name, :term) AS sim FROM exercises
                UNION ALL
                SELECT e.id, similarity(alias, :term) AS sim
                FROM exercises e, jsonb_array_elements_text(e.aliases) AS alias
            ) candidates
            GROUP BY id
            ORDER BY best_sim DESC
            LIMIT 1
            """
        ),
        {"term": normalized},
    ).first()

    if row is None or row.best_sim is None or row.best_sim < TRIGRAM_THRESHOLD:
        return None
    exercise = by_id.get(row.id)
    return _match_dict(exercise, row.best_sim) if exercise else None


def _closest(vector: list[float], library: list[Exercise]) -> dict[str, Any] | None:
    best: Exercise | None = None
    best_score = 0.0
    for exercise in library:
        score = _cosine_similarity(vector, exercise.embedding)
        if score > best_score:
            best, best_score = exercise, score
    if best is None or best_score < EMBEDDING_THRESHOLD:
        return None
    return _match_dict(best, best_score)


def _bump_unmatched(db: Session, terms: list[str]) -> None:
    statement = insert(UnmatchedExerciseTerm).on_conflict_do_update(
        index_elements=["raw_name"],
        set_={
            "seen_count": UnmatchedExerciseTerm.seen_count + 1,
            "last_seen_at": datetime.utcnow(),
        },
    )
    # Sorted so that concurrent requests lock rows in the same order.
    db.execute(statement, [{"raw_name": t} for t in sorted({t[:255] for t in terms})])
    db.commit()


def _look_up(db: Session, keys: list[str]) -> dict[str, dict[str, Any] | None]:
    generation = _generation
    library = db.query(Exercise).all()
    by_id = {e.id: e for e in library}
    exact: dict[str, Exercise] = {}
    for exercise in library:
        for candidate in [exercise.name, *(exercise.aliases or [])]:
            exact.setdefault(normalize(candidate), exercise)

    found: dict[str, dict[str, Any] | None] = {}
    pending = []
    for key in keys:
        if key in exact:
            found[key] = _match_dict(exact[key], 1.0)
        elif match := _match_trigram(db, key, by_id):
            found[key] = match
        else:
            pending.append(key)

    embedded = [e for e in library if e.embedding]
    if pending and embedded:
        vectors = try_embed(pending) if allow_embedding(pending) else None
        if vectors is None:
            pending = []  # unknown rather than unmatched: neither cache nor count
        else:
            for key, vector in zip(pending, vectors, strict=True):
                found[key] = _closest(vector, embedded)
    for key in pending:
        found.setdefault(key, None)

    unmatched = [key for key, match in found.items() if match is None]
    if unmatched:
        _bump_unmatched(db, unmatched)
    for key, match in found.items():
        _remember(key, match, generation)
    return found


def match_many(db: Session, raw_names: list[str]) -> dict[str, dict[str, Any] | None]:
    keys = {raw: normalize(raw) for raw in raw_names}
    found: dict[str, dict[str, Any] | None] = {}
    missing = []
    for key in dict.fromkeys(keys.values()):
        if not key:
            continue
        entry = _match_cache.get(key)
        if entry and entry[0] > time.monotonic():
            found[key] = entry[1]
        else:
            missing.append(key)
    if missing:
        found.update(_look_up(db, missing))
    return {raw: found.get(key) for raw, key in keys.items()}
