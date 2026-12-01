# incident-copilot

A full-stack **incident-response copilot**: declare an incident, watch a
multi-agent graph investigate it live over WebSocket, and get an
eval-gated verdict — REST API + Next.js dashboard + agent runtime +
auth + evals, deployable via Docker Compose or AWS (Terraform).

## Architecture

```
Next.js 16 (App Router, TS, MUI + recharts) ── /v1/* ──►  FastAPI
   mission control · live WS streams                      REST + WS
        ▲                                                        │
        │                                              RunManager
        │                                         ┌──────────────┼───────────┐
        │                                    agent graph      event store   eval gate
        │                                  (vendored          (SQLite)    (agent-evals)
        │                                   harness)              │
        └──────── wss://host/v1/ws/…?key=… ◄──────────────────────┘
```

- **Agent runtime** — vendored `agent-harness`: validated DAG graph
  (scout → analyst → decider → conditional escalation + planner +
  scribe), guardrails (no_secrets, verdict allowlist), deterministic
  reasoners with optional LLM swap (`LLM_PROVIDER=anthropic|openai|
  openrouter` + key env).
- **Evidence-driven analysis** — `app/evidence.py` builds a deterministic
  per-incident evidence pack: metric series (baseline→onset→peak),
  realistic log signatures per failure mode, deploy correlation, and
  SLO error-budget math. Every agent node *computes* over it: scout
  diagnoses the failure mode, analyst scores weighted risk, planner
  emits mode-specific mitigations, scribe assembles a postmortem with
  real timeline/impact/root-cause/resolution.
- **Live streaming** — graph node events over `WS /v1/ws/runs/{id}` and
  synthetic telemetry over `WS /v1/ws/telemetry` (1 Hz per-service
  rps/error-rate/p99; open incidents elevate their service's error
  rate by severity — one coherent story); persisted per-run in SQLite
  so `?after=seq` resumes durably.
- **Eval gate** — every completed run is auto-scored by the vendored
  `agent-evals` runner (contract metrics + severity-conditional safety
  case); verdicts surface in the UI and `/v1/evals`.
- **Auth** — API keys (`icp_…`, sha256-at-rest) with admin/operator/
  viewer roles; WS auth via `?key=`; admin UI for key lifecycle.
- **Ops layer** — append-only audit log, `X-Request-ID` on every
  response, per-key rate limiting (429 + Retry-After), HMAC-signed
  escalation webhook, incident comments timeline, cross-run eval
  compare, markdown postmortem export, `POST /v1/simulate` for
  synthetic incident injection.
- **Persistence** — SQLite (WAL): users, keys, incidents, runs, events,
  comments, audit_log, eval_results.

## Quick start

```bash
# backend (dev) — venv python is 3.9; invoke via .venv/bin/python
cd backend && python -m venv .venv && .venv/bin/pip install -r requirements.txt
BOOTSTRAP_ADMIN_KEY=dev-key .venv/bin/python -m uvicorn app.main:app --port 8000

# frontend (dev) — proxies /v1 → :8000 via next.config rewrites
cd web && npm install && NEXT_PUBLIC_API_URL=http://localhost:8000 npm run dev
# → http://localhost:3000 (use -- -p 3200 if 3000 is taken)
```

Sign in with `dev-key`. Declare a SEV-1 incident → watch the graph run,
then open it: evidence pack (metrics chart, log tail, deploy correlation),
analysis & resolution card, and the full postmortem.

## Docker Compose (prod-like, one command)

```bash
docker compose up --build
# web → http://localhost:3000   api → http://localhost:8000
```

## AWS deploy

Terraform in `infra/` — ECR + ECS Fargate (api+web sidecars) + ALB
path routing + Secrets Manager. See `infra/README.md`.

## API

| Endpoint | Purpose |
|---|---|
| `GET/POST /v1/incidents` · `GET/PATCH /v1/incidents/{id}` | incident CRUD |
| `POST /v1/incidents/{id}/runs` · `GET /v1/runs[/{id}]` | agent runs |
| `GET /v1/runs/{id}/events?after=N` | durable event replay |
| `WS /v1/ws/runs/{id}?key=…&after=N` | live event stream |
| `GET /v1/evals` · `POST /v1/runs/{id}/evaluate` | eval gate results |
| `GET /v1/runs/{id}/compare?with_run=` | cross-run eval diff |
| `GET /v1/runs/{id}/postmortem.md` | markdown postmortem export |
| `GET/POST /v1/incidents/{id}/comments` | incident timeline |
| `GET /v1/incidents/{id}/evidence` | deterministic evidence pack |
| `GET /v1/telemetry` · `WS /v1/ws/telemetry` | synthetic metrics stream (1 Hz) |
| `POST /v1/simulate` | inject synthetic incident (operator) |
| `GET /v1/audit` | audit trail (operator+) |
| `GET/POST/DELETE /v1/keys` | API key management (admin) |
| `GET /healthz` | health |

**Cross-cutting:** `X-Request-ID` on every response; per-key sliding-window
rate limit (`RATE_LIMIT_PER_MIN`, default 240) → 429 + Retry-After;
append-only audit log on every mutation; HMAC-signed escalation webhook;
synthetic telemetry generator (`telemetry.py`) emits plausible per-service
rps/error-rate/p99 series — open incidents elevate their service's error
rate by severity, so live charts and agent verdicts tell one story
(`WEBHOOK_URL`/`WEBHOOK_SECRET`, Slack-compatible payload).

Roles: viewer = read, operator = run/comment, admin = keys + audit.

| `GET/POST/DELETE /v1/keys` | admin | API-key lifecycle |
| `GET /v1/me` · `GET /healthz` | any | identity / health |

## Tests

```bash
cd backend && .venv/bin/python -m pytest ../tests -q   # 13 API tests
```

Covers: auth roles, SEV-1→escalate / SEV-4→resolve lifecycle, durable
event replay, eval gate, key management, incident patching, comments
timeline, audit trail, cross-run eval compare, postmortem export,
request-ID + rate limiting, telemetry snapshot + incident simulation.

## Docs

`docs/` — BRD, PRD, TDD, DISCOVERY (vendoring map + production paths).
