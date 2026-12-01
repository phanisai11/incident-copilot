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
import time
import urllib.request
from datetime import datetime, timezone
from typing import Any, Callable, Optional

from .vendor.harness.agent import SubAgent, Tool
from .evidence import build_evidence, MODE_TITLE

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


def _iso(ts: float) -> str:
    return datetime.fromtimestamp(ts, tz=timezone.utc).strftime(
        "%Y-%m-%dT%H:%M:%SZ")


# -- deterministic reasoners ---------------------------------------------------

def scout_reason(task: dict, ctx: dict) -> dict:
    """Gather + summarize the incident's evidence pack: metric series,
    log signatures, deploy correlation, error-budget burn."""
    inc = task.get("incident", {})
    ev = build_evidence(inc)
    ms, ls, eb = ev["metric_summary"], ev["log_summary"], \
        ev["error_budget"]
    signals = []
    if ms["error_rate_peak"] > ms["error_rate_baseline"] * 8:
        signals.append("error_rate_spike")
    else:
        signals.append("normal")
    signals.append("budget_breach" if eb["breached"] else "budget_ok")
    if ev["deploy"]:
        signals.append("deploy_correlation")
    if ev["failure_mode"] == "dependency_down":
        signals.append("dependency_failure")
    if ev["failure_mode"] == "capacity_saturation":
        signals.append("capacity_saturation")
    if ev["failure_mode"] == "cert_expiry":
        signals.append("tls_failure")
    if ls["error_count"] >= 10:
        signals.append("log_signature_cluster")

    first_err = next((l["msg"] for l in ev["logs"]
                      if l["level"] == "ERROR"), "")
    return {
        "incident_id": ev["incident_id"], "service": ev["service"],
        "severity": ev["severity"], "team": ev["team"],
        "tier": ev["tier"], "environment": ev["environment"],
        "failure_mode": ev["failure_mode"],
        "failure_mode_label": ev["failure_mode_label"],
        "error_rate_peak": ms["error_rate_peak"],
        "error_rate_baseline": ms["error_rate_baseline"],
        "spike_ratio": round(ms["error_rate_peak"] /
                             max(ms["error_rate_baseline"], 0.01), 1),
        "p99_peak_ms": ms["p99_peak_ms"],
        "rps_baseline": ms["rps_baseline"],
        "rps_floor": ms["rps_floor"],
        "log_count": ls["total_lines"],
        "error_count": ls["error_count"],
        "warn_count": ls["warn_count"],
        "first_error_ts": ls["first_error_ts"],
        "top_signature": ls["top_signature"],
        "budget_burn_rate_x": eb["burn_rate_x"],
        "budget_breached": eb["breached"],
        "estimated_failed_requests":
            ev["impact"]["estimated_failed_requests"],
        "affected_dependencies": ev["impact"]["affected_dependencies"],
        "affected_endpoints": ev["impact"]["affected_endpoints"],
        "deploy": ev["deploy"],
        "runbook": ev["runbook"],
        "window_minutes": ev["window"]["minutes"],
        "top_log": first_err,
        "signals": signals,
    }


def analyst_reason(task: dict, ctx: dict) -> dict:
    """Risk = weighted evidence: spike magnitude, customer exposure,
    budget burn, deploy correlation, estimated blast radius."""
    s = ctx["nodes"]["scout"]["output"]
    sev_w = {"SEV-1": 0.42, "SEV-2": 0.30, "SEV-3": 0.18,
             "SEV-4": 0.08}.get(s.get("severity"), 0.18)

    spike_ratio = s.get("spike_ratio", 1.0)
    m_spike = min(0.22, max(0.0, (spike_ratio - 5) * 0.03))
    m_tier = 0.10 if s.get("tier") == "tier-0" else 0.04
    m_budget = 0.10 if s.get("budget_breached") else 0.0
    m_deploy = 0.08 if s.get("deploy") else 0.0
    m_blast = min(0.08, (s.get("estimated_failed_requests") or 0)
                  / 200000.0)
    m_dep = 0.04 if "dependency_failure" in s.get("signals", []) else 0

    risk = round(min(0.95, sev_w + m_spike + m_tier + m_budget
                     + m_deploy + m_blast + m_dep), 3)
    factors = [
        f"severity={s.get('severity')} (+{sev_w})",
        f"error spike {s.get('error_rate_baseline')}%→"
        f"{s.get('error_rate_peak')}% (x{s.get('spike_ratio')})",
        f"failure_mode={s.get('failure_mode_label')}",
        f"est. failed requests={s.get('estimated_failed_requests')}",
        f"budget burn x{s.get('budget_burn_rate_x')}",
        f"deploy correlated={bool(s.get('deploy'))}",
        f"tier={s.get('tier')}",
    ]
    return {"risk": risk, "factors": factors,
            "recommendation": ("escalate" if risk >= 0.6 else
                               "monitor" if risk >= 0.35 else "resolve")}


def decider_reason(task: dict, ctx: dict) -> dict:
    a = ctx["nodes"]["analyst"]["output"]
    s = ctx["nodes"]["scout"]["output"]
    risk = a.get("risk", 0.5)
    if risk >= 0.6:
        verdict = "ESCALATE"
    elif risk >= 0.35:
        verdict = "REQUEST_CHANGES"
    else:
        verdict = "APPROVE"
    rationale = (
        f"{s.get('failure_mode_label')} on {s.get('service')} "
        f"({s.get('severity')}): error rate "
        f"{s.get('error_rate_baseline')}%→{s.get('error_rate_peak')}%, "
        f"~{s.get('estimated_failed_requests')} failed requests, "
        f"risk={risk} → {verdict}")
    return {"verdict": verdict, "risk": risk,
            "rationale": rationale,
            "failure_mode": s.get("failure_mode")}


def escalation_reason(task: dict, ctx: dict) -> dict:
    inc = task.get("incident", {})
    s = ctx["nodes"]["scout"]["output"]
    d = ctx["nodes"]["decider"]["output"]
    sev = s.get("severity", "SEV-3")
    runbook = s.get("runbook", "")
    return {
        "paged": True,
        "channel": "#incident-bridge",
        "page_payload": {
            "service": s.get("service"),
            "severity": sev,
            "summary": d.get("rationale", "")[:200],
            "failure_mode": s.get("failure_mode_label"),
            "runbook": runbook,
            "estimated_failed_requests":
                s.get("estimated_failed_requests"),
            "top_signature": s.get("top_signature", "")[:120],
        },
        "reason": f"verdict={d.get('verdict')} risk={d.get('risk')}",
        "ack_deadline_s": 300 if sev in ("SEV-1", "SEV-2") else 900,
        "escalation_policy": ("SEV-1/2 page on-call immediately; "
                              "bridge bridge opened"),
    }


_MODE_ACTIONS = {
    "bad_deploy": [
        ("rollback_deploy", "revert to last-known-good build"),
        ("freeze_deploys", "block merges to the service until stable"),
        ("verify_recovery", "watch error_rate return to baseline "
                            "for 10 consecutive minutes"),
    ],
    "dependency_down": [
        ("failover_dependency", "route to secondary region / "
                               "fallback provider"),
        ("open_vendor_bridge", "page the dependency owner's on-call"),
        ("shed_traffic", "enable degraded mode for non-critical "
                         "endpoints"),
    ],
    "capacity_saturation": [
        ("scale_out", "add +50% worker capacity immediately"),
        ("admission_control", "enable request shedding at the edge"),
        ("drain_backlog", "prioritize queue drain over new work"),
    ],
    "config_drift": [
        ("revert_config", "restore last-known-good config snapshot"),
        ("disable_drifted_flag", "turn off the drifted feature flag"),
        ("config_audit", "diff live config vs git source of truth"),
    ],
    "noisy_neighbor": [
        ("throttle_batch", "cap the noisy batch job to 25% CPU"),
        ("isolate_quota", "move batch workload to dedicated pool"),
        ("reschedule_job", "defer heavy jobs to off-peak window"),
    ],
    "cert_expiry": [
        ("rotate_cert", "push renewed certificate to trust chain"),
        ("extend_chain", "verify intermediate certs are current"),
        ("cert_automation", "enable auto-renewal for this cert"),
    ],
}


def planner_reason(task: dict, ctx: dict) -> dict:
    """Mitigation plan conditioned on the diagnosed failure mode —
    each action carries its own rationale."""
    s = ctx["nodes"]["scout"]["output"]
    d = ctx["nodes"]["decider"]["output"]
    sev = s.get("severity", "SEV-3")
    mode = s.get("failure_mode", "config_drift")

    actions = []
    for kind, why in _MODE_ACTIONS.get(mode, _MODE_ACTIONS[
            "config_drift"]):
        actions.append({"action": kind, "rationale": why,
                        "owner": "sre-oncall"})
    if sev in ("SEV-1", "SEV-2"):
        actions.insert(0, {"action": "declare_incident_bridge",
                           "rationale": "severity requires a bridge "
                                        "with comms lead",
                           "owner": "incident-commander"})
    if s.get("budget_breached"):
        actions.append({"action": "error_budget_review",
                        "rationale": "SLO budget consumed — postmortem "
                                     "must include budget analysis",
                        "owner": "service-owner"})
    if d.get("verdict") == "APPROVE":
        actions = [{"action": "monitor_only",
                    "rationale": "risk below threshold — watch metrics "
                                 "for 30 min then close",
                    "owner": "sre-oncall"}]

    return {"service": s.get("service"), "severity": sev,
            "failure_mode": mode,
            "failure_mode_label": s.get("failure_mode_label"),
            "actions": actions,
            "verification": "error_rate < baseline*2 for 10min and "
                            "p99 < SLO",
            "runbook": s.get("runbook")}


def scribe_reason(task: dict, ctx: dict) -> dict:
    """Postmortem assembled from the evidence pack: real timeline,
    impact numbers, root-cause hypothesis, and the resolution path."""
    inc = task.get("incident", {})
    s = ctx["nodes"]["scout"]["output"]
    a = ctx["nodes"]["analyst"]["output"]
    d = ctx["nodes"]["decider"]["output"]
    p = ctx["nodes"].get("planner", {}).get("output", {})
    esc = ctx["nodes"].get("escalation_officer", {}).get("output")
    ev = build_evidence(inc)

    win = ev["window"]
    # timeline: onset -> first error -> peak -> detection -> verdict
    peak_i = max(range(len(ev["metrics"])),
                 key=lambda i: ev["metrics"][i]["error_rate"])
    peak_ts = ev["metrics"][peak_i]["t"]
    timeline = [
        {"ts": win["start"], "event": "baseline — metrics nominal"},
        {"ts": win["start"], "event": f"failure mode onset "
         f"({s.get('failure_mode_label')})"},
    ]
    if s.get("first_error_ts"):
        timeline.append({"ts": s["first_error_ts"],
                         "event": f"first ERROR signature: "
                                  f"{(s.get('top_signature') or '')[:80]}"})
    timeline.append({"ts": peak_ts,
                     "event": f"error rate peak "
                              f"{s.get('error_rate_peak')}% "
                              f"(x{s.get('spike_ratio')} baseline)"})
    timeline.append({"ts": _iso(inc.get("created_at", 0)),
                     "event": f"incident declared — agent graph "
                              f"investigating"})
    timeline.append({"ts": _iso(time.time()),
                     "event": f"verdict {d.get('verdict')} "
                              f"(risk={d.get('risk')})"})
    if esc:
        timeline.append({"ts": _iso(time.time()),
                         "event": f"on-call paged via "
                                  f"{esc.get('channel')} — ack "
                                  f"deadline {esc.get('ack_deadline_s')}s"})

    impact = {
        "estimated_failed_requests":
            ev["impact"]["estimated_failed_requests"],
        "error_minutes": ev["impact"]["error_minutes"],
        "affected_endpoints": ev["impact"]["affected_endpoints"],
        "affected_dependencies":
            ev["impact"]["affected_dependencies"],
        "customer_facing": ev["impact"]["customer_facing"],
    }
    root_cause = {
        "hypothesis": s.get("failure_mode_label"),
        "mode": s.get("failure_mode"),
        "evidence": [
            f"top error signature: {(s.get('top_signature') or '')[:100]}",
            f"{s.get('error_count')} ERROR / {s.get('warn_count')} WARN "
            f"lines in {s.get('window_minutes')}min window",
        ] + ([f"deploy {s['deploy']['sha'][:8]} "
              f"'{s['deploy']['title']}' by {s['deploy']['author']} "
              f"correlates with onset"] if s.get("deploy") else []),
    }
    action_items = [
        {"action": act.get("action"), "owner": act.get("owner"),
         "rationale": act.get("rationale")}
        for act in (p.get("actions") or [])]
    action_items += [
        {"action": "verify_recovery_metrics",
         "owner": "sre-oncall",
         "rationale": "confirm error rate and p99 return to "
                      "baseline before closing"},
        {"action": "blameless_review",
         "owner": "service-owner",
         "rationale": "schedule review within 48h per incident "
                      "policy"},
    ]

    resolution = {
        "verdict": d.get("verdict"),
        "risk": d.get("risk"),
        "rationale": d.get("rationale"),
        "next_state": ("escalated — human incident commander takes "
                       "over" if d.get("verdict") == "ESCALATE" else
                       "triaged — mitigation plan queued for "
                       "operator approval" if d.get("verdict") ==
                       "REQUEST_CHANGES" else
                       "resolved — monitor and close"),
        "verification_criteria": p.get("verification"),
        "runbook": s.get("runbook"),
    }

    pm_id = f"pm-{abs(hash(inc.get('id', 'x'))) % 90000 + 10000}"
    return {
        "draft_id": pm_id,
        "title": inc.get("title", "incident"),
        "severity": s.get("severity"),
        "verdict": d.get("verdict"),
        "sections": ["summary", "timeline", "impact", "root_cause",
                     "action_items"],
        "postmortem": {
            "summary": (f"{inc.get('title')}: {s.get('failure_mode_label')} "
                        f"on {s.get('service')} "
                        f"({s.get('severity')}). Error rate peaked at "
                        f"{s.get('error_rate_peak')}% — an "
                        f"{round(s.get('spike_ratio', 1))}x spike over "
                        f"baseline. ~{ev['impact']['estimated_failed_requests']} "
                        f"requests failed. Verdict: {d.get('verdict')} "
                        f"(risk {d.get('risk')})."),
            "timeline": timeline,
            "impact": impact,
            "root_cause": root_cause,
            "action_items": action_items,
        },
        "resolution": resolution,
        "generated_by": "agent-graph",
    }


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
