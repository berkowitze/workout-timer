"""One function for schema-constrained completions across providers.

Models are written "provider:model" or "provider:model@effort", so the choice lives
in config and a fallback can sit on a different vendor from the primary.
"""

import json
import os
from collections.abc import Callable
from functools import cache
from typing import Any

import anthropic
import openai

_OPENAI_COMPATIBLE = {
    "openai": ("https://api.openai.com/v1", "OPENAI_API_KEY"),
    "groq": ("https://api.groq.com/openai/v1", "GROQ_API_KEY"),
    "cerebras": ("https://api.cerebras.ai/v1", "CEREBRAS_API_KEY"),
}
MAX_OUTPUT_TOKENS = 8000

# Told (input tokens, output tokens) as soon as they are known, even if the answer is unusable.
Report = Callable[[int, int], None]


class LLMError(Exception):
    """The provider could not give a usable answer."""


def split_model(spec: str) -> tuple[str, str, str | None]:
    """ "openai:gpt-x@low" -> ("openai", "gpt-x", "low")"""
    provider, _, rest = spec.partition(":")
    model, _, effort = rest.partition("@")
    if provider != "anthropic" and provider not in _OPENAI_COMPATIBLE:
        raise ValueError(f"unknown provider in model {spec!r}")
    return provider, model, effort or None


def is_configured(spec: str) -> bool:
    provider, _, _ = split_model(spec)
    key = "ANTHROPIC_API_KEY" if provider == "anthropic" else _OPENAI_COMPATIBLE[provider][1]
    return bool(os.getenv(key))


# No SDK retries: the caller's retry is the next model in the chain, which is a
# better use of the time someone is waiting than asking a failing provider again.
@cache
def _anthropic() -> anthropic.Anthropic:
    return anthropic.Anthropic(max_retries=0)


@cache
def _openai(provider: str) -> openai.OpenAI:
    base_url, key = _OPENAI_COMPATIBLE[provider]
    return openai.OpenAI(base_url=base_url, api_key=os.environ[key], max_retries=0)


def _ask_anthropic(
    model: str,
    effort: str | None,
    system: str,
    content: str,
    schema: dict[str, Any],
    timeout: float,
    report: Report,
) -> str:
    output_config: dict[str, Any] = {"format": {"type": "json_schema", "schema": schema}}
    if effort:
        output_config["effort"] = effort
    response = _anthropic().messages.create(  # type: ignore[call-overload]
        model=model,
        max_tokens=MAX_OUTPUT_TOKENS,
        system=system,
        messages=[{"role": "user", "content": content}],
        output_config=output_config,
        timeout=timeout,
    )
    report(response.usage.input_tokens, response.usage.output_tokens)
    if response.stop_reason != "end_turn":  # refusal, max_tokens, schema_enforcement_failed
        raise LLMError(f"stopped early: {response.stop_reason}")
    return "".join(block.text for block in response.content if block.type == "text")


def _ask_openai(
    provider: str,
    model: str,
    effort: str | None,
    system: str,
    content: str,
    schema: dict[str, Any],
    timeout: float,
    report: Report,
) -> str:
    options: dict[str, Any] = {"reasoning_effort": effort} if effort else {}
    response = _openai(provider).chat.completions.create(
        model=model,
        messages=[{"role": "system", "content": system}, {"role": "user", "content": content}],
        max_completion_tokens=MAX_OUTPUT_TOKENS,
        response_format={
            "type": "json_schema",
            "json_schema": {"name": "workout", "strict": True, "schema": schema},
        },
        timeout=timeout,
        **options,
    )
    if response.usage:
        report(response.usage.prompt_tokens, response.usage.completion_tokens)
    choice = response.choices[0]
    if choice.finish_reason != "stop" or choice.message.refusal:
        raise LLMError(f"stopped early: {choice.message.refusal or choice.finish_reason}")
    return choice.message.content or ""


def complete_json(
    spec: str,
    system: str,
    content: str,
    schema: dict[str, Any],
    timeout: float = 20.0,
    report: Report = lambda *_: None,
) -> Any:
    """Return the parsed JSON, or raise LLMError."""
    provider, model, effort = split_model(spec)
    try:
        if provider == "anthropic":
            text = _ask_anthropic(model, effort, system, content, schema, timeout, report)
        else:
            text = _ask_openai(provider, model, effort, system, content, schema, timeout, report)
        return json.loads(text)
    except (anthropic.APIError, openai.APIError) as e:
        if isinstance(e, anthropic.APIStatusError | openai.APIStatusError):
            report(0, 0)  # refused, so not billed. A timeout might be, so it stays unreported.
        raise LLMError(f"{type(e).__name__}: {str(e)[:300]}") from e
    except json.JSONDecodeError as e:
        raise LLMError("response was not valid JSON") from e
