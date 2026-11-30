# PRD — incident-copilot v1.0

**Stack**: Python 3.12/FastAPI + SQLite · Next.js 16/React 19/TS/Tailwind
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

### FR-2 Agent graph (vendored harness)
- Spec: scout → analyst → decider → {escalation_officer when
  verdict==ESCALATE} + planner + scribe (DAG, topo-validated).
- Node inputs via `{path}` templates; pure references return objects.
- Guardrails: `no_secrets`, `verdict_allowlist(APPROVE|
  REQUEST_CHANGES|ESCALATE)` — block → run status `blocked`.
- Deterministic reasoners default; `LLM_PROVIDER` wraps each reason()
  with a JSON-mode LLM call, rules-fallback on any error.
- Mock observability tools: fetch_logs/query_metrics/check_error_budget/
  page_oncall/draft_postmortem — deterministic per (service, incident).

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

### FR-6 Frontend (Next.js 16)
- `/` incidents dashboard: filter, create form, status/verdict badges.
- `/incidents/[id]`: graph node results, postmortem draft, live
  EventStream (native WS, dedup by seq), eval verdicts, 2s poll while
  runs active.
- `/keys` (admin): create/revoke keys, one-time secret display.
- AuthGate: API key in localStorage; 401 → re-login.

## 4. Data model (SQLite, WAL)
users · api_keys(hash,prefix,revoked) · incidents(status machine:
new→investigating→{escalated|resolved|triaged}) · runs(status
queued→running→completed|failed|blocked) · events(run_id,seq PK) ·
eval_results(pass_rate,verdict,detail_json).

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
| mock observability | Datadog/PagerDuty/Opsgenie adapters behind same tool fns |
| deterministic/LLM reasoners | Bedrock/Anthropic/OpenRouter via `LLM_PROVIDER` |
| single task sidecars | ECS services per container + ALB (already path-routed) |
| eval contract cases | golden datasets + LLM-judge rubrics (evals supports both) |

## 8. Acceptance criteria
- [x] 8 API tests green (auth, lifecycle, replay, eval, keys, patch)
- [x] SEV-1 → escalated/ESCALATE; SEV-4 → non-escalated
- [x] WS live stream + durable `?after=` resume
- [x] eval gate auto-runs; verdicts persisted + streamed
- [x] Next.js build clean; standalone server proxies /v1
- [x] Dockerfiles + compose + Terraform written (Docker build verified
      by inspection; no local docker daemon)
