"""Run lifecycle: queue → execute agent graph → stream events → persist.

Events are durable (sqlite `events` table, seq per run) so WS clients
can resume with ?after=seq and REST polling works identically. Live
fanout goes to in-process asyncio subscribers.
"""
from __future__ import annotations

import asyncio
import json
import time
import uuid
from typing import Any, Optional

from . import db as dbmod
from .config import Settings
from .incident_agents import (build_incident_agents, incident_graph_spec)
from .vendor.harness.graphs import GraphRunner
from .vendor.harness.guardrails import (no_secrets, required_keys,
                                        verdict_allowlist)


class RunManager:
    def __init__(self, settings: Settings):
        self.settings = settings
        self._subs: dict[str, set[asyncio.Queue]] = {}
        self._sema = asyncio.Semaphore(settings.max_concurrent_runs)
        self._seq: dict[str, int] = {}
        self.agents = build_incident_agents(settings.llm_provider,
                                            settings.llm_model)
        self.guardrails = [
            no_secrets(),
            required_keys("verdict"),          # final outputs only? no —
            # applied per node output below via target filter
        ]
        # required_keys targets "final" by default in harness semantics;
        # GraphRunner checks all guardrails per node — use a tolerant set:
        self.guardrails = [no_secrets(),
                           verdict_allowlist(["APPROVE", "REQUEST_CHANGES",
                                              "ESCALATE"], key="verdict")]

    # -- queries ---------------------------------------------------------------
    def list_incidents(self, status: Optional[str] = None) -> list[dict]:
        with dbmod.db(self.settings.database_path) as con:
            q = """SELECT i.*,
                 (SELECT id FROM runs r WHERE r.incident_id=i.id
                  ORDER BY r.created_at DESC LIMIT 1) AS latest_run_id
                 FROM incidents i"""
            args: tuple = ()
            if status:
                q += " WHERE i.status=?"
                args = (status,)
            q += " ORDER BY i.created_at DESC LIMIT 200"
            return [dict(r) for r in con.execute(q, args)]

    def get_incident(self, iid: str) -> Optional[dict]:
        with dbmod.db(self.settings.database_path) as con:
            r = con.execute("SELECT * FROM incidents WHERE id=?",
                            (iid,)).fetchone()
            return dict(r) if r else None

    def list_runs(self, incident_id: Optional[str] = None) -> list[dict]:
        with dbmod.db(self.settings.database_path) as con:
            if incident_id:
                rows = con.execute(
                    "SELECT * FROM runs WHERE incident_id=? "
                    "ORDER BY created_at DESC", (incident_id,))
            else:
                rows = con.execute(
                    "SELECT * FROM runs ORDER BY created_at DESC "
                    "LIMIT 100")
            return [self._run_out(r) for r in rows]

    def get_run(self, rid: str) -> Optional[dict]:
        with dbmod.db(self.settings.database_path) as con:
            r = con.execute("SELECT * FROM runs WHERE id=?",
                            (rid,)).fetchone()
            return self._run_out(r) if r else None

    def events_after(self, rid: str, after: int = 0,
                     limit: int = 500) -> list[dict]:
        with dbmod.db(self.settings.database_path) as con:
            rows = con.execute(
                "SELECT seq,type,ts,payload FROM events "
                "WHERE run_id=? AND seq>? ORDER BY seq LIMIT ?",
                (rid, after, limit)).fetchall()
            return [{"seq": r["seq"], "type": r["type"], "ts": r["ts"],
                     "payload": json.loads(r["payload"])} for r in rows]

    @staticmethod
    def _run_out(r) -> dict:
        return {"id": r["id"], "incident_id": r["incident_id"],
                "kind": r["kind"], "status": r["status"],
                "result": json.loads(r["result_json"])
                if r["result_json"] else None,
                "error": r["error"], "started_at": r["started_at"],
                "finished_at": r["finished_at"],
                "created_at": r["created_at"]}

    # -- run lifecycle ------------------------------------------------------------
    async def start_run(self, incident_id: str,
                        kind: str = "graph") -> dict:
        inc = self.get_incident(incident_id)
        if not inc:
            raise KeyError(incident_id)
        rid = uuid.uuid4().hex[:12]
        with dbmod.db(self.settings.database_path) as con:
            con.execute(
                "INSERT INTO runs(id,incident_id,kind,status,created_at)"
                " VALUES(?,?,?,'queued',?)",
                (rid, incident_id, kind, dbmod.now()))
            con.execute(
                "UPDATE incidents SET status='investigating',"
                " updated_at=? WHERE id=?", (dbmod.now(), incident_id))
        self._emit_queued(rid, incident_id)
        from .audit import audit
        audit(self.settings, actor=inc.get("created_by", "system"),
              action="run.start", target=rid,
              detail={"incident_id": incident_id, "kind": kind})
        asyncio.create_task(self._execute(rid, incident_id, inc))
        return self.get_run(rid)

    def _emit_queued(self, rid: str, incident_id: str) -> None:
        self._persist_and_fanout(rid, "run_queued",
                                 {"incident_id": incident_id})

    async def _execute(self, rid: str, incident_id: str,
                       inc: dict) -> None:
        async with self._sema:
            try:
                self._loop = asyncio.get_running_loop()
                self._set_status(rid, "running")
                spec = incident_graph_spec(inc)
                runner = GraphRunner(self.agents, self.guardrails)

                def on_event(ev: dict) -> None:
                    # called from worker thread → hop to loop for fanout
                    asyncio.run_coroutine_threadsafe(
                        self._node_event(rid, ev), self._loop)

                result = await asyncio.to_thread(
                    runner.run, spec, on_event)

                status = {"completed": "completed",
                          "blocked": "blocked"}.get(
                    result["status"], "failed")
                verdict = self._extract_verdict(result)
                self._finish(rid, incident_id, status, result, verdict)
            except Exception as e:  # noqa: BLE001
                self._finish(rid, incident_id, "failed", None,
                             error=f"{type(e).__name__}: {e}")

    async def _node_event(self, rid: str, ev: dict) -> None:
        self._persist_and_fanout(rid, ev["event"], ev)

    def _extract_verdict(self, result: dict) -> Optional[str]:
        for r in result.get("results", []):
            if r.get("node") == "decider" and r.get("output"):
                return r["output"].get("verdict")
        return None

    def _set_status(self, rid: str, status: str) -> None:
        with dbmod.db(self.settings.database_path) as con:
            con.execute("UPDATE runs SET status=? WHERE id=?",
                        (status, rid))

    def _finish(self, rid: str, incident_id: str, status: str,
                result: Optional[dict], verdict: Optional[str] = None,
                error: Optional[str] = None) -> None:
        escalated = False
        with dbmod.db(self.settings.database_path) as con:
            con.execute(
                "UPDATE runs SET status=?, result_json=?, error=?,"
                " started_at=COALESCE(started_at,?),"
                " finished_at=? WHERE id=?",
                (status, dbmod.dumps(result) if result else None,
                 error, dbmod.now(), dbmod.now(), rid))
            if verdict:
                con.execute(
                    "UPDATE incidents SET verdict=?, updated_at=?"
                    " WHERE id=?", (verdict, dbmod.now(), incident_id))
            if status == "completed" and verdict == "ESCALATE":
                con.execute(
                    "UPDATE incidents SET status='escalated',"
                    " updated_at=? WHERE id=?",
                    (dbmod.now(), incident_id))
                escalated = True
            elif status == "completed" and verdict == "APPROVE":
                con.execute(
                    "UPDATE incidents SET status='resolved',"
                    " updated_at=? WHERE id=? AND status='investigating'",
                    (dbmod.now(), incident_id))
            elif status == "completed":
                # REQUEST_CHANGES / unknown → back to human triage
                con.execute(
                    "UPDATE incidents SET status='triaged',"
                    " updated_at=? WHERE id=? AND status='investigating'",
                    (dbmod.now(), incident_id))
        # audit AFTER the write txn commits — audit() opens its own
        # connection and would deadlock on our lock otherwise
        if verdict:
            from .audit import audit
            audit(self.settings, actor="agent-runtime",
                  action="run.verdict", target=rid,
                  detail={"incident_id": incident_id,
                          "verdict": verdict})
        self._persist_and_fanout(
            rid, "run_end",
            {"status": status, "verdict": verdict, "error": error})
        if status == "completed":
            # auto eval-gate the completed run (non-blocking)
            try:
                from .evalgate import evaluate_run
                asyncio.ensure_future(self._eval_bg(rid))
            except RuntimeError:
                pass
        if escalated:
            self._notify_escalation(incident_id, rid, verdict)

    def _notify_escalation(self, incident_id: str, rid: str,
                           verdict: str) -> None:
        """Best-effort webhook — never blocks or fails the run."""
        try:
            inc = self.get_incident(incident_id) or {}
            run = self.get_run(rid) or {}
            from .audit import notify_escalation
            ok = notify_escalation(self.settings, inc, run, verdict)
            from .audit import audit
            audit(self.settings, actor="webhook",
                  action="escalation.notify", target=rid,
                  detail={"delivered": ok})
        except Exception:
            pass

    async def _eval_bg(self, rid: str) -> None:
        from .evalgate import evaluate_run
        await asyncio.to_thread(evaluate_run, self, rid)

    # -- event persistence + fanout ------------------------------------------------

    def _persist_and_fanout(self, rid: str, etype: str,
                            payload: dict) -> None:
        seq = self._seq.get(rid, 0) + 1
        self._seq[rid] = seq
        ts = time.time()
        try:
            with dbmod.db(self.settings.database_path) as con:
                con.execute(
                    "INSERT INTO events(run_id,seq,type,ts,payload)"
                    " VALUES(?,?,?,?,?)",
                    (rid, seq, etype, ts, dbmod.dumps(payload)))
        except Exception:
            pass  # event persistence is best-effort; fanout still happens
        msg = json.dumps({"seq": seq, "type": etype, "ts": ts,
                          "payload": payload})
        for q in list(self._subs.get(rid, set())):
            try:
                q.put_nowait(msg)
            except asyncio.QueueFull:
                pass  # slow consumer — client can resume via ?after=

    # -- websocket subscriptions -----------------------------------------------------
    async def subscribe(self, rid: str,
                        after: int = 0) -> asyncio.Queue:
        q: asyncio.Queue = asyncio.Queue(maxsize=1000)
        self._subs.setdefault(rid, set()).add(q)
        # replay missed durable events
        for ev in self.events_after(rid, after):
            q.put_nowait(json.dumps(ev))
        return q

    def unsubscribe(self, rid: str, q: asyncio.Queue) -> None:
        self._subs.get(rid, set()).discard(q)
