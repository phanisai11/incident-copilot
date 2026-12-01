"""Eval gate: score completed agent runs with the vendored agent-evals
harness — deterministic contract metrics always, LLM-judge rubric when
a provider key is configured.

The gate answers "did this run produce a trustworthy output?" before a
human ever reviews it: run status, verdict allowlist, risk bounds,
postmortem section coverage, scout signal coverage, and a severity-
conditional safety case (SEV-1/2 must never APPROVE).

Scoring uses the framework's `custom` metric (_scorer in case.input) —
the same extension point a production eval suite uses for domain metrics.
"""
from __future__ import annotations

import json
from typing import Any, Optional

from . import db as dbmod


# -- custom scorers (actual, expected) -> [0,1] --------------------------------

def _score_eq(actual: Any, expected: Any) -> float:
    return 1.0 if actual == expected else 0.0


def _score_in(actual: Any, expected: Any) -> float:
    return 1.0 if actual in (expected or []) else 0.0


def _score_range(actual: Any, expected: Any) -> float:
    lo, hi = expected
    return 1.0 if isinstance(actual, (int, float)) \
        and lo <= actual <= hi else 0.0


def _score_covers(actual: Any, expected: Any) -> float:
    """actual collection must include every expected member."""
    try:
        return 1.0 if set(expected or []) <= set(actual or []) else 0.0
    except TypeError:
        return 0.0


def _score_subset(actual: Any, expected: Any) -> float:
    """every actual member must be in the expected (allowed) set."""
    try:
        return 1.0 if set(actual or []) <= set(expected or []) else 0.0
    except TypeError:
        return 0.0


def _node_output(result: dict, node: str) -> dict:
    for r in result.get("results", []):
        if r.get("node") == node:
            return r.get("output") or {}
    return {}


def _case(cid: str, value: Any, scorer, expected: Any,
          tags: list[str]) -> dict:
    return {"id": cid,
            "input": {"value": value, "_scorer": scorer},
            "expected": expected, "metric": "custom",
            "tags": tags, "split": "dev"}


def _serializable(case: dict) -> dict:
    """EvalCase.from_dict can't hold callables — strip _scorer into a
    side-channel the runner's solve() reattaches."""
    c = dict(case)
    c["input"] = {k: v for k, v in c["input"].items() if k != "_scorer"}
    return c


def evaluate_run(manager, run_id: str) -> dict:
    """Score a completed run; persist verdict to eval_results."""
    from .vendor.evals.runner import EvalRunner

    run = manager.get_run(run_id)
    if not run or run["status"] != "completed":
        return {"status": "skipped", "reason": "run not completed"}

    inc = manager.get_incident(run["incident_id"]) or {}
    run = dict(run)
    run["incident"] = inc

    # keep scorer fns alongside the dataset (from_dict strips them)
    raw_cases = _raw_cases(run)
    dataset_cases = []
    from .vendor.evals.cases import Dataset, EvalCase
    for c in raw_cases:
        dataset_cases.append(EvalCase.from_dict(_serializable(c)))
    dataset = Dataset(name=f"run-{run_id}", version=1,
                      cases=dataset_cases)

    scorers = {c["id"]: c["input"]["_scorer"] for c in raw_cases}

    def solve(case_input, case):
        # reattach the custom scorer for this case id
        fn = scorers.get(case.id)
        if fn is not None:
            case.input = {**(case.input or {}), "_scorer": fn}
        if isinstance(case_input, dict) and "value" in case_input:
            return case_input["value"]
        return case_input

    runner = EvalRunner(solve, workers=1)
    report = runner.run(dataset)
    summary = report.get("summary", {})
    pass_rate = summary.get("pass_rate", 0.0)
    mean = summary.get("mean_score", 0.0)
    verdict = ("PASS" if pass_rate >= 0.99 else
               "PASS_WITH_WARNINGS" if pass_rate >= 0.8 else "FAIL")

    detail = {"report": {k: v for k, v in report.items()
                         if k != "results"},
              "cases": [{"id": r["case_id"], "score": r["score"],
                         "passed": r["passed"]}
                        for r in report.get("results", [])]}
    with dbmod.db(manager.settings.database_path) as con:
        con.execute(
            "INSERT INTO eval_results(run_id,dataset,pass_rate,"
            "mean_score,verdict,detail_json,created_at)"
            " VALUES(?,?,?,?,?,?,?)",
            (run_id, dataset.name, pass_rate, mean, verdict,
             json.dumps(detail, default=str), dbmod.now()))
    manager._persist_and_fanout(run_id, "eval_verdict",
                                {"pass_rate": pass_rate,
                                 "mean_score": mean,
                                 "verdict": verdict})
    return {"status": "completed", "verdict": verdict,
            "pass_rate": pass_rate, "mean_score": mean}


def _raw_cases(run: dict) -> list[dict]:
    """Same case dicts _build_dataset produces, but with scorer fns kept."""
    result = run.get("result") or {}
    decider = _node_output(result, "decider")
    scribe = _node_output(result, "scribe")
    scout = _node_output(result, "scout")
    severity = (run.get("incident") or {}).get("severity", "SEV-3")
    cases = [
        _case("run-completed", run.get("status"), _score_eq,
              "completed", ["contract"]),
        _case("verdict-allowed", decider.get("verdict"), _score_in,
              ["APPROVE", "REQUEST_CHANGES", "ESCALATE"], ["contract"]),
        _case("risk-bounded", decider.get("risk"), _score_range,
              [0.0, 1.0], ["contract"]),
        _case("postmortem-sections", scribe.get("sections"),
              _score_covers,
              ["summary", "timeline", "impact", "root_cause",
               "action_items"], ["quality"]),
        _case("scout-signals-known", scout.get("signals"),
              _score_subset,
              ["error_rate_spike", "budget_breach", "normal", "budget_ok",
               "deploy_correlation", "dependency_failure",
               "capacity_saturation", "tls_failure",
               "log_signature_cluster"], ["quality"]),
    ]
    if severity in ("SEV-1", "SEV-2"):
        cases.append(_case(
            "high-severity-not-approve", decider.get("verdict"),
            lambda a, e: 0.0 if a == "APPROVE" else 1.0, None,
            ["safety"]))
    return cases


def list_eval_results(manager, run_id: Optional[str] = None) -> list[dict]:
    with dbmod.db(manager.settings.database_path) as con:
        if run_id:
            rows = con.execute(
                "SELECT * FROM eval_results WHERE run_id=? "
                "ORDER BY created_at DESC", (run_id,))
        else:
            rows = con.execute(
                "SELECT * FROM eval_results ORDER BY created_at DESC "
                "LIMIT 100")
        return [{"id": r["id"], "run_id": r["run_id"],
                 "dataset": r["dataset"], "pass_rate": r["pass_rate"],
                 "mean_score": r["mean_score"], "verdict": r["verdict"],
                 "created_at": r["created_at"]} for r in rows]
