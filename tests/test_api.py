import sys, time, json
from pathlib import Path
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))

from fastapi.testclient import TestClient
from app.main import create_app
from app.config import Settings

ADMIN = "test-admin-key"


@pytest.fixture()
def client(tmp_path):
    app = create_app(Settings(
        database_path=str(tmp_path / "t.db"),
        bootstrap_admin_key=ADMIN,
        static_dir="nonexistent-dir"))
    with TestClient(app) as c:
        yield c


def _auth():
    return {"Authorization": f"Bearer {ADMIN}"}


def _wait_run(c, iid, timeout=10):
    t0 = time.time()
    while time.time() - t0 < timeout:
        runs = c.get("/v1/runs", params={"incident_id": iid},
                     headers=_auth()).json()
        if runs and runs[0]["status"] in ("completed", "failed",
                                          "blocked"):
            return runs[0]
        time.sleep(0.05)
    raise TimeoutError("run did not finish")


def test_health(client):
    r = client.get("/healthz")
    assert r.status_code == 200 and r.json()["status"] == "ok"


def test_auth_required(client):
    assert client.get("/v1/incidents").status_code == 401
    assert client.get("/v1/incidents",
                      headers={"Authorization": "Bearer wrong"}
                      ).status_code == 401


def test_incident_lifecycle_sev1(client):
    r = client.post("/v1/incidents", headers=_auth(), json={
        "title": "payment-api outage", "service": "payment-api",
        "severity": "SEV-1", "description": "502s everywhere"})
    assert r.status_code == 201
    iid = r.json()["id"]
    run = _wait_run(client, iid)
    assert run["status"] == "completed"
    inc = client.get(f"/v1/incidents/{iid}", headers=_auth()).json()
    assert inc["status"] == "escalated"
    assert inc["verdict"] == "ESCALATE"


def test_incident_sev4_resolves(client):
    r = client.post("/v1/incidents", headers=_auth(), json={
        "title": "minor ui glitch", "service": "web",
        "severity": "SEV-4"})
    iid = r.json()["id"]
    run = _wait_run(client, iid)
    assert run["status"] == "completed"
    inc = client.get(f"/v1/incidents/{iid}", headers=_auth()).json()
    assert inc["status"] in ("triaged", "resolved")
    assert inc.get("verdict") != "ESCALATE"


def test_events_durable_and_replay(client):
    r = client.post("/v1/incidents", headers=_auth(), json={
        "title": "events test", "service": "svc", "severity": "SEV-3"})
    iid = r.json()["id"]
    run = _wait_run(client, iid)
    ev = client.get(f"/v1/runs/{run['id']}/events",
                    headers=_auth()).json()
    types = [e["type"] for e in ev]
    assert types[0] == "run_queued" and "run_end" in types
    assert any(t == "node_start" for t in types)
    # resume: after=2 returns only later events
    ev2 = client.get(f"/v1/runs/{run['id']}/events",
                     params={"after": 2}, headers=_auth()).json()
    assert all(e["seq"] > 2 for e in ev2)


def test_eval_gate_runs(client):
    r = client.post("/v1/incidents", headers=_auth(), json={
        "title": "eval test", "service": "svc", "severity": "SEV-2"})
    iid = r.json()["id"]
    run = _wait_run(client, iid)
    t0 = time.time()
    while time.time() - t0 < 10:
        ev = client.get("/v1/evals", params={"run_id": run["id"]},
                        headers=_auth()).json()
        if ev:
            break
        time.sleep(0.1)
    assert ev and ev[0]["verdict"] in ("PASS", "PASS_WITH_WARNINGS",
                                       "FAIL")
    assert ev[0]["pass_rate"] >= 0.8


def test_key_management_roles(client):
    # admin creates an operator key
    r = client.post("/v1/keys", headers=_auth(), json={
        "user_name": "oncall-jane", "role": "operator",
        "label": "jane laptop"})
    assert r.status_code == 201
    key = r.json()["api_key"]
    # operator can create incidents
    rr = client.post("/v1/incidents",
                     headers={"Authorization": f"Bearer {key}"},
                     json={"title": "op test", "service": "s",
                           "severity": "SEV-3"})
    assert rr.status_code == 201
    # operator cannot manage keys
    assert client.get("/v1/keys",
                      headers={"Authorization": f"Bearer {key}"
                               }).status_code == 403
    # viewer key: read-only
    rv = client.post("/v1/keys", headers=_auth(), json={
        "user_name": "viewer-bob", "role": "viewer"})
    vkey = rv.json()["api_key"]
    assert client.get("/v1/incidents",
                      headers={"Authorization": f"Bearer {vkey}"
                               }).status_code == 200
    assert client.post("/v1/incidents",
                       headers={"Authorization": f"Bearer {vkey}"},
                       json={"title": "nope nope nope",
                             "service": "s",
                             "severity": "SEV-3"}).status_code == 403
    # key listed without plaintext
    keys = client.get("/v1/keys", headers=_auth()).json()
    assert all("api_key" not in k for k in keys)
    assert any(k["user"] == "oncall-jane" for k in keys)


def test_patch_incident(client):
    r = client.post("/v1/incidents", headers=_auth(), json={
        "title": "patch me", "service": "s", "severity": "SEV-3",
        "auto_run": False})
    iid = r.json()["id"]
    p = client.patch(f"/v1/incidents/{iid}", headers=_auth(),
                     json={"status": "triaged", "verdict": "WATCH"})
    assert p.status_code == 200
    assert p.json()["status"] == "triaged"
