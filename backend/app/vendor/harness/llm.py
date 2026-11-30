"""AI layer: the reason seam.

Every agent's decision function has the signature
    reason(task, context) -> dict

The demo ships deterministic rule-based reasoners so the whole system
is testable offline. A production deployment swaps `reason` for an LLM
call returning the same dict shape — the harness, loops, graphs, and
guardrails are model-agnostic.
"""
from __future__ import annotations

from typing import Any, Callable, Optional, Protocol


class Reasoner(Protocol):
    """Structural type for agent decision functions."""
    def __call__(self, task: dict, context: dict) -> dict: ...


def llm_reasoner(prompt_template: str,
                 call: Callable[[str], dict]) -> Reasoner:
    """Adapt an LLM chat call into a Reasoner.

    `call(prompt) -> dict` is injected (e.g. wraps bedrock/anthropic/openai).
    The prompt template may reference {task} and {context_keys}.
    """
    def reason(task: dict, context: dict) -> dict:
        prompt = prompt_template.format(
            task=task, context_keys=sorted(context.keys()))
        return call(prompt)
    return reason
