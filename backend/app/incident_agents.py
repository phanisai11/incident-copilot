"""Incident-domain agents on the vendored harness primitives.

Agents: scout (telemetry gather) → analyst (risk) → decider (verdict)
→ mitigation_planner → scribe (postmortem). Escalation officer runs
only when the decider verdict is ESCALATE (conditional graph edges).

Deterministic reasoners are the default so the whole product runs
offline; set LLM_PROVIDER=anthropic|openai|openrouter (+ key env) and
each agent's reason() is wrapped to ask the model for the same dict
shape — the graph/guardrails/evals don't change.
"""
from __future__ import annotations

import json
import os
import urllib.request
from typing import Any, Callable, Optional

from .vendor.harness.agent import SubAgent, Tool

# -- mock observability backend (deterministic, seeded per incident) ---------

def fetch_logs(service: str, window: str = "15m",
               seed: str = "") -> dict:
    """Simulated log query — deterministic per (service, seed)."""
    sev_boost = sum(ord(c) for c in seed) % 3
    base = [
        f"ERROR {service} upstream timeout after 3000ms",
        f"WARN  {service} retry budget 80% consumed",
        f"ERROR {service} circuit breaker OPEN",
    ]
    lines = base[sev_boost:] + base[:sev_boost]
    return {"service": service, "window": window,
            "lines": lines[: 2 + sev_boost], "count": 2 + sev_boost,
            "source": "mock-observability"}


def query_metrics(metric: str, service: str,
                  seed: str = "") -> dict:
    """Simulated metrics — error rate spikes correlate with severity."""
    n = sum(ord(c) for c in seed) % 4
    spike = 4.0 + n * 3.0
    return {"metric": metric, "service": service,
            "points": [{"t": "T-10m", "v": round(0.4 + n * 0.1, 2)},
                       {"t": "T-5m", "v": spike},
                       {"t": "T-0m", "v": round(spike * 0.9, 2)}],
            "source": "mock-observability"}


def check_error_budget(service: str, seed: str = "") -> dict:
    consumed = 30 + (sum(ord(c) for c in seed) % 60)
    return {"service": service,
            "budget_consumed_pct": consumed,
            "breached": consumed >= 80,
            "source": "mock-observability"}


def page_oncall(service: str, severity: str) -> dict:
    return {"paged": True, "service": service, "severity": severity,
            "channel": "#incident-bridge", "source": "mock-pagerduty"}


def draft_postmortem(title: str, severity: str,
                     summary: str = "") -> dict:
    return {"title": title, "severity": severity,
            "sections": ["summary", "timeline", "impact",
                         "root_cause", "action_items"],
            "draft_id": f"pm-{abs(hash(title)) % 9000 + 1000}",
            "source": "mock-docs"}


OBSERVABILITY_TOOLS = {
    "fetch_logs": Tool("fetch_logs", fetch_logs,
                       "Query service logs for a time window"),
    "query_metrics": Tool("query_metrics", query_metrics,
                          "Query a metric series for a service"),
    "check_error_budget": Tool("check_error_budget",
                               check_error_budget,
                               "Check remaining error budget"),
    "page_oncall": Tool("page_oncall", page_oncall,
                        "Page the on-call engineer"),
    "draft_postmortem": Tool("draft_postmortem", draft_postmortem,
                             "Draft a postmortem document"),
}

# -- optional LLM reasoner ----------------------------------------------------

def _llm_chat_json(system: str, prompt: str,
                   provider: str, model: str) -> Optional[dict]:
    """Non-streaming chat call → parsed JSON dict, or None on failure.
    Providers: openai-compatible (openai/openrouter) or anthropic."""
    try:
        if provider in ("openai", "openrouter"):
            base = ("https://openrouter.ai/api/v1"
                    if provider == "openrouter"
                    else "https://api.openai.com/v1")
            key = os.environ.get(
                "OPENROUTER_API_KEY" if provider == "openrouter"
                else "OPENAI_API_KEY", "")
            if not key:
                return None
            body = {"model": model or "gpt-4o-mini", "stream": False,
                    "messages": [{"role": "system", "content": system},
                                 {"role": "user", "content": prompt}]}
            req = urllib.request.Request(
                f"{base}/chat/completions",
                data=json.dumps(body).encode(),
                headers={"Content-Type": "application/json",
                         "Authorization": f"Bearer {key}"},
                method="POST")
            with urllib.request.urlopen(req, timeout=60) as r:
                obj = json.loads(r.read())
            text = obj["choices"][0]["message"]["content"]
        elif provider == "anthropic":
            key = os.environ.get("ANTHROPIC_API_KEY", "")
            if not key:
                return None
            body = {"model": model or "claude-sonnet-4-5",
                    "max_tokens": 1024,
                    "system": system,
                    "messages": [{"role": "user", "content": prompt}]}
            req = urllib.request.Request(
                "https://api.anthropic.com/v1/messages",
                data=json.dumps(body).encode(),
                headers={"Content-Type": "application/json",
                         "x-api-key": key,
                         "anthropic-version": "2023-06-01"},
                method="POST")
            with urllib.request.urlopen(req, timeout=60) as r:
                obj = json.loads(r.read())
            text = "".join(b.get("text", "") for b in
                           obj.get("content", []))
        else:
            return None
        # tolerate ```json fences
        text = text.strip()
        if text.startswith("```"):
            text = text.split("```", 2)[1]
            text = text[4:] if text.startswith("json") else text
        return json.loads(text)
    except Exception:  # noqa: BLE001 — LLM failure falls back to rules
        return None


def maybe_llm_reason(system: str, prompt_fn: Callable[[dict, dict], str],
                     fallback: Callable[[dict, dict], dict],
                     provider: str, model: str) -> Callable:
    """Wrap a deterministic reasoner: try LLM first, fall back on failure."""
    if not provider:
        return fallback

    def reason(task: dict, ctx: dict) -> dict:
        out = _llm_chat_json(system, prompt_fn(task, ctx),
                             provider, model)
        if isinstance(out, dict) and out:
            out["_reasoner"] = f"llm:{provider}"
            return out
        res = fallback(task, ctx)
        res["_reasoner"] = "rules-fallback"
        return res

    return reason


# -- deterministic reasoners ---------------------------------------------------

def scout_reason(task: dict, ctx: dict) -> dict:
    inc = task.get("incident", {})
    iid = inc.get("id", "?")
    svc, sev = inc.get("service", "unknown"), inc.get("severity", "SEV-3")
    logs = fetch_logs(svc, seed=svc + iid)
    metrics = query_metrics("error_rate", svc, seed=svc + iid)
    budget = check_error_budget(svc, seed=svc + iid)
    spike = max(p["v"] for p in metrics["points"])
    return {"incident_id": iid, "service": svc, "severity": sev,
            "error_rate_peak": spike,
            "log_count": logs["count"],
            "budget_consumed_pct": budget["budget_consumed_pct"],
            "budget_breached": budget["breached"],
            "top_log": logs["lines"][0] if logs["lines"] else "",
            "signals": ["error_rate_spike" if spike > 3 else "normal",
                        "budget_breach" if budget["breached"]
                        else "budget_ok"]}


def analyst_reason(task: dict, ctx: dict) -> dict:
    s = ctx["nodes"]["scout"]["output"]
    sev_w = {"SEV-1": 0.5, "SEV-2": 0.35, "SEV-3": 0.2,
             "SEV-4": 0.1}.get(s.get("severity"), 0.2)
    # severity dominates; telemetry modulates within a bounded band so a
    # SEV-4 can never escalate on metric noise alone
    signal = min(0.30, s.get("error_rate_peak", 0) * 0.02) \
        + (0.10 if s.get("budget_breached") else 0)
    risk = round(min(0.95, sev_w + signal), 3)
    return {"risk": risk,
            "factors": [f"severity={s.get('severity')}",
                        f"error_rate_peak={s.get('error_rate_peak')}",
                        f"budget_breached={s.get('budget_breached')}"],
            "recommendation": ("escalate" if risk >= 0.6 else
                               "monitor" if risk >= 0.35 else "resolve")}


def decider_reason(task: dict, ctx: dict) -> dict:
    a = ctx["nodes"]["analyst"]["output"]
    risk = a.get("risk", 0.5)
    if risk >= 0.6:
        verdict = "ESCALATE"
    elif risk >= 0.35:
        verdict = "REQUEST_CHANGES"
    else:
        verdict = "APPROVE"
    return {"verdict": verdict, "risk": risk,
            "rationale": a.get("recommendation", "")}


def escalation_reason(task: dict, ctx: dict) -> dict:
    inc = task.get("incident", {})
    s = ctx["nodes"]["scout"]["output"]
    page = page_oncall(inc.get("service", "?"),
                       inc.get("severity", "SEV-3"))
    return {"paged": page["paged"], "channel": page["channel"],
            "reason": f"verdict=ESCALATE risk={s.get('error_rate_peak')}",
            "ack_deadline_s": 300}


def planner_reason(task: dict, ctx: dict) -> dict:
    s = ctx["nodes"]["scout"]["output"]
    sev = s.get("severity", "SEV-3")
    actions = ["capture timeline", "freeze deploys for service",
               "page service owner"]
    if sev in ("SEV-1", "SEV-2"):
        actions.insert(0, "declare incident bridge")
    if s.get("budget_breached"):
        actions.append("initiate error-budget review")
    return {"service": s.get("service"), "severity": sev,
            "actions": actions}


def scribe_reason(task: dict, ctx: dict) -> dict:
    inc = task.get("incident", {})
    d = ctx["nodes"]["decider"]["output"]
    pm = draft_postmortem(inc.get("title", "incident"),
                          inc.get("severity", "SEV-3"),
                          summary=f"verdict={d.get('verdict')}")
    return {"draft_id": pm["draft_id"], "title": pm["title"],
            "severity": pm["severity"], "sections": pm["sections"],
            "verdict": d.get("verdict")}


def build_incident_agents(provider: str = "", model: str = ""
                          ) -> dict[str, SubAgent]:
    """Agent registry; LLM-wrapped when provider configured."""
    def wrap(name, system, prompt_fn, fallback):
        return maybe_llm_reason(system, prompt_fn, fallback,
                                provider, model)

    scout_prompt = lambda t, c: (
        "You are an SRE scout. Given this incident JSON, respond with a "
        "JSON object: {incident_id, service, severity, error_rate_peak,"
        " log_count, budget_consumed_pct, budget_breached, top_log,"
        " signals:[..]}. Incident: " + json.dumps(t.get("incident", {})))
    analyst_prompt = lambda t, c: (
        "Score incident risk 0-1 from scout output, reply JSON "
        "{risk, factors:[], recommendation}. Scout: "
        + json.dumps(c["nodes"]["scout"]["output"]))
    decider_prompt = lambda t, c: (
        "Issue verdict APPROVE|REQUEST_CHANGES|ESCALATE from analyst "
        "output, reply JSON {verdict, risk, rationale}. Analyst: "
        + json.dumps(c["nodes"]["analyst"]["output"]))

    return {
        "scout": SubAgent(
            name="scout", role="Telemetry gatherer",
            goal="Collect logs/metrics/budget signals for the incident",
            reason=wrap("scout",
                        "You are a meticulous SRE scout. Output only JSON.",
                        scout_prompt, scout_reason),
            tools=[OBSERVABILITY_TOOLS["fetch_logs"],
                   OBSERVABILITY_TOOLS["query_metrics"],
                   OBSERVABILITY_TOOLS["check_error_budget"]]),
        "analyst": SubAgent(
            name="analyst", role="Risk analyst",
            goal="Score risk and recommend a response level",
            reason=wrap("analyst",
                        "You are a risk analyst. Output only JSON.",
                        analyst_prompt, analyst_reason)),
        "decider": SubAgent(
            name="decider", role="Decision officer",
            goal="Issue APPROVE / REQUEST_CHANGES / ESCALATE verdict",
            reason=wrap("decider",
                        "You are a decisive incident commander. "
                        "Output only JSON.",
                        decider_prompt, decider_reason)),
        "escalation_officer": SubAgent(
            name="escalation_officer", role="Escalation",
            goal="Page on-call when the verdict is ESCALATE",
            reason=escalation_reason,
            tools=[OBSERVABILITY_TOOLS["page_oncall"]]),
        "planner": SubAgent(
            name="planner", role="Mitigation planner",
            goal="Produce concrete mitigation actions",
            reason=planner_reason),
        "scribe": SubAgent(
            name="scribe", role="Report writer",
            goal="Draft the postmortem",
            reason=scribe_reason,
            tools=[OBSERVABILITY_TOOLS["draft_postmortem"]]),
    }


def incident_graph_spec(incident: dict) -> dict:
    """DAG: scout → analyst → decider → {escalation_officer?} +
    planner + scribe. Escalation gated on decider verdict."""
    return {
        "name": "incident-response",
        "inputs": {"incident": incident},
        "nodes": [
            {"id": "scout", "agent": "scout",
             "input": {"incident": "{inputs.incident}"}},
            {"id": "analyst", "agent": "analyst",
             "input": {"incident": "{inputs.incident}"}},
            {"id": "decider", "agent": "decider",
             "input": {"incident": "{inputs.incident}"}},
            {"id": "escalation_officer", "agent": "escalation_officer",
             "input": {"incident": "{inputs.incident}"},
             "when": "nodes.decider.output.verdict == 'ESCALATE'"},
            {"id": "planner", "agent": "planner",
             "input": {"incident": "{inputs.incident}"}},
            {"id": "scribe", "agent": "scribe",
             "input": {"incident": "{inputs.incident}"}},
        ],
        "edges": [
            {"from": "scout", "to": "analyst"},
            {"from": "analyst", "to": "decider"},
            {"from": "decider", "to": "escalation_officer"},
            {"from": "decider", "to": "planner"},
            {"from": "decider", "to": "scribe"},
        ],
    }
