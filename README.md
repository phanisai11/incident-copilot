# incident-copilot

A full-stack **incident-response copilot**: declare an incident, watch a
multi-agent graph investigate it live over WebSocket, and get an
eval-gated verdict — REST API + Next.js dashboard + agent runtime +
auth + evals, deployable via Docker Compose or AWS (Terraform).

## Architecture

```
Next.js 16 (App Router, TS, Tailwind)  ── /v1/* same-origin ──►  FastAPI
   dashboard · live WS event stream                            REST + WS
        ▲                                                        │
        │                                              RunManager
        │                                         ┌──────────────┼───────────┐
        │                                    agent graph      event store   eval gate
        │                                  (vendored          (SQLite)    (agent-evals)
        │                                   harness)              │
        └──────── wss://host/v1/ws/runs/{id}?key=… ◄───────────────┘
```

- **Agent runtime** — vendored `agent-harness`: validated DAG graph
  (scout → analyst → decider → conditional escalation + planner +
  scribe), guardrails (no_secrets, verdict allowlist), deterministic
  reasoners with optional LLM swap (`LLM_PROVIDER` + key env).
- **Live streaming** — every graph node emits `node_start/node_done`
  events; persisted per-run in SQLite so `?after=seq` resumes durably.
- **Eval gate** — every completed run is auto-scored by the vendored
  `agent-evals` runner (contract metrics + severity-conditional safety
  case); verdicts surface in the UI and `/v1/evals`.
- **Auth** — API keys (`icp_…`, sha256-at-rest) with admin/operator/
  viewer roles; WS auth via `?key=`; admin UI for key lifecycle.
- **Persistence** — SQLite (WAL): users, keys, incidents, runs, events,
  eval_results.

## Quick start

```bash
# backend (dev)
cd backend && python -m venv .venv && .venv/bin/pip install -r requirements.txt
BOOTSTRAP_ADMIN_KEY=dev-key .venv/bin/python -m uvicorn app.main:app --port 8000

# frontend (dev) — proxies /v1 → :8000 via next.config rewrites
cd web && npm install && npm run dev   # http://localhost:3000
```

Sign in with `dev-key`. Declare a SEV-1 incident → watch the graph run.

## Docker Compose (prod-like, one command)

```bash
docker compose up --build
# web → http://localhost:3000   api → http://localhost:8000
```

## AWS deploy

Terraform in `infra/` — ECR + ECS Fargate (api+web sidecars) + ALB
path routing + Secrets Manager. See `infra/README.md`.

## API surface

| Endpoint | Role | Purpose |
|---|---|---|
| `POST /v1/incidents` | operator | declare incident (auto-runs graph) |
| `GET /v1/incidents[/{id}]` | viewer | list / detail |
| `POST /v1/incidents/{id}/runs` | operator | (re)run investigation |
| `GET /v1/runs/{id}/events?after=N` | viewer | durable event replay |
| `WS /v1/ws/runs/{id}?key=…&after=N` | viewer | live event stream |
| `POST /v1/runs/{id}/evaluate` | operator | manual eval-gate run |
| `GET /v1/evals` | viewer | eval verdicts |
| `GET/POST/DELETE /v1/keys` | admin | API-key lifecycle |
| `GET /v1/me` · `GET /healthz` | any | identity / health |

## Tests

```bash
cd backend && .venv/bin/python -m pytest ../tests -q   # 8 API tests
```

Covers: auth roles, SEV-1→escalate / SEV-4→resolve lifecycle, durable
event replay, eval gate, key management, incident patching.

## Docs

`docs/` — BRD, PRD, TDD, DISCOVERY (vendoring map + production paths).
