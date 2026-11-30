"""ReAct-style agent loop: think → act → observe, bounded.

Each iteration the agent's reason() returns either:
  {"thought": str, "action": {"tool": name, "args": {...}}}  → execute tool
  {"thought": str, "final": {...}}                          → done

Guardrails bound the loop: max iterations, repeated-action detection,
tool-call budget, and final-output schema. A loop that can't converge
fails loudly instead of burning tokens forever.
"""
from __future__ import annotations

import hashlib
import json
import time
from dataclasses import dataclass, field
from typing import Any, Optional

from .agent import AgentResult, SubAgent
from .guardrails import Guardrail
from .tools import TOOL_REGISTRY, ToolError


@dataclass
class LoopResult:
    agent: str
    status: str                      # completed | blocked | failed | max_iterations
    iterations: int
    final: Optional[dict]
    trace: list[dict] = field(default_factory=list)
    tool_calls: int = 0
    reason: str = ""


class LoopRunner:
    def __init__(self, agent: SubAgent,
                 guardrails: Optional[list[Guardrail]] = None,
                 max_iterations: int = 6,
                 max_tool_calls: int = 12,
                 tools: Optional[dict] = None):
        self.agent = agent
        self.guardrails = guardrails or []
        self.max_iterations = max_iterations
        self.max_tool_calls = max_tool_calls
        self.tools = tools or TOOL_REGISTRY

    def _check_guardrails(self, payload: dict, ctx: dict,
                          target: str = "any") -> Optional[str]:
        for g in self.guardrails:
            if g.target not in ("any", target):
                continue
            reason = g.check(payload, ctx)
            if reason and g.severity == "block":
                return f"[{g.name}] {reason}"
        return None

    def run(self, task: dict, context: Optional[dict] = None) -> LoopResult:
        ctx = dict(context or {})
        ctx.setdefault("_tool_calls", 0)
        history: list[dict] = []
        seen_actions: set[str] = set()
        trace: list[dict] = []
        res = LoopResult(agent=self.agent.name, status="failed",
                         iterations=0, final=None, trace=trace)

        for i in range(1, self.max_iterations + 1):
            res.iterations = i
            step_ctx = {**ctx, "history": history, "iteration": i}
            t0 = time.monotonic()
            ar = self.agent.run(task, step_ctx)
            step = {"iteration": i, "ms": ar.duration_ms,
                    "agent_error": ar.error, "output": ar.output}
            trace.append(step)
            if ar.error:
                res.status, res.reason = "failed", ar.error
                return res

            out = ar.output
            # guardrail check on the agent's proposed step
            blocked = self._check_guardrails(out, ctx, target="step")
            if blocked:
                res.status, res.reason = "blocked", blocked
                return res

            if "final" in out:
                final = out["final"]
                blocked = self._check_guardrails(final, ctx,
                                                 target="final")
                if blocked:
                    res.status, res.reason = "blocked", blocked
                    return res
                res.status, res.final = "completed", final
                return res

            action = out.get("action") or {}
            tool_name = action.get("tool")
            args = action.get("args") or {}
            if tool_name not in self.tools:
                res.status = "failed"
                res.reason = f"unknown tool: {tool_name}"
                return res

            # repeated-action detection: same tool+args signature twice
            sig = hashlib.md5(json.dumps(
                {"t": tool_name, "a": args}, sort_keys=True).encode()
            ).hexdigest()[:12]
            if sig in seen_actions:
                res.status = "blocked"
                res.reason = (f"loop detected: repeated action "
                              f"{tool_name}({args})")
                return res
            seen_actions.add(sig)

            if ctx["_tool_calls"] >= self.max_tool_calls:
                res.status = "blocked"
                res.reason = "tool call budget exhausted"
                return res

            try:
                obs = self.tools[tool_name]["fn"](**args)
            except ToolError as e:
                obs = f"tool error: {e}"
            ctx["_tool_calls"] += 1
            res.tool_calls = ctx["_tool_calls"]
            history.append({"thought": out.get("thought", ""),
                            "action": action, "observation": str(obs)[:400]})
            trace[-1]["observation"] = str(obs)[:200]

        res.status = "max_iterations"
        res.reason = f"no convergence in {self.max_iterations} iterations"
        return res
