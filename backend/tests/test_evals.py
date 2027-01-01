"""The eval checks themselves: a wrong check looks exactly like a bad model."""

import pytest

from evals.cases import uses


@pytest.mark.parametrize("name", ["high knees", "fast high knees", "high knee sprints"])
def test_high_impact_moves_are_caught(name: str) -> None:
    assert uses("high knee", name)


@pytest.mark.parametrize("name", ["high knee march", "march with high knees", "slow high knees"])
def test_walking_versions_are_allowed(name: str) -> None:
    assert not uses("high knee", name)


def test_jacks() -> None:
    assert uses("jacks", "jumping jacks") and not uses("jacks", "step jacks")
    assert uses("jump", "step-back jump squats")
