"""Demo agents for the harness — deterministic reasoners.

Each reason(task, context) plays the role an LLM would. The graph crew
mirrors a real incident workflow; the loop agent demonstrates iterative
tool use. Swap reason() for llm_reasoner() in production.
"""
from __future__ import annotations

from .agent import SubAgent, Tool
from .tools import TOOL_REGISTRY


def _tool(name):
    spec = TOOL_REGISTRY[name]
    return Tool(name=name, fn=spec["fn"], description=spec["description"])


# -- graph crew: incident response -------------------------------------------

def scout_reason(task: dict, ctx: dict) -> dict:
    """Gathers facts: reads the incident file from the sandbox."""
    doc = task.get("doc", "incident.txt")
    try:
        text = _tool("read_file").call(path=doc)
    except Exception as e:
        text = f"(unavailable: {e})"
    stats = _tool("text_stats").call(text=text)
    sev = "high" if "SEV-1" in text or "outage" in text.lower() else "medium"
    return {"doc": doc, "severity": sev, "stats": stats,
            "excerpt": text[:200]}


def analyst_reason(task: dict, ctx: dict) -> dict:
    scout = ctx["nodes"]["scout"]["output"]
    sev = scout.get("severity", "medium")
    risk = {"high": 0.9, "medium": 0.5, "low": 0.2}.get(sev, 0.5)
    return {"risk": risk, "factors": [f"severity={sev}",
            f"doc={scout.get('doc')}"]}


def decider_reason(task: dict, ctx: dict) -> dict:
    risk = ctx["nodes"]["analyst"]["output"]["risk"]
    if risk >= 0.8:
        verdict = "ESCALATE"
    elif risk >= 0.4:
        verdict = "REQUEST_CHANGES"
    else:
        verdict = "APPROVE"
    return {"verdict": verdict, "risk": risk}


def escalation_reason(task: dict, ctx: dict) -> dict:
    dec = ctx["nodes"]["decider"]["output"]
    return {"page": "oncall-primary", "reason": dec["verdict"],
            "risk": dec["risk"], "note": "paged via bridge"}


def scribe_reason(task: dict, ctx: dict) -> dict:
    parts = []
    for nid, node in ctx["nodes"].items():
        parts.append(f"{nid}: {node['output']}")
    return {"summary": " | ".join(parts)[:500],
            "nodes_completed": len(ctx["nodes"])}


def build_graph_agents() -> dict[str, SubAgent]:
    return {
        "scout": SubAgent(name="scout", role="Fact gatherer",
                          goal="Read the incident doc, extract severity",
                          reason=scout_reason,
                          tools=[_tool("read_file"), _tool("text_stats")]),
        "analyst": SubAgent(name="analyst", role="Risk analyst",
                            goal="Score risk from scout findings",
                            reason=analyst_reason),
        "decider": SubAgent(name="decider", role="Decision officer",
                            goal="Issue APPROVE/REQUEST_CHANGES/ESCALATE",
                            reason=decider_reason),
        "escalation_officer": SubAgent(
            name="escalation_officer", role="Escalation",
            goal="Page on-call when verdict is ESCALATE",
            reason=escalation_reason),
        "scribe": SubAgent(name="scribe", role="Report writer",
                           goal="Summarize the run for stakeholders",
                           reason=scribe_reason),
    }


# -- loop agent: iterative researcher ----------------------------------------

def researcher_reason(task: dict, ctx: dict) -> dict:
    """Scripted ReAct policy: read doc → stats → final answer.

    Uses history length as the state machine — exactly what an LLM
    policy would do with real reasoning."""
    hist = ctx.get("history", [])
    doc = task.get("doc", "notes.txt")

    if not hist:
        return {"thought": "read the source doc",
                "action": {"tool": "read_file", "args": {"path": doc}}}
    if len(hist) == 1:
        text = hist[0]["observation"]
        return {"thought": "get text stats",
                "action": {"tool": "text_stats",
                           "args": {"text": text[:2000]}}}
    return {"thought": "enough evidence — answer",
            "final": {"answer": f"Based on {doc}: "
                      f"{hist[-1]['observation']}",
                      "doc": doc, "tool_calls": len(hist)}}


def build_loop_agents() -> dict[str, SubAgent]:
    return {
        "researcher": SubAgent(
            name="researcher", role="Iterative researcher",
            goal="Answer a question using bounded tool calls",
            reason=researcher_reason,
            tools=[_tool("read_file"), _tool("text_stats"),
                   _tool("calculator"), _tool("get_time")]),
    }
