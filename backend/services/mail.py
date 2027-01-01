"""Sending email, through Resend's web API because Railway's cheaper plans block SMTP."""

import logging
import threading
from collections.abc import Callable

import requests

import config

log = logging.getLogger(__name__)


def is_configured() -> bool:
    return bool(config.RESEND_API_KEY)


def send(to: str, subject: str, text: str) -> bool:
    """False if it was not accepted. Never raises, and never logs the address or the text.

    Failures are logged below ERROR, since an ERROR is itself emailed (services/alerts.py).
    """
    try:
        response = requests.post(
            "https://api.resend.com/emails",
            headers={"Authorization": f"Bearer {config.RESEND_API_KEY}"},
            json={
                "from": config.MAIL_FROM or "Countdown <onboarding@resend.dev>",
                "to": [to],
                "subject": subject,
                "text": text,
            },
            timeout=10,
        )
    except requests.RequestException as e:
        log.warning("email not sent: %s", type(e).__name__)
        return False
    if not response.ok:
        log.warning("email refused with status %s", response.status_code)
    return bool(response.ok)


def in_background(work: Callable[[], object]) -> None:
    """So nobody waits for the mail service, or can time whether an email was sent."""
    threading.Thread(target=work).start()
