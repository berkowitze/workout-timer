"""The workout data model.

Two views of the same shape:

* The *domain* models (``Timed``, ``Rest``, ``Reps``, ``Loop``) validate anything that
  gets stored or returned, whoever produced it. The JSON they emit is the format
  already in the ``workouts.exercises`` column.
* ``LLM_SCHEMA`` is the strict JSON schema handed to the model. Each type only has
  the fields it needs, so "a timed exercise with no duration" cannot be generated.
"""

from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, Field, TypeAdapter, field_validator

MAX_DEPTH = 3
MAX_STEPS = 2000  # after expanding every round
TIME_UNITS = {
    "s", "sec", "secs", "second", "seconds",
    "min", "mins", "minute", "minutes",
    "hr", "hrs", "hour", "hours",
}  # fmt: skip


class _Base(BaseModel):
    model_config = ConfigDict(extra="ignore", str_strip_whitespace=True)


def _blank_to_none(value: Any) -> Any:
    return None if isinstance(value, str) and not value.strip() else value


class Timed(_Base):
    type: Literal["timed"]
    name: str = Field(min_length=1, max_length=200)
    duration: int = Field(ge=1, le=86_400)
    instruction: str | None = Field(default=None, max_length=1000)

    _blank = field_validator("instruction", mode="before")(_blank_to_none)


class Rest(_Base):
    type: Literal["rest"]
    duration: int = Field(ge=1, le=86_400)


class Reps(_Base):
    """Counted work. ``count`` is None for "as many as you can"."""

    type: Literal["numeric"]
    name: str = Field(min_length=1, max_length=200)
    count: int | float | None = Field(default=None, gt=0, le=1_000_000)
    unit: str | None = Field(default=None, max_length=50)
    instruction: str | None = Field(default=None, max_length=1000)

    _blank = field_validator("unit", "instruction", mode="before")(_blank_to_none)

    @field_validator("count")
    @classmethod
    def _tidy(cls, count: float | None) -> int | float | None:
        """Keep 1.5 miles, but store 20.0 pushups as 20."""
        if count is None:
            return None
        return int(count) if count == int(count) else round(count, 2)

    @field_validator("unit")
    @classmethod
    def _not_time(cls, unit: str | None) -> str | None:
        if unit and unit.lower() in TIME_UNITS:
            raise ValueError("time-based work must be type 'timed' with a duration in seconds")
        return unit


class Loop(_Base):
    type: Literal["loop"]
    rounds: int = Field(ge=1, le=500)
    exercises: list["Exercise"] = Field(min_length=1, max_length=200)


Exercise = Annotated[Timed | Rest | Reps | Loop, Field(discriminator="type")]
Loop.model_rebuild()
_ExerciseList: TypeAdapter[list[Any]] = TypeAdapter(
    Annotated[list[Exercise], Field(min_length=1, max_length=200)]
)


def count_steps(exercises: list[Any]) -> int:
    return sum(
        ex.rounds * count_steps(ex.exercises) if isinstance(ex, Loop) else 1 for ex in exercises
    )


def _depth(exercises: list[Any]) -> int:
    return max((1 + _depth(ex.exercises) for ex in exercises if isinstance(ex, Loop)), default=0)


def validate_exercises(raw: Any, max_depth: int = 8) -> list[dict[str, Any]]:
    """Validate untrusted exercise JSON. Raises ValueError with a readable message."""
    exercises = _ExerciseList.validate_python(raw)
    if _depth(exercises) > max_depth:
        raise ValueError(f"loops can be nested at most {max_depth} deep")
    if count_steps(exercises) > MAX_STEPS:
        raise ValueError(f"workout expands to more than {MAX_STEPS} steps")
    return [ex.model_dump(exclude_none=True) for ex in exercises]


def _obj(**props: Any) -> dict[str, Any]:
    return {
        "type": "object",
        "properties": props,
        "required": list(props),
        "additionalProperties": False,
    }


def _const(value: str) -> dict[str, Any]:
    return {"type": "string", "enum": [value]}


def _nullable(kind: str, description: str) -> dict[str, Any]:
    return {"type": [kind, "null"], "description": description}


def _build_llm_schema() -> dict[str, Any]:
    name = {"type": "string", "description": "Exercise name only: no count, time or unit"}
    instruction = _nullable("string", "Load, tempo, form or intensity cue, if the text gives one")
    seconds = {"type": "integer", "description": "Seconds"}
    defs: dict[str, Any] = {
        "timed": _obj(type=_const("timed"), name=name, duration=seconds, instruction=instruction),
        "rest": _obj(type=_const("rest"), duration=seconds),
        "reps": _obj(
            type=_const("numeric"),
            name=name,
            count=_nullable("number", "How many. Null only for max reps / to failure"),
            unit=_nullable("string", "meters, calories, per side... Null for plain reps"),
            instruction=instruction,
        ),
    }
    # Nesting is unrolled to a fixed depth rather than made recursive: every
    # provider's strict mode accepts this, and not all accept recursion.
    leaves = [{"$ref": f"#/$defs/{k}"} for k in ("timed", "rest", "reps")]
    options = leaves
    for level in range(1, MAX_DEPTH + 1):
        defs[f"loop{level}"] = _obj(
            type=_const("loop"),
            rounds={"type": "integer"},
            exercises={"type": "array", "items": {"anyOf": options}},
        )
        # Only the next level down: two loop variants in one anyOf would be ambiguous.
        options = [*leaves, {"$ref": f"#/$defs/loop{level}"}]
    schema = _obj(
        name={"type": "string", "description": "Short workout name, 2-4 words"},
        exercises={"type": "array", "items": {"anyOf": options}},
    )
    return {**schema, "$defs": defs}


LLM_SCHEMA = _build_llm_schema()
