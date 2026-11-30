"""CLI: harness validate|run-graph|run-loop <spec>"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from .agents_demo import build_graph_agents, build_loop_agents
from .guardrails import Guardrail, no_secrets, required_keys, \
    verdict_allowlist
from .harness import Harness


def build_harness() -> Harness:
    agents = {**build_graph_agents(), **build_loop_agents()}
    guardrails = [
        no_secrets(),
        verdict_allowlist(["APPROVE", "REQUEST_CHANGES", "ESCALATE"]),
    ]
    loop_guardrails = [
        no_secrets(),
        required_keys("answer"),
    ]
    return Harness(agents, guardrails=guardrails,
                   loop_guardrails=loop_guardrails,
                   max_iterations=6, max_tool_calls=12)


def _print_run(result: dict) -> None:
    print(f"status: {result['status']}")
    for r in result.get("results", []):
        mark = {"completed": "✓", "skipped": "⏭", "blocked": "🛑",
                "failed": "✗"}.get(r["status"], "?")
        print(f"  {mark} {r['node']:>20s} [{r['agent']}] {r['status']}"
              + (f" — {r['reason']}" if r.get("reason") else ""))
    if result.get("final") is not None:
        print(f"  final: {json.dumps(result['final'])[:300]}")


def main(argv=None) -> int:
    p = argparse.ArgumentParser(prog="harness",
                                description="Agent harness: graphs + loops")
    sub = p.add_subparsers(dest="cmd", required=True)

    v = sub.add_parser("validate", help="validate a graph spec (no run)")
    v.add_argument("spec", type=Path)

    g = sub.add_parser("run-graph", help="execute a graph spec")
    g.add_argument("spec", type=Path)
    g.add_argument("--json", action="store_true")

    l = sub.add_parser("run-loop", help="run an agent loop spec")
    l.add_argument("spec", type=Path)
    l.add_argument("--json", action="store_true")

    args = p.parse_args(argv)
    h = build_harness()

    if args.cmd == "validate":
        spec = Harness.load_spec(args.spec)
        rep = h.validate_graph(spec)
        print(json.dumps(rep, indent=2))
        return 0 if rep["ok"] else 1

    if args.cmd == "run-graph":
        spec = Harness.load_spec(args.spec)
        result = h.run_graph(spec)
        if args.json:
            print(json.dumps(result, indent=2, default=str))
        else:
            _print_run(result)
        return 0 if result["status"] == "completed" else 1

    # run-loop
    spec = Harness.load_spec(args.spec)
    result = h.run_loop(spec.get("agent", "researcher"),
                        spec.get("task", {}),
                        spec.get("context"))
    if args.json:
        print(json.dumps(result, indent=2, default=str))
    else:
        print(f"status: {result['status']}  iterations: {result['iterations']}"
              f"  tool_calls: {result['tool_calls']}")
        if result.get("reason"):
            print(f"reason: {result['reason']}")
        if result.get("final"):
            print(f"final: {json.dumps(result['final'], indent=2)}")
    return 0 if result["status"] == "completed" else 1


if __name__ == "__main__":
    sys.exit(main())
