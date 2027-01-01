"""Emails whoever runs the site when something breaks.

Everything logged at ERROR or above is sent, and so are crashes reported by browsers.
What has been sent is remembered in memory rather than the database, so that alerts still
work when the database is what broke. The cost is that each server process can send its
own copy.
"""

import logging
import threading
import time
import traceback
from datetime import date

from flask import has_request_context, request

import config
from services import mail

QUIET_SECONDS = 3600  # the same problem is not sent twice within this
MAX_TEXT = 20_000

_lock = threading.Lock()


class _Budget:
    """Lets through the first of each problem, and only so many a day.

    Resend's free plan allows 100 emails a day, which password resets need too.
    """

    def __init__(self, per_day: int) -> None:
        self.per_day = per_day
        self.reset()

    def reset(self) -> None:
        self._day, self._sent = date.min, 0
        self._last: dict[str, float] = {}
        self._repeats: dict[str, int] = {}

    def allow(self, key: str) -> int | None:
        """How often it happened since it was last sent, or None to stay quiet."""
        with _lock:
            today, now = date.today(), time.monotonic()
            if today != self._day:
                self.reset()
                self._day = today
            last = self._last.get(key)
            if (last is not None and now - last < QUIET_SECONDS) or self._sent >= self.per_day:
                if key in self._repeats:
                    self._repeats[key] += 1
                return None
            self._sent += 1
            self._last[key] = now
            repeats = self._repeats.get(key, 0)
            self._repeats[key] = 0
            return repeats


# Separate, because anyone can send a browser report: a flood of them must not be able to
# use up the allowance for real server errors.
_server = _Budget(per_day=20)
_browser = _Budget(per_day=5)


def _send(budget: _Budget, key: str, title: str, text: str) -> None:
    if not (config.ALERT_EMAIL and mail.is_configured()):
        return
    repeats = budget.allow(key)
    if repeats is None:
        return
    if repeats:
        text = f"Happened {repeats} more times since the last email.\n\n{text}"
    subject = " ".join(f"Countdown: {title}".split())[:150]
    to, body = config.ALERT_EMAIL, text[:MAX_TEXT]
    mail.in_background(lambda: mail.send(to, subject, body))


class _EmailErrors(logging.Handler):
    def emit(self, record: logging.LogRecord) -> None:
        try:
            error = record.exc_info[1] if record.exc_info else None
            # Where it was raised tells two bugs apart better than the message, which may
            # contain an id that is different every time.
            where = f"{record.pathname}:{record.lineno}"
            trace = error.__traceback__ if error else None
            while trace:
                where = f"{trace.tb_frame.f_code.co_filename}:{trace.tb_lineno}"
                trace = trace.tb_next
            title = type(error).__name__ if error else record.getMessage()
            # The path only: a query string could hold something private.
            place = f"{request.method} {request.path}\n\n" if has_request_context() else ""
            text = f"{place}{record.levelname} {record.name}: {record.getMessage()}"
            if error:
                text += f"\n\n{_outline(error)}\n\nThe full message is in the server logs."
            _send(_server, f"{type(error).__name__} {where}", title, text)
        except Exception:
            self.handleError(record)


def _outline(error: BaseException | None) -> str:
    """Each error's type and where it happened, but not its message: those often quote
    what someone typed, as Postgres and Pydantic both do."""
    parts: list[str] = []
    while error and len(parts) < 5:
        frames = "".join(traceback.format_tb(error.__traceback__))
        parts.append(f"{type(error).__module__}.{type(error).__name__}\n{frames}")
        error = error.__cause__ or error.__context__
    return "\ncaused by ".join(parts)


def browser_crash(message: str, stack: str, page: str, browser: str) -> None:
    _send(
        _browser,
        message,
        f"browser crash: {message}",
        f"{message}\n\nPage: {page}\nBrowser: {browser}\n\n{stack}\n\n"
        "This came from someone's browser, so treat links in it with care.",
    )


def reset() -> None:
    for budget in (_server, _browser):
        budget.reset()


def init_app() -> None:
    root = logging.getLogger()
    if not any(isinstance(h, _EmailErrors) for h in root.handlers):
        root.addHandler(_EmailErrors(level=logging.ERROR))
