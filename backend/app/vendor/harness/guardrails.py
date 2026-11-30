"""Guardrails: checks applied to agent outputs, loop steps, and graph runs.

A guardrail returns a reason string to trigger, or None to pass.
severity="block" stops execution; "warn" annotates and continues.
"""
from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any, Callable, Optional

_SECRET = re.compile(
    r"(api[_-]?key|secret|password|token|private[_-]?key)"
    r"[\"'\s]*[:=][\"'\s]*[A-Za-z0-9_\-]{12,}", re.I)


@dataclass
class Guardrail:
    name: str
    check: Callable[[dict, dict], Optional[str]]
    severity: str = "block"  # block | warn
    target: str = "any"      # any | step | final — where the check applies


def required_keys(*keys: str) -> Guardrail:
    """Final output must contain all keys (checked on `final` payloads)."""
    def check(out: dict, ctx: dict) -> Optional[str]:
        missing = [k for k in keys if k not in out]
        return f"missing required keys: {missing}" if missing else None
    return Guardrail(f"required-keys:{','.join(keys)}", check,
                     target="final")


def no_secrets() -> Guardrail:
    """Block outputs that look like they contain credentials."""
    def check(out: dict, ctx: dict) -> Optional[str]:
        text = str(out)
        m = _SECRET.search(text)
        return f"possible secret in output: {m.group(0)[:40]}..." \
            if m else None
    return Guardrail("no-secrets", check)


def max_tool_calls(limit: int) -> Guardrail:
    """ctx['_tool_calls'] counter must stay under limit."""
    def check(out: dict, ctx: dict) -> Optional[str]:
        n = ctx.get("_tool_calls", 0)
        return f"tool call budget exceeded: {n} > {limit}" if n > limit \
            else None
    return Guardrail(f"tool-budget:{limit}", check, severity="block")


def verdict_allowlist(allowed: list[str], key: str = "verdict") -> Guardrail:
    """out[key] must be one of the allowed verdicts."""
    allowed_set = set(allowed)
    def check(out: dict, ctx: dict) -> Optional[str]:
        v = out.get(key)
        return (f"verdict {v!r} not in {sorted(allowed_set)}"
                if v is not None and v not in allowed_set else None)
    return Guardrail(f"verdict-allowlist:{key}", check)
