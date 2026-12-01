"""incident-copilot API — FastAPI surface.

REST: incidents CRUD, run control, event replay, eval results, API-key
management. WS: /v1/ws/runs/{id}?after=N live event stream with durable
resume. Static: serves the built React SPA when web/dist exists.
"""
from __future__ import annotations

import asyncio
import json
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Optional

from fastapi import (Depends, FastAPI, HTTPException, Query, Request,
                     WebSocket, WebSocketDisconnect)
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, PlainTextResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from . import db as dbmod
from .auth import Principal, bootstrap, get_settings, hash_key, \
    new_key, require_role
from .config import Settings
from .runtime import RunManager
from .schemas import (CommentIn, HealthOut, IncidentCreate, IncidentOut,
                      IncidentPatch, KeyCreate, KeyCreated, RunOut)
from .audit import audit, list_audit
from .evalcompare import compare_runs


def create_app(settings: Optional[Settings] = None) -> FastAPI:
    settings = settings or Settings.from_env()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        bootstrap_key = bootstrap(settings)
        app.state.manager = RunManager(settings)
        app.state.settings = settings
        from .telemetry import get_hub
        hub = get_hub(lambda: settings.database_path)
        app.state.telemetry = hub
        hub.start()
        yield
        await hub.stop()

    app = FastAPI(title="incident-copilot", version="1.0.0",
                  lifespan=lifespan)
    app.state.settings = settings
    app.add_middleware(
        CORSMiddleware, allow_origins=list(settings.cors_origins),
        allow_credentials=True, allow_methods=["*"],
        allow_headers=["*"])
    from .middleware import RateLimitMiddleware, RequestIDMiddleware
    app.add_middleware(RateLimitMiddleware,
                       per_minute=settings.rate_limit_per_min)
    app.add_middleware(RequestIDMiddleware)

    mgr: RunManager = None  # bound in lifespan

    def manager(request: Request) -> RunManager:
        return request.app.state.manager

    viewer = require_role("viewer")
    operator = require_role("operator")
    admin = require_role("admin")

    # -- health -----------------------------------------------------------------
    @app.get("/healthz", response_model=HealthOut)
    def health(request: Request):
        m = request.app.state.manager
        return HealthOut(llm=settings.llm_provider or "demo-rules",
                         runs_active=sum(
                             1 for s in m._subs.values() if s))

    # -- incidents ---------------------------------------------------------------
    @app.get("/v1/incidents")
    def list_incidents(request: Request, p: Principal = Depends(viewer),
                       status: Optional[str] = Query(None)):
        return manager(request).list_incidents(status)

    @app.post("/v1/incidents", status_code=201)
    async def create_incident(body: IncidentCreate, request: Request,
                              p: Principal = Depends(operator)):
        iid = "inc-" + uuid.uuid4().hex[:10]
        now = dbmod.now()
        with dbmod.db(settings.database_path) as con:
            con.execute(
                "INSERT INTO incidents(id,title,service,severity,"
                "description,status,created_by,created_at,updated_at)"
                " VALUES(?,?,?,?,?,'new',?,?,?)",
                (iid, body.title, body.service, body.severity,
                 body.description, p.name, now, now))
        inc = manager(request).get_incident(iid)
        audit(settings, p.name, "incident.create", iid,
              {"title": body.title, "severity": body.severity})
        if body.auto_run:
            run = await manager(request).start_run(iid)
            inc["latest_run_id"] = run["id"]
        return inc

    @app.get("/v1/incidents/{iid}")
    def get_incident(iid: str, request: Request,
                     p: Principal = Depends(viewer)):
        inc = manager(request).get_incident(iid)
        if not inc:
            raise HTTPException(404, "incident not found")
        return inc

    @app.patch("/v1/incidents/{iid}")
    def patch_incident(iid: str, body: IncidentPatch, request: Request,
                       p: Principal = Depends(operator)):
        with dbmod.db(settings.database_path) as con:
            cur = con.execute("SELECT id FROM incidents WHERE id=?",
                              (iid,))
            if not cur.fetchone():
                raise HTTPException(404, "incident not found")
            sets, args = [], []
            if body.status:
                sets.append("status=?")
                args.append(body.status)
            if body.verdict is not None:
                sets.append("verdict=?")
                args.append(body.verdict)
            if not sets:
                raise HTTPException(400, "nothing to update")
            sets.append("updated_at=?")
            args += [dbmod.now(), iid]
            con.execute(f"UPDATE incidents SET {','.join(sets)} WHERE id=?",
                        args)
        audit(settings, p.name, "incident.patch", iid,
              {"fields": sorted(body.model_dump(exclude_none=True))})
        return manager(request).get_incident(iid)

    @app.post("/v1/incidents/{iid}/runs", status_code=201)
    async def start_run(iid: str, request: Request,
                        p: Principal = Depends(operator)):
        try:
            run = await manager(request).start_run(iid)
            audit(settings, p.name, "run.start", run["id"],
                  {"incident_id": iid})
            return run
        except KeyError:
            raise HTTPException(404, "incident not found")

    # -- runs + events --------------------------------------------------------------
    @app.get("/v1/runs")
    def list_runs(request: Request, p: Principal = Depends(viewer),
                  incident_id: Optional[str] = Query(None)):
        return manager(request).list_runs(incident_id)

    @app.get("/v1/runs/{rid}")
    def get_run(rid: str, request: Request,
                p: Principal = Depends(viewer)):
        run = manager(request).get_run(rid)
        if not run:
            raise HTTPException(404, "run not found")
        return run

    @app.get("/v1/runs/{rid}/events")
    def run_events(rid: str, request: Request,
                   p: Principal = Depends(viewer),
                   after: int = Query(0), limit: int = Query(500)):
        return manager(request).events_after(rid, after, limit)

    @app.post("/v1/runs/{rid}/evaluate")
    def evaluate(rid: str, request: Request,
                 p: Principal = Depends(operator)):
        from .evalgate import evaluate_run
        return evaluate_run(manager(request), rid)

    # -- eval results -----------------------------------------------------------------
    @app.get("/v1/evals")
    def eval_results(request: Request, p: Principal = Depends(viewer),
                     run_id: Optional[str] = Query(None)):
        from .evalgate import list_eval_results
        return list_eval_results(manager(request), run_id)

    # -- websocket ---------------------------------------------------------------------
    @app.websocket("/v1/ws/runs/{rid}")
    async def ws_run(websocket: WebSocket, rid: str,
                     after: int = Query(0)):
        # WS auth: ?key= or Authorization header (browsers can't set
        # headers on WS — key via query param)
        settings = websocket.app.state.settings
        raw = websocket.query_params.get("key") or ""
        auth = websocket.headers.get("authorization", "")
        if auth.lower().startswith("bearer "):
            raw = auth[7:].strip()
        with dbmod.db(settings.database_path) as con:
            row = con.execute(
                "SELECT u.role FROM api_keys k JOIN users u"
                " ON u.id=k.user_id WHERE k.key_hash=? AND k.revoked=0",
                (hash_key(raw),)).fetchone() if raw else None
        if not row:
            await websocket.close(code=4001)
            return
        await websocket.accept()
        m = websocket.app.state.manager
        q = await m.subscribe(rid, after)
        try:
            while True:
                msg = await q.get()
                await websocket.send_text(msg)
        except (WebSocketDisconnect, asyncio.CancelledError):
            pass
        finally:
            m.unsubscribe(rid, q)

    # -- api key management (admin) ------------------------------------------------------
    @app.get("/v1/me")
    def me(p: Principal = Depends(viewer)):
        return {"user": p.name, "role": p.role}

    @app.get("/v1/keys")
    def list_keys(request: Request, p: Principal = Depends(admin)):
        with dbmod.db(settings.database_path) as con:
            rows = con.execute(
                """SELECT k.id,k.key_prefix,k.label,k.revoked,k.created_at,
                          u.name AS user, u.role
                   FROM api_keys k JOIN users u ON u.id=k.user_id
                   ORDER BY k.created_at DESC""").fetchall()
            return [dict(r) for r in rows]

    @app.post("/v1/keys", status_code=201)
    def create_key(body: KeyCreate, request: Request,
                   p: Principal = Depends(admin)):
        if body.role not in ("admin", "operator", "viewer"):
            raise HTTPException(400, "invalid role")
        raw = new_key()
        with dbmod.db(settings.database_path) as con:
            row = con.execute("SELECT id FROM users WHERE name=?",
                              (body.user_name,)).fetchone()
            if row:
                uid = row["id"]
                con.execute("UPDATE users SET role=? WHERE id=?",
                            (body.role, uid))
            else:
                con.execute(
                    "INSERT INTO users(name,role,created_at)"
                    " VALUES(?,?,?)",
                    (body.user_name, body.role, dbmod.now()))
                uid = con.execute(
                    "SELECT last_insert_rowid()").fetchone()[0]
            con.execute(
                "INSERT INTO api_keys(user_id,key_hash,key_prefix,label,"
                "created_at) VALUES(?,?,?,?,?)",
                (uid, hash_key(raw), raw[:10], body.label, dbmod.now()))
        audit(settings, p.name, "key.create", raw[:10],
              {"user": body.user_name, "role": body.role})
        return KeyCreated(user=body.user_name, role=body.role,
                          api_key=raw, key_prefix=raw[:10])

    @app.delete("/v1/keys/{kid}")
    def revoke_key(kid: int, request: Request,
                   p: Principal = Depends(admin)):
        with dbmod.db(settings.database_path) as con:
            con.execute("UPDATE api_keys SET revoked=1 WHERE id=?", (kid,))
        audit(settings, p.name, "key.revoke", str(kid))
        return {"revoked": kid}


    @app.get("/v1/incidents/{iid}/evidence")
    def incident_evidence(iid: str, request: Request,
                          p: Principal = Depends(viewer)):
        inc = manager(request).get_incident(iid)
        if not inc:
            raise HTTPException(404, "incident not found")
        from .evidence import build_evidence
        return build_evidence(inc)

    # -- synthetic telemetry (realtime ops signal) -----------------------------------
    @app.get("/v1/telemetry")
    def telemetry_snapshot(request: Request,
                           p: Principal = Depends(viewer)):
        hub = request.app.state.telemetry
        return {"services": hub.snapshot(), "ticks": hub.ticks,
                "ts": dbmod.now()}

    @app.websocket("/v1/ws/telemetry")
    async def ws_telemetry(websocket: WebSocket):
        settings = websocket.app.state.settings
        raw = websocket.query_params.get("key") or ""
        auth = websocket.headers.get("authorization", "")
        if auth.lower().startswith("bearer "):
            raw = auth[7:].strip()
        with dbmod.db(settings.database_path) as con:
            row = con.execute(
                "SELECT u.role FROM api_keys k JOIN users u"
                " ON u.id=k.user_id WHERE k.key_hash=? AND k.revoked=0",
                (hash_key(raw),)).fetchone() if raw else None
        if not row:
            await websocket.close(code=4001)
            return
        await websocket.accept()
        hub = websocket.app.state.telemetry
        q = await hub.subscribe()
        try:
            while True:
                msg = await q.get()
                await websocket.send_text(msg)
        except (WebSocketDisconnect, asyncio.CancelledError):
            pass
        finally:
            hub.unsubscribe(q)

    @app.post("/v1/simulate", status_code=201)
    async def simulate(request: Request,
                       p: Principal = Depends(operator)):
        """Spawn a random synthetic incident and auto-run the graph —
        the demo 'generate load' button."""
        import random as _r
        svc = _r.choice(["payment-api", "auth", "search",
                         "checkout", "notifications", "inventory"])
        sev = _r.choices(["SEV-1", "SEV-2", "SEV-3", "SEV-4"],
                         weights=[15, 30, 40, 15])[0]
        templates = {
            "payment-api": "elevated 502s on charge endpoint",
            "auth": "login latency spike, token refresh failures",
            "search": "query timeouts under load",
            "checkout": "cart total mismatches reported",
            "notifications": "push delivery delays",
            "inventory": "stock counts drifting",
        }
        iid = "inc-" + uuid.uuid4().hex[:10]
        now = dbmod.now()
        with dbmod.db(settings.database_path) as con:
            con.execute(
                "INSERT INTO incidents(id,title,service,severity,"
                "description,status,created_by,created_at,updated_at)"
                " VALUES(?,?,?,?,?,'new',?,?,?)",
                (iid, f"{svc}: {templates[svc]}", svc, sev,
                 f"synthetic incident injected by {p.name}",
                 p.name, now, now))
        audit(settings, p.name, "incident.simulate", iid,
              {"service": svc, "severity": sev})
        run = await manager(request).start_run(iid)
        return {"incident_id": iid, "run_id": run["id"],
                "service": svc, "severity": sev}

    # -- audit trail (admin/operator) ---------------------------------------------
    @app.get("/v1/audit")
    def get_audit(p: Principal = Depends(operator),
                  limit: int = Query(200, le=1000),
                  actor: Optional[str] = Query(None)):
        return {"events": list_audit(settings, limit, actor)}

    # -- incident comments (timeline) ----------------------------------------------
    @app.get("/v1/incidents/{iid}/comments")
    def list_comments(iid: str, request: Request,
                      p: Principal = Depends(viewer)):
        if not manager(request).get_incident(iid):
            raise HTTPException(404, "incident not found")
        with dbmod.db(settings.database_path) as con:
            rows = con.execute(
                "SELECT * FROM comments WHERE incident_id=? "
                "ORDER BY id", (iid,)).fetchall()
        return {"comments": [
            {"id": r["id"], "author": r["author"], "body": r["body"],
             "created_at": r["created_at"]} for r in rows]}

    @app.post("/v1/incidents/{iid}/comments", status_code=201)
    def add_comment(iid: str, body: CommentIn, request: Request,
                    p: Principal = Depends(operator)):
        if not manager(request).get_incident(iid):
            raise HTTPException(404, "incident not found")
        with dbmod.db(settings.database_path) as con:
            cur = con.execute(
                "INSERT INTO comments(incident_id,author,body,created_at)"
                " VALUES(?,?,?,?)",
                (iid, p.name, body.body, dbmod.now()))
            cid = cur.lastrowid
        audit(settings, p.name, "comment.add", iid,
              {"comment_id": cid})
        return {"id": cid, "author": p.name, "body": body.body}

    # -- cross-run eval comparison ---------------------------------------------------
    @app.get("/v1/runs/{rid}/compare")
    def compare_run(rid: str, with_run: str = Query(...),
                    p: Principal = Depends(viewer)):
        return compare_runs(settings.database_path, rid, with_run)

    # -- postmortem export ------------------------------------------------------------
    @app.get("/v1/runs/{rid}/postmortem.md")
    def postmortem_md(rid: str, request: Request,
                      p: Principal = Depends(viewer)):
        run = manager(request).get_run(rid)
        if not run:
            raise HTTPException(404, "run not found")
        nodes = {r.get("node"): r.get("output") or {}
                 for r in (run.get("result") or {}).get("results", [])}
        inc = manager(request).get_incident(run["incident_id"]) or {}
        dec = nodes.get("decider", {})
        scout = nodes.get("scout", {})
        analyst = nodes.get("analyst", {})
        scribe = nodes.get("scribe", {})
        lines = [f"# Postmortem — {inc.get('title', run['incident_id'])}",
                 "",
                 f"- **Incident:** {run['incident_id']}",
                 f"- **Service:** {inc.get('service', 'n/a')}",
                 f"- **Severity:** {inc.get('severity', 'n/a')}",
                 f"- **Verdict:** {dec.get('verdict', 'n/a')}",
                 f"- **Run:** {rid} ({run.get('status')})", ""]
        if scout:
            lines += ["## Signals", ""]
            for sig in scout.get("signals", []) or []:
                lines.append(f"- {sig}")
            lines.append("")
            lines += [f"- failure mode: {scout.get('failure_mode_label')}",
                      f"- error rate: {scout.get('error_rate_baseline')}% → "
                      f"{scout.get('error_rate_peak')}% "
                      f"(x{scout.get('spike_ratio')})",
                      f"- est. failed requests: "
                      f"{scout.get('estimated_failed_requests')}", ""]
        if analyst:
            lines += ["## Risk analysis", ""]
            for f in analyst.get("factors", []) or []:
                lines.append(f"- {f}")
            lines += ["",
                      f"recommendation: {analyst.get('recommendation')}",
                      ""]
        if dec:
            lines += ["## Decision", "", str(dec.get("rationale",
                     dec.get("reason", ""))), ""]
        pm = scribe.get("postmortem") or {}
        res = scribe.get("resolution") or {}
        if pm:
            lines += ["## Postmortem", "", str(pm.get("summary", "")), ""]
            if pm.get("timeline"):
                lines += ["### Timeline", ""]
                for t in pm["timeline"]:
                    lines.append(f"- `{str(t.get('ts',''))[:19]}` — "
                                 f"{t.get('event','')}")
                lines.append("")
            if pm.get("impact"):
                lines += ["### Impact", ""]
                for k, v in pm["impact"].items():
                    lines.append(f"- {k}: {v}")
                lines.append("")
            if pm.get("root_cause"):
                rc = pm["root_cause"]
                lines += ["### Root cause", "",
                          str(rc.get("hypothesis", "")), ""]
                for e in rc.get("evidence", []) or []:
                    lines.append(f"- {e}")
                lines.append("")
            if pm.get("action_items"):
                lines += ["### Action items", ""]
                for a in pm["action_items"]:
                    lines.append(f"- [{a.get('owner','')}] "
                                 f"{a.get('action','')} — "
                                 f"{a.get('rationale','')}")
                lines.append("")
        if res:
            lines += ["## Resolution", "",
                      f"**verdict:** {res.get('verdict')}",
                      f"**next state:** {res.get('next_state')}",
                      f"**rationale:** {res.get('rationale')}",
                      f"**verify:** {res.get('verification_criteria')}",
                      ""]
        lines += ["---", "_Generated by incident-copilot_"]
        return PlainTextResponse("\n".join(lines),
                                 media_type="text/markdown")

    # -- static SPA ---------------------------------------------------------------------
    static = Path(settings.static_dir)
    if static.exists():
        app.mount("/assets", StaticFiles(directory=static / "assets"),
                  name="assets")

        @app.get("/{full_path:path}", include_in_schema=False)
        def spa(full_path: str):
            f = static / full_path
            if full_path and f.is_file():
                return FileResponse(f)
            return FileResponse(static / "index.html")

    return app


app = create_app()
