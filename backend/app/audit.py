"""Audit trail + outbound webhooks — the 'who did what' and 'tell the
world when it matters' layers.

Audit: append-only audit_log rows for every mutation (incident create/
patch, run start, key create/revoke). Never blocks the request path —
failures are swallowed (audit must not take down the product).

Webhooks: on ESCALATE verdicts, POST a signed JSON payload to
WEBHOOK_URL (Slack-compatible shape). HMAC-SHA256 signature in
X-Copilot-Signature; delivery is best-effort async — a dead webhook
must never fail an incident run.
"""
from __future__ import annotations

import hashlib
import hmac
import json
import time
import urllib.request
from typing import Any, Optional

from . import db as dbmod
from .config import Settings


def audit(settings: Settings, actor: str, action: str,
          target: str, detail: Optional[dict] = None) -> None:
    try:
        with dbmod.db(settings.database_path) as con:
            con.execute(
                "INSERT INTO audit_log(actor,action,target,"
                "detail_json,created_at) VALUES(?,?,?,?,?)",
                (actor, action, target,
                 json.dumps(detail or {}, default=str), dbmod.now()))
    except Exception:
        pass


def list_audit(settings: Settings, limit: int = 200,
               actor: Optional[str] = None) -> list[dict]:
    with dbmod.db(settings.database_path) as con:
        if actor:
            rows = con.execute(
                "SELECT * FROM audit_log WHERE actor=? "
                "ORDER BY id DESC LIMIT ?", (actor, limit))
        else:
            rows = con.execute(
                "SELECT * FROM audit_log ORDER BY id DESC LIMIT ?",
                (limit,))
        return [{"id": r["id"], "actor": r["actor"],
                 "action": r["action"], "target": r["target"],
                 "detail": json.loads(r["detail_json"]),
                 "created_at": r["created_at"]} for r in rows]


def _sign(body: bytes, secret: str) -> str:
    return "sha256=" + hmac.new(secret.encode(), body,
                                hashlib.sha256).hexdigest()


def notify_escalation(settings: Settings, incident: dict,
                      run: dict, verdict: str) -> bool:
    """POST escalation payload to WEBHOOK_URL. Returns True on 2xx."""
    if not settings.webhook_url:
        return False
    payload = {
        "type": "incident.escalated",
        "ts": time.time(),
        "incident": {k: incident.get(k) for k in
                     ("id", "title", "service", "severity", "status")},
        "run": {"id": run.get("id"), "status": run.get("status")},
        "verdict": verdict,
        "dashboard": settings.webhook_url.rsplit("/", 2)[0]
        if "/" in settings.webhook_url else "",
    }
    body = json.dumps(payload).encode()
    headers = {"Content-Type": "application/json"}
    if settings.webhook_secret:
        headers["X-Copilot-Signature"] = _sign(body,
                                               settings.webhook_secret)
    try:
        req = urllib.request.Request(settings.webhook_url, data=body,
                                     headers=headers, method="POST")
        with urllib.request.urlopen(req, timeout=10) as resp:
            return 200 <= resp.status < 300
    except Exception:
        return False
