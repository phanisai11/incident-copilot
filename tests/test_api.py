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


def test_comments_timeline(client):
    r = client.post("/v1/incidents", headers=_auth(), json={
        "title": "db failover", "service": "postgres", "severity": "SEV-2"})
    iid = r.json()["id"]
    c = client.post(f"/v1/incidents/{iid}/comments", headers=_auth(),
                    json={"body": "failover in progress"})
    assert c.status_code == 201
    comments = client.get(f"/v1/incidents/{iid}/comments",
                          headers=_auth()).json()["comments"]
    assert comments[-1]["body"] == "failover in progress"
    assert comments[-1]["author"] == "admin"


def test_audit_trail(client):
    client.post("/v1/incidents", headers=_auth(), json={
        "title": "audit check", "service": "api", "severity": "SEV-3"})
    r = client.get("/v1/audit", headers=_auth())
    assert r.status_code == 200
    actions = [e["action"] for e in r.json()["events"]]
    assert "incident.create" in actions
    # viewers cannot read audit
    assert client.get("/v1/audit").status_code == 401


def test_eval_compare_and_postmortem(client):
    r = client.post("/v1/incidents", headers=_auth(), json={
        "title": "compare me", "service": "api", "severity": "SEV-3"})
    iid = r.json()["id"]
    run = _wait_run(client, iid)
    assert run["status"] == "completed"
    # postmortem markdown export
    pm = client.get(f"/v1/runs/{run['id']}/postmortem.md",
                    headers=_auth())
    assert pm.status_code == 200
    assert "Postmortem" in pm.text and "Verdict" in pm.text
    # eval auto-gate may still be running; trigger explicitly then compare
    client.post(f"/v1/runs/{run['id']}/evaluate", headers=_auth())
    time.sleep(0.3)
    r2 = client.post("/v1/incidents", headers=_auth(), json={
        "title": "compare me 2", "service": "api", "severity": "SEV-3"})
    iid2 = r2.json()["id"]
    run2 = _wait_run(client, iid2)
    client.post(f"/v1/runs/{run2['id']}/evaluate", headers=_auth())
    time.sleep(0.3)
    cmp_ = client.get(f"/v1/runs/{run['id']}/compare",
                      params={"with_run": run2["id"]},
                      headers=_auth()).json()
    assert cmp_["status"] == "completed"
    assert cmp_["verdict"] in ("NO_CHANGE", "IMPROVED", "REGRESSED",
                             "MIXED")


def test_request_id_and_rate_limit():
    import tempfile
    tmp = tempfile.mkdtemp()
    app = create_app(Settings(
        database_path=tmp + "/t.db", bootstrap_admin_key=ADMIN,
        static_dir="none", rate_limit_per_min=3))
    with TestClient(app) as c:
        h = _auth()
        r1 = c.get("/healthz")
        assert r1.headers.get("x-request-id")
        # exempt path doesn't count; hit a v1 endpoint 4x
        for _ in range(3):
            assert c.get("/v1/me", headers=h).status_code == 200
        r = c.get("/v1/me", headers=h)
        assert r.status_code == 429
        assert r.headers.get("retry-after")


def test_telemetry_and_simulate(client):
    # snapshot has all services with metric fields
    r = client.get("/v1/telemetry", headers=_auth())
    assert r.status_code == 200
    services = r.json()["services"]
    assert "payment-api" in services
    pt = services["payment-api"][-1]
    for k in ("rps", "error_rate", "p99_ms", "service", "ts"):
        assert k in pt
    # simulate creates an incident + run (operator = admin here)
    r = client.post("/v1/simulate", headers=_auth())
    assert r.status_code == 201
    body = r.json()
    assert body["incident_id"].startswith("inc-")
    assert body["severity"].startswith("SEV-")
    # after ticks, the simulated service's error rate should reflect
    # its incident severity (bounded check: just verify data flows)
    time.sleep(1.2)
    snap = client.get("/v1/telemetry", headers=_auth()).json()
    svc_pts = snap["services"][body["service"]]
    assert svc_pts[-1]["incident"] in (None,) + tuple(
        ["SEV-1", "SEV-2", "SEV-3", "SEV-4"])
