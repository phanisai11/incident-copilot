"""Cross-run eval comparison — regression detection between two runs
of the same incident (or any two runs).

Uses the per-case scores persisted in eval_results.detail_json:
deltas per case, pass-count transitions, and an overall verdict
(IMPROVED / REGRESSED / MIXED / NO_CHANGE) — the same semantics as
agent-evals' compare, scoped to stored results (no re-execution).
"""
from __future__ import annotations

import json
from typing import Optional

from . import db as dbmod


def _latest_eval(con, run_id: str) -> Optional[dict]:
    r = con.execute(
        "SELECT * FROM eval_results WHERE run_id=? "
        "ORDER BY id DESC LIMIT 1", (run_id,)).fetchone()
    if not r:
        return None
    return {"run_id": r["run_id"], "dataset": r["dataset"],
            "pass_rate": r["pass_rate"], "mean_score": r["mean_score"],
            "verdict": r["verdict"],
            "cases": {c["id"]: c for c in
                      json.loads(r["detail_json"]).get("cases", [])}}


def compare_runs(settings_db_path: str, run_a: str,
                 run_b: str) -> dict:
    """Compare eval results of run_a (baseline) vs run_b (candidate)."""
    with dbmod.db(settings_db_path) as con:
        a = _latest_eval(con, run_a)
        b = _latest_eval(con, run_b)
    if not a or not b:
        return {"status": "missing_eval",
                "reason": "both runs need completed eval_results"}

    ids = sorted(set(a["cases"]) | set(b["cases"]))
    deltas = []
    regressions = improvements = 0
    for cid in ids:
        ca, cb = a["cases"].get(cid), b["cases"].get(cid)
        sa = ca["score"] if ca else None
        sb = cb["score"] if cb else None
        if sa is None or sb is None:
            continue
        d = round(sb - sa, 4)
        if d < -1e-9:
            regressions += 1
        elif d > 1e-9:
            improvements += 1
        deltas.append({"case": cid, "baseline": sa, "candidate": sb,
                       "delta": d})

    mean_delta = round(b["mean_score"] - a["mean_score"], 4)
    if regressions and not improvements:
        verdict = "REGRESSED"
    elif improvements and not regressions:
        verdict = "IMPROVED"
    elif regressions or improvements:
        verdict = "MIXED"
    else:
        verdict = "NO_CHANGE"

    return {
        "status": "completed",
        "baseline": {"run_id": run_a, "pass_rate": a["pass_rate"],
                     "mean_score": a["mean_score"], "verdict": a["verdict"]},
        "candidate": {"run_id": run_b, "pass_rate": b["pass_rate"],
                      "mean_score": b["mean_score"], "verdict": b["verdict"]},
        "mean_delta": mean_delta,
        "improvements": improvements, "regressions": regressions,
        "case_deltas": deltas, "verdict": verdict,
    }
