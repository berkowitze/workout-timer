"""Text in, validated workout out.

The first model in the chain answers under a strict schema. If its answer is invalid or
the provider is down, the next model (on another vendor) gets the same request, plus the
reason the last answer was rejected. If the first model is merely slow, the next one is
started alongside it and the first good answer wins: someone is waiting.
"""

import json
import logging
import os
import re
import time
from concurrent.futures import FIRST_COMPLETED, Future, ThreadPoolExecutor, wait
from typing import Any

from parsing.llm import LLMError, complete_json, is_configured
from parsing.prompts import EDIT_PROMPT, PARSE_PROMPT
from parsing.schema import LLM_SCHEMA, MAX_DEPTH, validate_exercises

log = logging.getLogger(__name__)

# Started in order, skipping any whose API key is not set. Chosen on accuracy and speed:
# re-run `python -m evals.run` before changing it.
DEFAULT_MODELS = "anthropic:claude-sonnet-5-6@low,openai:gpt-6.1-terra@none"
PARSE_MODELS = [m.strip() for m in os.getenv("PARSE_MODELS", DEFAULT_MODELS).split(",")]
TIMEOUT_SECONDS = 20.0  # for the whole request, however many models are tried
HEDGE_SECONDS = 4.0  # no answer by now: start the next model as well

_pool = ThreadPoolExecutor(max_workers=16, thread_name_prefix="parse")
_PLACEHOLDER_NAME = re.compile(r"\b(workout|routine|session|circuit|training)\b", re.I)


class ParseFailed(Exception):
    """No model produced a usable workout."""


def _check_effort(exercises: list[dict[str, Any]]) -> None:
    """Reject "10 minute ab workout" coming back as one 10-minute step called that."""
    if len(exercises) == 1:
        ex = exercises[0]
        if ex["type"] == "timed" and ex["duration"] >= 180 and _PLACEHOLDER_NAME.search(ex["name"]):
            raise ValueError("the request was copied into one step; design real exercises instead")


def run_model(
    spec: str,
    text: str,
    current: list[dict[str, Any]] | None = None,
    *,
    current_name: str = "",
    history: list[str] | None = None,
    problem: str | None = None,
    timeout: float = TIMEOUT_SECONDS,
) -> dict[str, Any]:
    """One attempt on one model. Raises LLMError or ValueError."""
    if current:
        system = EDIT_PROMPT
        parts = [f"Current workout:\n{json.dumps({'name': current_name, 'exercises': current})}"]
        if history:
            parts.append(
                "Earlier requests, already applied:\n" + "\n".join(f"- {h}" for h in history)
            )
        parts.append(f"Instruction:\n{text}")
        content = "\n\n".join(parts)
    else:
        system, content = PARSE_PROMPT, text
    if problem:
        content += f"\n\n(A previous answer was rejected: {problem})"

    data = complete_json(spec, system, content, LLM_SCHEMA, timeout=timeout)
    if not isinstance(data, dict):
        raise ValueError("expected an object")
    exercises = validate_exercises(data.get("exercises"), max_depth=MAX_DEPTH + 1)
    _check_effort(exercises)
    return {"name": str(data.get("name") or "").strip()[:255], "exercises": exercises}


def parse_with_ai(
    text: str,
    current: list[dict[str, Any]] | None = None,
    current_name: str = "",
    history: list[str] | None = None,
) -> tuple[dict[str, Any], str, int]:
    """Returns (workout, model used, number of extra models started)."""
    problem: str | None = None
    waiting = [m for m in PARSE_MODELS if is_configured(m)]
    running: dict[Future[dict[str, Any]], str] = {}
    started = 0
    deadline = time.monotonic() + TIMEOUT_SECONDS
    while (left := deadline - time.monotonic()) > 0 and (waiting or running):
        if waiting:
            spec = waiting.pop(0)
            future = _pool.submit(
                run_model, spec, text, current,
                current_name=current_name, history=history, problem=problem, timeout=left,
            )  # fmt: skip
            running[future] = spec
            started += 1
        done, _ = wait(
            running, timeout=min(left, HEDGE_SECONDS) if waiting else left,
            return_when=FIRST_COMPLETED,
        )  # fmt: skip
        for future in done:
            spec = running.pop(future)
            try:
                return future.result(), spec, started - 1
            except LLMError as e:
                log.warning("parse: %s failed: %s", spec, e)
            except ValueError as e:
                problem = str(e)[:500]
                log.warning("parse: %s gave an invalid workout: %s", spec, problem)
    raise ParseFailed(problem or "no model answered")
