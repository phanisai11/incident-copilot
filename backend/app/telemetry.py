"""Synthetic telemetry — realtime ops signal for the dashboard.

Generates plausible per-service metrics (request rate, error rate,
p99 latency) with mean-reverting random walks. Services with open
incidents get elevated, severity-correlated error rates so the live
charts tell the same story as the incident data.

Two surfaces:
  GET  /v1/telemetry          — snapshot of recent points per service
  WS   /v1/ws/telemetry?key=  — 1 Hz broadcast of new points

State: module-level TelemetryHub started in the FastAPI lifespan;
subscribers get bounded queues (slow consumers drop oldest, never
block the tick loop).
"""
from __future__ import annotations

import asyncio
import json
import math
import random
import time
from collections import defaultdict, deque

SERVICES = ["payment-api", "auth", "search", "checkout",
            "notifications", "inventory"]

# per-service baseline (rps, err%, p99 ms)
BASELINE = {
    "payment-api":    (420, 0.4, 180),
    "auth":           (610, 0.2, 95),
    "search":         (880, 0.6, 140),
    "checkout":       (310, 0.5, 220),
    "notifications":  (540, 0.3, 110),
    "inventory":      (260, 0.2, 85),
}
SEV_ERR_MULT = {"SEV-1": 14.0, "SEV-2": 7.0, "SEV-3": 3.0, "SEV-4": 1.5}
HISTORY = 120          # ~2 min at 1 Hz
MAX_SUBSCRIBERS = 64


class TelemetryHub:
    def __init__(self, db_path_getter):
        self._db_path = db_path_getter
        self._state = {s: {"rps": b[0] * random.uniform(0.9, 1.1),
                           "err": b[1] * random.uniform(0.7, 1.4),
                           "p99": b[2] * random.uniform(0.85, 1.2)}
                       for s, b in BASELINE.items()}
        self._history: dict[str, deque] = {
            s: deque(maxlen=HISTORY) for s in SERVICES}
        self._subs: dict[asyncio.Queue, None] = {}
        self._task: asyncio.Task | None = None
        self.ticks = 0

    # -- lifecycle -------------------------------------------------------------
    def start(self) -> None:
        if self._task is None or self._task.done():
            self._task = asyncio.create_task(self._loop())

    async def stop(self) -> None:
        if self._task:
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass

    # -- subscribers -------------------------------------------------------------
    async def subscribe(self) -> asyncio.Queue:
        if len(self._subs) >= MAX_SUBSCRIBERS:
            raise RuntimeError("too many telemetry subscribers")
        q: asyncio.Queue = asyncio.Queue(maxsize=300)
        self._subs[q] = None
        # seed with a snapshot so late joiners render immediately
        try:
            q.put_nowait(json.dumps(
                {"type": "telemetry_snapshot", "services": self.snapshot()}))
        except asyncio.QueueFull:
            pass
        return q

    def unsubscribe(self, q: asyncio.Queue) -> None:
        self._subs.pop(q, None)

    # -- data --------------------------------------------------------------------
    def _open_incidents(self) -> dict[str, str]:
        """service -> highest open severity (None-safe)."""
        try:
            import sqlite3
            con = sqlite3.connect(self._db_path())
            try:
                rows = con.execute(
                    "SELECT service, severity FROM incidents "
                    "WHERE status NOT IN ('resolved')").fetchall()
            finally:
                con.close()
            out: dict[str, str] = {}
            for svc, sev in rows:
                if svc not in out or sev < out[svc]:
                    out[svc] = sev
            return out
        except Exception:
            return {}

    def _tick_once(self) -> dict:
        """Advance all series one step; returns the broadcast payload."""
        now = time.time()
        incidents = self._open_incidents()
        points = []
        for svc, (brps, berr, bp99) in BASELINE.items():
            st = self._state[svc]
            # mean-reverting random walk toward baseline
            st["rps"] += (brps - st["rps"]) * 0.08 \
                + random.gauss(0, brps * 0.02)
            st["rps"] = max(brps * 0.5, st["rps"])
            target_err = berr * SEV_ERR_MULT.get(
                incidents.get(svc, ""), 1.0)
            st["err"] += (target_err - st["err"]) * 0.15 \
                + random.gauss(0, max(0.05, target_err * 0.1))
            st["err"] = max(0.01, st["err"])
            # latency spikes when error rate is elevated
            lat_target = bp99 * (1 + st["err"] / max(berr, 0.1) * 0.6)
            st["p99"] += (lat_target - st["p99"]) * 0.1 \
                + random.gauss(0, bp99 * 0.03)
            st["p99"] = max(bp99 * 0.6, st["p99"])
            pt = {"service": svc, "ts": now,
                  "rps": round(st["rps"], 1),
                  "error_rate": round(st["err"], 2),
                  "p99_ms": round(st["p99"], 0),
                  "incident": incidents.get(svc)}
            self._history[svc].append(pt)
            points.append(pt)
        self.ticks += 1
        return {"type": "telemetry", "ts": now, "points": points}

    def snapshot(self, limit: int | None = None) -> dict:
        """Recent history per service for REST clients."""
        n = limit or HISTORY
        return {svc: [dict(p) for p in list(dq)[-n:]]
                for svc, dq in self._history.items()}

    # -- broadcast loop ------------------------------------------------------------
    async def _loop(self) -> None:
        # pre-fill history so charts aren't empty on first paint
        for _ in range(30):
            self._tick_once()
            await asyncio.sleep(0)  # let subscribers attach first
        while True:
            payload = json.dumps(self._tick_once())
            for q in list(self._subs):
                try:
                    q.put_nowait(payload)
                except asyncio.QueueFull:
                    # drop oldest, keep newest — slow consumer never
                    # stalls the tick loop
                    try:
                        q.get_nowait()
                        q.put_nowait(payload)
                    except (asyncio.QueueEmpty, asyncio.QueueFull):
                        pass
            await asyncio.sleep(1.0)


_hub: TelemetryHub | None = None


def get_hub(settings_db_path) -> TelemetryHub:
    global _hub
    if _hub is None:
        _hub = TelemetryHub(settings_db_path)
    return _hub
