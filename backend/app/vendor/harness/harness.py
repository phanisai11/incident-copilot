"""Harness: top-level orchestrator tying agents, loops, graphs,
guardrails, and budgets into one runnable unit.

Layers:
  AI       — reason() seam on every agent (llm.py)
  Agents   — SubAgent primitives with tools (agent.py, tools.py)
  Harness  — this module: spec loading, dispatch, budgets, unified trace
  Loops    — LoopRunner ReAct iterations (loops.py)
  Graphs   — GraphRunner validated DAG execution (graphs.py)
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Optional

from .agent import SubAgent
from .graphs import GraphRunner, validate_spec
from .guardrails import Guardrail
from .loops import LoopRunner


class Harness:
    def __init__(self, agents: dict[str, SubAgent],
                 guardrails: Optional[list[Guardrail]] = None,
                 loop_guardrails: Optional[list[Guardrail]] = None,
                 max_iterations: int = 6,
                 max_tool_calls: int = 12):
        self.agents = agents
        self.guardrails = guardrails or []
        self.loop_guardrails = loop_guardrails or []
        self.max_iterations = max_iterations
        self.max_tool_calls = max_tool_calls
        self._tool_calls = 0

    # -- graphs ---------------------------------------------------------------
    def validate_graph(self, spec: dict) -> dict:
        rep = validate_spec(spec, set(self.agents))
        return {"ok": rep.ok, "errors": rep.errors,
                "warnings": rep.warnings, "topo_order": rep.topo_order,
                "entry_nodes": rep.entry_nodes}

    def run_graph(self, spec: dict) -> dict:
        runner = GraphRunner(self.agents, self.guardrails)
        return runner.run(spec)

    # -- loops ------------------------------------------------------------------
    def run_loop(self, agent_name: str, task: dict,
                 context: Optional[dict] = None) -> dict:
        agent = self.agents[agent_name]
        runner = LoopRunner(agent,
                            guardrails=self.loop_guardrails,
                            max_iterations=self.max_iterations,
                            max_tool_calls=self.max_tool_calls)
        res = runner.run(task, context)
        return {"status": res.status, "agent": res.agent,
                "iterations": res.iterations, "final": res.final,
                "tool_calls": res.tool_calls, "reason": res.reason,
                "trace": res.trace}

    # -- spec loading -------------------------------------------------------------
    @staticmethod
    def load_spec(path: str | Path) -> dict:
        return json.loads(Path(path).read_text())
