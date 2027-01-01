"""Hard limits on what the AI can cost.

Counts live in Postgres, so they hold across server processes, restarts and deploys.
A request first reserves the most it could possibly cost, then each model call replaces
its share of that with the real cost. Reserving first is what stops many requests at once
from overshooting: a request that might not fit is refused before any model is called.
If a call's cost is never learned (a timeout, a crash), its full reservation stands.

Money is in millionths of a dollar, so dollars per million tokens times tokens is exact.
"""

import hashlib
import hmac
import ipaddress
import logging
import math
import threading
import uuid
from datetime import datetime, timedelta

from sqlalchemy import text
from sqlalchemy.orm import Session

import config
from db import SessionLocal
from errors import ApiError
from parsing.llm import MAX_OUTPUT_TOKENS

log = logging.getLogger(__name__)

# Dollars per million tokens: (input, output). Checked 2026-12-31.
PRICES = {
    "claude-sonnet-5-6": (2.0, 10.0),
    "claude-haiku-5-5": (0.1, 0.5),
    "gpt-6.1-terra": (1.0, 5.0),
}
# A model missing from the table is assumed expensive, so forgetting to add one makes
# the limit bite early instead of not at all.
UNKNOWN_PRICE = (10.0, 50.0)
EMBEDDING_PRICE = 0.02

# The instructions and schema sent with every request, rounded up.
OVERHEAD_BYTES = 10_000
KEEP_DAYS = 30
ALL_TIME = "all"
UNLIMITED = 2**62


def cost(spec: str, input_tokens: int, output_tokens: int) -> int:
    model = spec.partition(":")[2].partition("@")[0]
    per_input, per_output = PRICES.get(model, UNKNOWN_PRICE)
    return math.ceil(input_tokens * per_input + output_tokens * per_output)


def worst_cost(spec: str, input_bytes: int) -> int:
    """Two bytes a token is denser than real text or JSON ever gets."""
    return cost(spec, (input_bytes + OVERHEAD_BYTES) // 2, MAX_OUTPUT_TOKENS)


def _today() -> str:
    return datetime.utcnow().date().isoformat()


def _ip_scope(kind: str, ip: str) -> str:
    """Addresses are only kept as keyed hashes. One IPv6 customer holds a whole /64."""
    try:
        address = ipaddress.ip_address(ip)
        if address.version == 6:
            ip = str(ipaddress.ip_network(f"{ip}/64", strict=False))
    except ValueError:
        pass
    digest = hmac.new(config.SECRET_KEY.encode(), ip.encode(), hashlib.sha256).hexdigest()
    return f"{kind}:{digest[:32]}"


def _take(
    db: Session, scope: str, period: str, micros: int = 0, *,
    max_requests: int = UNLIMITED, max_micros: int = UNLIMITED,
) -> int | None:  # fmt: skip
    """Count one request if it fits. Returns the new count, or None if it does not.

    One statement, so two requests can never both take the last place.
    """
    if max_requests < 1 or micros > max_micros:
        return None
    return db.execute(
        text(
            """
            INSERT INTO ai_usage (scope, period, requests, cost_micros)
            VALUES (:scope, :period, 1, :micros)
            ON CONFLICT (scope, period) DO UPDATE
            SET requests = ai_usage.requests + 1,
                cost_micros = ai_usage.cost_micros + :micros
            WHERE ai_usage.requests < :max_requests
              AND ai_usage.cost_micros + :micros <= :max_micros
            RETURNING requests
            """
        ),
        {
            "scope": scope, "period": period, "micros": micros,
            "max_requests": max_requests, "max_micros": max_micros,
        },  # fmt: skip
    ).scalar()


def _adjust(db: Session, scope: str, period: str, micros: int) -> None:
    db.execute(
        text("UPDATE ai_usage SET cost_micros = cost_micros + :m WHERE scope = :s AND period = :p"),
        {"m": micros, "s": scope, "p": period},
    )


class Meter:
    """What one request has reserved. Model calls settle it from their own threads."""

    def __init__(self, scopes: list[str], day: str, reserved: dict[str, int]) -> None:
        self._scopes, self._day, self._reserved = scopes, day, reserved
        self._lock = threading.Lock()
        self.tries_left: int | None = None

    def settle(self, spec: str, input_tokens: int, output_tokens: int) -> None:
        """A call finished and the provider said what it used."""
        self._close(spec, cost(spec, input_tokens, output_tokens), called=True)

    def release(self, spec: str) -> None:
        """The call was never made."""
        self._close(spec, 0, called=False)

    def _close(self, spec: str, actual: int, called: bool) -> None:
        with self._lock:
            reserved = self._reserved.pop(spec, None)
        if reserved is None:
            return
        try:
            with SessionLocal.begin() as db:
                for scope in self._scopes:
                    _adjust(db, scope, self._day, actual - reserved)
                if called:
                    _take(db, f"model:{spec}"[:100], self._day, actual)
        except Exception:
            # The reservation stays, so a failure here can only overstate the spending.
            log.exception("could not settle the cost of %s", spec)


def reserve(
    db: Session, specs: list[str], input_bytes: int, *,
    user_id: uuid.UUID | None, guest_id: uuid.UUID | None, ip: str,
) -> Meter:  # fmt: skip
    """Take a place under every limit that applies, or raise and take none."""
    day = _today()
    reserved = {spec: worst_cost(spec, input_bytes) for spec in specs}
    micros = sum(reserved.values())
    tries_left = None
    scopes = ["total"]
    try:
        # Always in the same order, ending with the busiest row, so requests cannot deadlock.
        if user_id:
            if (
                _take(db, f"user:{user_id}", day, max_requests=config.AI_USER_DAILY) is None
                or _take(db, _ip_scope("ip", ip), day, max_requests=config.AI_USER_DAILY * 3)
                is None
            ):
                raise ApiError(
                    429,
                    "You've reached today's limit for building from text. It resets tomorrow.",
                    "daily_limit",
                )
        else:
            used = _take(db, f"guest:{guest_id}", ALL_TIME, max_requests=config.AI_GUEST_TRIES)
            if (
                used is None
                or _take(db, _ip_scope("guest-ip", ip), day, max_requests=config.AI_GUEST_IP_DAILY)
                is None
                # Guests share part of the budget, so they can never use up everyone's.
                or _take(db, "guests", day, micros, max_micros=config.AI_DAILY_BUDGET // 2) is None
            ):
                raise ApiError(403, "Sign in to keep building from text.", "guest_limit")
            tries_left = config.AI_GUEST_TRIES - used
            scopes = ["guests", "total"]
        place = _take(db, "total", day, micros, max_micros=config.AI_DAILY_BUDGET)
        if place is None:
            log.error("AI daily budget reached: refusing requests until midnight UTC")
            raise ApiError(
                503,
                "Building from text is paused for today. "
                "You can still start from a timer or build by hand.",
                "ai_paused",
            )
        if place == 1:  # first of the day
            _forget_old(db)
        db.commit()
    except Exception:
        db.rollback()
        raise
    meter = Meter(scopes, day, reserved)
    meter.tries_left = tries_left
    return meter


def _forget_old(db: Session) -> None:
    """Drop old per-person counts. Totals and per-model costs stay, as a spending record."""
    db.execute(
        text(
            "DELETE FROM ai_usage WHERE period < :before AND period <> :all "
            "AND (scope LIKE 'ip:%' OR scope LIKE 'guest-ip:%' OR scope LIKE 'user:%')"
        ),
        {
            "before": (datetime.utcnow().date() - timedelta(days=KEEP_DAYS)).isoformat(),
            "all": ALL_TIME,
        },
    )


def give_back_try(guest_id: uuid.UUID) -> None:
    """A try that produced nothing should not count. The per-address limit still does."""
    try:
        with SessionLocal.begin() as db:
            db.execute(
                text(
                    "UPDATE ai_usage SET requests = requests - 1 "
                    "WHERE scope = :s AND period = :p AND requests > 0"
                ),
                {"s": f"guest:{guest_id}", "p": ALL_TIME},
            )
    except Exception:
        log.exception("could not give back a guest try")


def allow_embedding(texts: list[str]) -> bool:
    """Exercise matching is open to everyone, so it counts towards the budget too."""
    micros = math.ceil(sum(len(t.encode()) for t in texts) * EMBEDDING_PRICE)
    with SessionLocal.begin() as db:
        return _take(db, "total", _today(), micros, max_micros=config.AI_DAILY_BUDGET) is not None
