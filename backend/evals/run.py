"""Compare models on the parsing cases, through the same code production uses.

    venv/bin/python -m evals.run openai:gpt-5.4-nano@none groq:openai/gpt-oss-120b@low
    venv/bin/python -m evals.run --repeat 3            # the configured production model
"""

import argparse
import re
import statistics
import time
from concurrent.futures import ThreadPoolExecutor
from typing import Any

from dotenv import load_dotenv

load_dotenv()

from evals.cases import CASES, Case, flat  # noqa: E402
from parsing.service import PARSE_MODELS, run_model  # noqa: E402


def _norm(text: str) -> str:
    return re.sub(r"[^a-z0-9]", "", text.lower())


def _split(body: str) -> list[str]:
    parts, depth, start = [], 0, 0
    for i, ch in enumerate(body):
        depth += (ch == "[") - (ch == "]")
        if ch == "," and depth == 0:
            parts.append(body[start:i])
            start = i + 1
    return [p.strip() for p in [*parts, body[start:]]]


def _expand(spec: str) -> list[str]:
    out: list[str] = []
    for part in _split(spec):
        m = re.fullmatch(r"(\d+)x\[(.*)\]", part)
        out += _expand(m[2]) * int(m[1]) if m else [part]
    return out


def matches(expected: str, actual: list[dict[str, Any]]) -> str | None:
    if not expected.startswith("~"):
        return compare(expected, actual)
    want, got = _expand(expected[1:].strip()), flat(actual)
    while want and re.fullmatch(r"r\d+", want[-1]):
        want.pop()
    while got and got[-1]["type"] == "rest":
        got.pop()
    return compare(", ".join(want), got)


def compare(expected: str, actual: list[dict[str, Any]], path: str = "") -> str | None:
    want = _split(expected)
    if len(want) != len(actual):
        return f"{path}expected {len(want)} steps, got {len(actual)}: {actual}"
    for i, (spec, step) in enumerate(zip(want, actual, strict=True)):
        here = f"{path}{i}: "
        if m := re.fullmatch(r"(\d+)x\[(.*)\]", spec):
            if step["type"] != "loop" or step["rounds"] != int(m[1]):
                return f"{here}expected {m[1]} rounds, got {step}"
            if err := compare(m[2], step["exercises"], here):
                return err
        elif m := re.fullmatch(r"r(\d+)", spec):
            if step["type"] != "rest" or step["duration"] != int(m[1]):
                return f"{here}expected rest {m[1]}, got {step}"
        else:
            amount, _, name = spec.partition(" ")
            if amount[0] == "t":
                ok = step["type"] == "timed" and step["duration"] == int(amount[1:])
            else:
                count = re.match(r"[\d.]*", amount)[0]  # type: ignore[index]
                unit = "" if amount == "max" else amount[len(count) :]
                want_amount = _amount(float(count) if count else None, unit)
                got_amount = _amount(step.get("count"), step.get("unit") or "")
                ok = step["type"] == "numeric" and (
                    want_amount == got_amount if unit else want_amount[0] == got_amount[0]
                )
            if not ok or not all(_norm(w) in _norm(step["name"]) for w in name.split()):
                return f"{here}expected {spec!r}, got {step}"
    return None


def _amount(count: float | None, unit: str) -> tuple[float | None, str]:
    u = _unit(unit)
    if u in ("km", "kilometer") and count is not None:
        return count * 1000, "meter"
    return count, u


def _unit(unit: str) -> str:
    u = _norm(unit).rstrip("s")
    u = {"m": "meter", "cal": "calorie", "metre": "meter"}.get(u, u)
    return "perside" if re.match(r"(per|each)", u) else u


def grade(spec: str, case: Case, pause: float = 0) -> tuple[str | None, float]:
    time.sleep(pause)
    start = time.monotonic()
    try:
        result = run_model(spec, case.text, case.current, timeout=60)
    except Exception as e:
        return f"ERROR {e}", time.monotonic() - start
    elapsed = time.monotonic() - start
    if case.check:
        return case.check(result["exercises"]), elapsed
    assert case.expect is not None
    options = (case.expect,) if isinstance(case.expect, str) else case.expect
    errors = [matches(option, result["exercises"]) for option in options]
    return (None if None in errors else errors[0]), elapsed


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("models", nargs="*", default=PARSE_MODELS[:1])
    parser.add_argument("--repeat", type=int, default=1)
    parser.add_argument("--only", help="comma-separated case ids")
    parser.add_argument("--workers", type=int, default=6)
    parser.add_argument("--pause", type=float, default=0, help="seconds before each call")
    parser.add_argument("-v", action="store_true", help="show failures")
    args = parser.parse_args()
    cases = [c for c in CASES if not args.only or c.id in args.only.split(",")] * args.repeat

    for spec in args.models:
        with ThreadPoolExecutor(args.workers) as pool:
            results = list(pool.map(lambda c: grade(spec, c, args.pause), cases))  # noqa: B023
        tiers = "  ".join(
            f"{tier} {sum(e is None for c, (e, _) in zip(cases, results, strict=True) if c.tier == tier)}"
            f"/{sum(c.tier == tier for c in cases)}"
            for tier in ("basic", "hard")
        )
        times = sorted(t for _, t in results)
        passed = sum(err is None for err, _ in results)
        p95 = times[min(len(times) - 1, int(len(times) * 0.95))]
        print(
            f"{spec:40} {passed}/{len(cases)}  {tiers}  median {statistics.median(times):.2f}s  p95 {p95:.2f}s",
            flush=True,
        )
        failed = [(c, err) for c, (err, _) in zip(cases, results, strict=True) if err]
        for case, err in failed:
            print(f"    {case.id}: {err[:400] if args.v else err[:110]}")


if __name__ == "__main__":
    main()
