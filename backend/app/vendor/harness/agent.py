"""SubAgent primitive: a named specialist with a reason seam and tools."""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Callable, Optional


@dataclass
class Tool:
    name: str
    fn: Callable[..., Any]
    description: str = ""

    def call(self, **kwargs) -> Any:
        return self.fn(**kwargs)


@dataclass
class AgentResult:
    agent: str
    output: dict
    error: Optional[str] = None
    duration_ms: float = 0.0


@dataclass
class SubAgent:
    """A specialist the harness can invoke inside loops or graph nodes."""
    name: str
    role: str
    goal: str = ""
    reason: Optional[Callable[[dict, dict], dict]] = None
    tools: list[Tool] = field(default_factory=list)

    def run(self, task: dict, context: dict) -> AgentResult:
        import time
        if self.reason is None:
            return AgentResult(agent=self.name, output={},
                               error="no reason() defined")
        t0 = time.monotonic()
        try:
            out = self.reason(task, context)
            if not isinstance(out, dict):
                return AgentResult(
                    agent=self.name, output={},
                    error=f"reason() must return dict, got "
                          f"{type(out).__name__}")
            return AgentResult(agent=self.name, output=out,
                               duration_ms=round(
                                   (time.monotonic() - t0) * 1000, 2))
        except Exception as e:  # noqa: BLE001 — agent failure is data
            return AgentResult(agent=self.name, output={},
                               error=f"{type(e).__name__}: {e}",
                               duration_ms=round(
                                   (time.monotonic() - t0) * 1000, 2))
