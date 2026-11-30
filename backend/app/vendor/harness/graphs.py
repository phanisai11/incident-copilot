"""Graph layer: validated DAG execution of subagents.

A graph spec (JSON):
{
  "name": "incident-response",
  "nodes": [{"id": "scout", "agent": "scout", "input": {...},
             "when": "optional expr"}],
  "edges": [{"from": "scout", "to": "analyst",
             "when": "optional expr on blackboard"}]
}

Validation (before any execution):
  - unique node ids, known agent refs
  - edges reference existing nodes
  - acyclic (topological sort succeeds)
  - every node reachable from an entry node (in-degree 0)
  - `when` expressions parse under the safe evaluator

Execution: topological order; node input supports {path.to.value}
templates resolved against the blackboard; edge `when` conditions gate
their target (all incoming conditions must pass).
"""
from __future__ import annotations

import ast
import operator
from dataclasses import dataclass, field
from typing import Any, Callable, Optional

# -- safe expression evaluator (subset: names, attrs, literals, compare,
#    and/or/not, arithmetic) -----------------------------------------------
_CMP = {ast.Eq: operator.eq, ast.NotEq: operator.ne, ast.Lt: operator.lt,
        ast.LtE: operator.le, ast.Gt: operator.gt, ast.GtE: operator.ge}
_BOOL = {ast.And: all, ast.Or: any}
_ARITH = {ast.Add: operator.add, ast.Sub: operator.sub,
          ast.Mult: operator.mul, ast.Div: operator.truediv}


class ExprError(Exception):
    pass


def _resolve(path: str, ctx: dict) -> Any:
    """'nodes.a.output.x' → ctx lookup; bare names → ctx[name]."""
    cur: Any = ctx
    for part in path.split("."):
        if isinstance(cur, dict):
            cur = cur.get(part)
        else:
            return None
        if cur is None:
            return None
    return cur


def eval_expr(expr: str, ctx: dict) -> Any:
    """Evaluate a guarded expression. Only attribute-free names and
    dotted lookups into ctx are allowed — no calls, no subscripts."""
    try:
        tree = ast.parse(expr, mode="eval")
    except SyntaxError as e:
        raise ExprError(f"parse error: {e}")

    def ev(node):
        if isinstance(node, ast.Expression):
            return ev(node.body)
        if isinstance(node, ast.Constant):
            return node.value
        if isinstance(node, ast.Name):
            return ctx.get(node.id)
        if isinstance(node, ast.Attribute):
            base = ev(node.value)
            if base is None:
                return None
            if isinstance(base, dict):
                return base.get(node.attr)
            return getattr(base, node.attr, None)
        if isinstance(node, ast.Compare) and len(node.ops) == 1 \
                and type(node.ops[0]) in _CMP:
            return _CMP[type(node.ops[0])](ev(node.left), ev(node.comparators[0]))
        if isinstance(node, ast.BoolOp) and type(node.op) in _BOOL:
            vals = [ev(v) for v in node.values]
            return _BOOL[type(node.op)](vals)
        if isinstance(node, ast.UnaryOp) and isinstance(node.op, ast.Not):
            return not ev(node.operand)
        if isinstance(node, ast.BinOp) and type(node.op) in _ARITH:
            return _ARITH[type(node.op)](ev(node.left), ev(node.right))
        raise ExprError(f"disallowed: {ast.dump(node)[:60]}")

    try:
        return ev(tree)
    except ExprError:
        raise
    except Exception as e:
        raise ExprError(str(e))


# -- spec validation ---------------------------------------------------------
@dataclass
class ValidationReport:
    ok: bool
    errors: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    topo_order: list[str] = field(default_factory=list)
    entry_nodes: list[str] = field(default_factory=list)


def validate_spec(spec: dict, known_agents: Optional[set] = None) -> ValidationReport:
    rep = ValidationReport(ok=True)
    nodes = spec.get("nodes") or []
    edges = spec.get("edges") or []

    if not nodes:
        rep.errors.append("spec has no nodes")
        rep.ok = False
        return rep

    ids = [n.get("id") for n in nodes]
    if any(not i for i in ids):
        rep.errors.append("node missing 'id'")
    if len(ids) != len(set(ids)):
        rep.errors.append("duplicate node ids")
    id_set = set(ids)

    if known_agents:
        for n in nodes:
            if n.get("agent") not in known_agents:
                rep.errors.append(
                    f"node {n.get('id')!r} references unknown agent "
                    f"{n.get('agent')!r}")
    else:
        for n in nodes:
            if not n.get("agent"):
                rep.errors.append(f"node {n.get('id')!r} missing 'agent'")

    adj: dict[str, list[str]] = {i: [] for i in id_set}
    indeg: dict[str, int] = {i: 0 for i in id_set}
    incoming: dict[str, list[dict]] = {i: [] for i in id_set}
    for e in edges:
        a, b = e.get("from"), e.get("to")
        if a not in id_set or b not in id_set:
            rep.errors.append(f"edge references unknown node: {a} -> {b}")
            continue
        adj[a].append(b)
        indeg[b] += 1
        incoming[b].append(e)
        if e.get("when"):
            try:
                ast.parse(e["when"], mode="eval")
            except SyntaxError as ex:
                rep.errors.append(f"edge {a}->{b} bad when expr: {ex}")

    # topo sort (Kahn) — detects cycles
    order, queue = [], [i for i in id_set if indeg[i] == 0]
    indeg2 = dict(indeg)
    while queue:
        n = queue.pop(0)
        order.append(n)
        for m in adj[n]:
            indeg2[m] -= 1
            if indeg2[m] == 0:
                queue.append(m)
    if len(order) != len(id_set):
        rep.errors.append("graph has a cycle — not a DAG")
    rep.topo_order = order
    rep.entry_nodes = [i for i in id_set if indeg[i] == 0]

    if not rep.entry_nodes:
        rep.errors.append("no entry node (every node has an incoming edge)")

    # reachability from entries
    seen, stack = set(), list(rep.entry_nodes)
    while stack:
        n = stack.pop()
        if n in seen:
            continue
        seen.add(n)
        stack.extend(adj[n])
    unreachable = id_set - seen
    if unreachable:
        rep.warnings.append(f"unreachable nodes: {sorted(unreachable)}")

    rep.ok = not rep.errors
    return rep


# -- template resolution ------------------------------------------------------
import re as _re
_PH = _re.compile(r"\{([^{}]+)\}")


def resolve_templates(obj: Any, ctx: dict) -> Any:
    if isinstance(obj, str):
        # pure reference "{a.b.c}" → the object itself (not str(v));
        # embedded "x {a.b} y" → string interpolation
        m = _PH.fullmatch(obj.strip())
        if m:
            return _resolve(m.group(1).strip(), ctx)
        def sub(m):
            v = _resolve(m.group(1).strip(), ctx)
            return "" if v is None else str(v)
        return _PH.sub(sub, obj)
    if isinstance(obj, dict):
        return {k: resolve_templates(v, ctx) for k, v in obj.items()}
    if isinstance(obj, list):
        return [resolve_templates(v, ctx) for v in obj]
    return obj


# -- runner -------------------------------------------------------------------
@dataclass
class NodeResult:
    node: str
    agent: str
    status: str            # completed | skipped | failed | blocked
    output: dict = field(default_factory=dict)
    reason: str = ""


class GraphRunner:
    def __init__(self, agents: dict, guardrails=None):
        self.agents = agents
        self.guardrails = guardrails or []

    def _edge_conditions_pass(self, node_id: str, incoming: dict,
                              blackboard: dict) -> tuple[bool, str]:
        """All incoming edge `when` exprs must evaluate truthy."""
        for e in incoming.get(node_id, []):
            w = e.get("when")
            if not w:
                continue
            try:
                val = eval_expr(w, blackboard)
            except ExprError as ex:
                return False, f"when expr error on {e.get('from')}→{node_id}: {ex}"
            if not val:
                return False, f"edge condition false: {w}"
        return True, ""

    def run(self, spec: dict,
            on_event: Optional[Callable[[dict], None]] = None) -> dict:
        rep = validate_spec(spec, set(self.agents))
        if not rep.ok:
            return {"status": "invalid_spec", "errors": rep.errors,
                    "trace": []}

        blackboard: dict[str, Any] = {
            "spec": spec.get("name", "graph"),
            "inputs": spec.get("inputs", {}),
            "nodes": {},
        }
        nodes = {n["id"]: n for n in spec["nodes"]}
        incoming: dict[str, list[dict]] = {}
        for e in spec.get("edges", []):
            incoming.setdefault(e["to"], []).append(e)

        results: list[NodeResult] = []
        trace: list[dict] = []
        halted = False

        for nid in rep.topo_order:
            if halted:
                break
            node = nodes[nid]
            # node-level when
            if node.get("when"):
                try:
                    if not eval_expr(node["when"], blackboard):
                        results.append(NodeResult(nid, node["agent"],
                                                  "skipped",
                                                  reason="node when=false"))
                        trace.append({"node": nid, "event": "skipped"})
                        continue
                except ExprError as ex:
                    results.append(NodeResult(nid, node["agent"], "failed",
                                              reason=f"when expr: {ex}"))
                    halted = True
                    break
            # incoming edge conditions
            ok, why = self._edge_conditions_pass(nid, incoming, blackboard)
            if not ok:
                results.append(NodeResult(nid, node["agent"], "skipped",
                                          reason=why))
                trace.append({"node": nid, "event": "skipped",
                              "reason": why})
                continue

            agent = self.agents[node["agent"]]
            task = resolve_templates(node.get("input", {}), blackboard)
            if on_event:
                on_event({"node": nid, "agent": node["agent"],
                          "event": "node_start"})
            ar = agent.run(task, blackboard)
            if on_event:
                on_event({"node": nid, "agent": node["agent"],
                          "event": "node_error" if ar.error
                          else "node_done",
                          "error": ar.error})
            trace.append({"node": nid, "agent": node["agent"],
                          "event": "error" if ar.error else "done",
                          "error": ar.error})
            if ar.error:
                results.append(NodeResult(nid, node["agent"], "failed",
                                          reason=ar.error))
                halted = True
                break
            # guardrails on node output
            blocked = None
            for g in self.guardrails:
                r = g.check(ar.output, blackboard)
                if r and g.severity == "block":
                    blocked = f"[{g.name}] {r}"
                    break
            if blocked:
                results.append(NodeResult(nid, node["agent"], "blocked",
                                          output=ar.output, reason=blocked))
                halted = True
                break
            blackboard["nodes"][nid] = {"agent": node["agent"],
                                        "output": ar.output}
            results.append(NodeResult(nid, node["agent"], "completed",
                                      output=ar.output))

        status = ("blocked" if any(r.status == "blocked" for r in results)
                  else "failed" if any(r.status == "failed" for r in results)
                  else "completed")
        return {"status": status, "spec": spec.get("name"),
                "results": [{"node": r.node, "agent": r.agent,
                             "status": r.status, "reason": r.reason,
                             "output": r.output} for r in results],
                "blackboard": {k: v for k, v in blackboard.items()
                               if k != "spec"},
                "trace": trace}
