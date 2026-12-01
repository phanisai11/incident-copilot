# PRD — incident-copilot v1.0

**Stack**: Python 3.12/FastAPI + SQLite · Next.js 16/React 19/TS/MUI 9 + recharts
· vendored agent-harness + agent-evals · Docker + Terraform/AWS.

## 1. Product definition
A deployable incident-response copilot: REST API + live dashboard where
each incident drives a guarded agent graph whose every step is streamed,
persisted, and eval-scored.

## 2. Architecture
```
Browser ──► Next.js (standalone, :3000)
              │ /v1/* → rewrite → api  (dev)   or ALB path-route (prod)
              └─ WS wss://host/v1/ws/runs/{id}?key=…&after=N
                    │
FastAPI (:8000) ── auth (API key → role) ──► RunManager
   ├─ incidents/runs CRUD (SQLite)
   ├─ _execute: GraphRunner(spec, on_event) in thread
   │     ├─ node_start/node_done/node_error → persist + fanout
   │     └─ result → verdict → incident status transition
   ├─ events table (run_id, seq) — durable replay
   └─ evalgate.evaluate_run → vendored EvalRunner → eval_results
```

## 3. Functional requirements

### FR-1 Incidents
- `POST /v1/incidents` (operator+): title/service/severity/description,
  `auto_run` triggers graph immediately. Severity ∈ SEV-1..4 validated.
- `GET /v1/incidents` (viewer+): filter by status, latest_run_id join.
- `PATCH /v1/incidents/{id}` (operator+): status/verdict override.

### FR-2 Agent graph (vendored harness) + evidence-driven reasoners
- Spec: scout → analyst → decider → {escalation_officer when
  verdict==ESCALATE} + planner + scribe (DAG, topo-validated).
- Node inputs via `{path}` templates; pure references return objects.
- Guardrails: `no_secrets`, `verdict_allowlist(APPROVE|
  REQUEST_CHANGES|ESCALATE)` — block → run status `blocked`.
- **Evidence pack** (`app/evidence.py`): deterministic per-incident
  dataset — metric series (baseline→onset ramp→peak→partial recovery),
  ~50 realistic log lines with per-failure-mode ERROR/WARN signatures,
  deploy correlation record, SLO error-budget burn math, impact
  estimates (failed requests, error-minutes, endpoints, deps).
- Reasoners *compute* over the pack (not canned strings):
  - scout → failure_mode diagnosis + signals (spike, budget, deploy,
    dependency, capacity, TLS, log cluster)
  - analyst → weighted risk score + human-readable factors
  - decider → verdict + rationale citing real numbers
  - escalation_officer → page payload (runbook, top signature, ack SLA)
  - planner → mitigation actions conditioned on failure_mode
  - scribe → postmortem: summary, timeline, impact, root_cause
    (hypothesis + evidence), action_items, resolution narrative
- Deterministic reasoners default; `LLM_PROVIDER=anthropic|openai|
  openrouter` wraps each reason() with a JSON-mode LLM call,
  rules-fallback on any error.
- `GET /v1/incidents/{id}/evidence` exposes the pack to the UI.

### FR-3 Live events
- `node_start/node_done/node_error/run_end/eval_verdict/run_queued` per
  run; seq monotonic; persisted to `events` table.
- WS `/v1/ws/runs/{id}?key=&after=N`: replay-then-live; slow consumers
  drop (bounded queue) and resume via `after`.
- REST `GET /v1/runs/{id}/events?after=N` — identical durable stream.

### FR-4 Eval gate (vendored agent-evals)
- Auto-runs on completed runs; manual `POST /v1/runs/{id}/evaluate`.
- Cases (custom scorers): run-completed, verdict-allowed, risk-bounded,
  postmortem-sections ⊇, scout-signals ⊆, high-severity-not-approve
  (SEV-1/2 safety case).
- Verdict PASS ≥0.99 / PASS_WITH_WARNINGS ≥0.8 / FAIL; stored +
  `eval_verdict` WS event.

### FR-5 Auth & keys
- `icp_<24hex>` keys; sha256 at rest; shown once.
- Roles viewer<operator<admin; `require_role` dependency per route.
- WS auth via `?key=` (browser WS can't set headers).
- Admin CRUD `/v1/keys`; bootstrap via `BOOTSTRAP_ADMIN_KEY` or
  generated-on-first-boot (logged once).

### FR-6 Frontend (Next.js 16, MUI 9 + recharts, dark ops theme)
- `/` mission control: KPI cards, status donut, severity bars, eval
  trend, live error-rate chart, dense incident table, Simulate button.
- `/incidents` + `/incidents/new`: filterable table, severity/status
  filters, search.
- `/incidents/[id]`: agent-graph pipeline (per-node status + expandable
  outputs), **Analysis & resolution** card (scribe postmortem:
  timeline, root cause, impact, action items, how-resolved),
  **Evidence pack** card (diagnosis chips, error-rate/p99 chart with
  onset marker, deploy correlation, blast radius, top signature, log
  tail), eval gate + cross-run compare, live EventStream, comments,
  postmortem .md download, run history.
- `/telemetry`: per-service cards + fleet-wide live chart (WS 1 Hz).
- `/audit`: audit trail table (operator+).
- `/keys` (admin): create/revoke keys, one-time secret display.
- AuthGate: API key in localStorage; 401 → re-login.

### FR-7 Ops layer
- Audit: append-only `audit_log` on every mutation (incident CRUD,
  run start/verdict, key lifecycle, comments, webhook delivery);
  `GET /v1/audit` (operator+).
- Request IDs: `X-Request-ID` honored/generated on every response.
- Rate limit: per-key sliding window (`RATE_LIMIT_PER_MIN`, default
  240) → 429 + `Retry-After`; health/docs exempt.
- Escalation webhook: on ESCALATE verdict, HMAC-SHA256-signed POST
  (`X-Copilot-Signature`, Slack-compatible) to `WEBHOOK_URL`; best-effort
  async, delivery audited; `WEBHOOK_SECRET` optional.
- Comments: `GET/POST /v1/incidents/{id}/comments` timeline.
- Eval compare: `GET /v1/runs/{id}/compare?with_run=` → per-case deltas,
  IMPROVED/REGRESSED/MIXED/NO_CHANGE.
- Postmortem export: `GET /v1/runs/{id}/postmortem.md` renders the full
  evidence-based analysis.
- Simulation: `POST /v1/simulate` injects a random incident + auto-run
  (powers the dashboard Simulate button and telemetry correlation).

### FR-8 Synthetic telemetry
- `TelemetryHub` (app/telemetry.py): per-service rps/error_rate/p99_ms
  at 1 Hz via mean-reverting random walks; open incidents elevate
  their service's error rate by severity.
- `GET /v1/telemetry` snapshot; `WS /v1/ws/telemetry?key=` live stream;
  `POST /v1/simulate` for on-demand incident injection.

## 4. Data model (SQLite, WAL)
users · api_keys(hash,prefix,revoked) · incidents(status machine:
new→investigating→{escalated|resolved|triaged}) · runs(status
queued→running→completed|failed|blocked) · events(run_id,seq PK) ·
eval_results(pass_rate,verdict,detail_json) · comments(incident_id,
author,body) · audit_log(actor,action,target,detail_json).

## 5. NFRs
- **NFR-1 Latency**: incident→verdict target <5s demo telemetry
  (measured per run; LLM path adds provider latency, bounded by
  60s timeout + fallback).
- **NFR-2 Durability**: events survive restart (SQLite); resume via seq.
- **NFR-3 Security**: hashed keys, role checks on every route, WS close
  4001 on bad key, no secrets in repo.
- **NFR-4 Bounded resources**: semaphore on concurrent runs
  (`MAX_CONCURRENT_RUNS`), WS queue cap 1000, LLM timeout 60s.
- **NFR-5 Deployability**: `docker compose up` local; Terraform →
  ECS Fargate + ALB same-origin.

## 6. Edge cases (all handled + tested)
- Bad/missing key → 401; insufficient role → 403.
- WS disconnect mid-run → events persist; reconnect `?after=` resumes.
- LLM error/timeout → rules-fallback reasoner, run still completes.
- Guardrail block → run `blocked`, incident stays investigating.
- Graph spec invalid → run `failed` with errors in result.
- Auto-eval on non-completed run → skipped (status check).
- Duplicate WS messages → client dedup by seq.

## 7. Production mapping
| Demo | Production |
|---|---|
| SQLite/WAL | Postgres (RDS) — `db.py` is the only swap point |
| synthetic evidence pack | real observability backends (logs/metrics/traces APIs) behind same pack builder |
| synthetic telemetry | Datadog/Prometheus feed → same TelemetryHub shape |
| deterministic/LLM reasoners | Bedrock/Anthropic/OpenRouter via `LLM_PROVIDER` |
| single task sidecars | ECS services per container + ALB (already path-routed) |
| eval contract cases | golden datasets + LLM-judge rubrics (evals supports both) |

## 8. Acceptance criteria
- [x] 13 API tests green (auth, lifecycle, replay, eval, keys, patch,
      comments, audit, compare, postmortem, rate-limit, telemetry)
- [x] SEV-1 → escalated/ESCALATE; SEV-4 → non-escalated
- [x] Evidence-driven analysis: failure-mode diagnosis, weighted risk,
      mode-specific mitigations, evidence-built postmortem
- [x] WS live streams (run events + telemetry) + durable `?after=` resume
- [x] eval gate auto-runs; verdicts persisted + streamed
- [x] `next build` clean; dev server proxies /v1
- [x] Dockerfiles + compose + Terraform written (Docker build verified
      by inspection; no local docker daemon)
