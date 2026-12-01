# DISCOVERY — incident-copilot

## Vendored modules (why, not copied blindly)
| Source repo | Modules used | Adaptation |
|---|---|---|
| agent-harness (private) | graphs.GraphRunner, guardrails, agent.SubAgent/Tool | `on_event` callback added for live node streaming; `resolve_templates` patched: pure `{path}` returns object not string |
| agent-evals (public) | cases.Dataset/EvalCase, runner.EvalRunner, metrics custom `_scorer` | eval cases generated per-run from graph output; scorers embedded via `_scorer` extension point |
| stream-forge | (patterns only) | durable `?after=` resume mirrors its replay design; WS auth via query key; hand-rolled RFC 6455 approach documented there |

## Evidence layer (added after first review)
`app/evidence.py` — deterministic per-incident evidence packs replace
the original mock observability tools. Seeded by (service, severity,
incident id, created_at): metric series with onset ramp, per-mode log
signatures, deploy correlation, error-budget burn. All six reasoners
compute over the pack; `GET /v1/incidents/{id}/evidence` exposes it.

`app/telemetry.py` — TelemetryHub: synthetic per-service metrics at 1 Hz,
REST snapshot + WS stream; open incidents elevate their service's
error rate by severity so charts and verdicts tell one story.

## Ops layer (added after first review)
`audit.py` (append-only audit_log + HMAC webhook), `middleware.py`
(X-Request-ID + per-key rate limit), `evalcompare.py` (cross-run eval
diff), comments + postmortem.md export.

## Bugs found & fixed during hardening
- `_finish` called `audit()` **inside** the open SQLite write txn — the
  audit insert blocked on our own lock for the full 30s busy-timeout.
  Audit now runs post-commit; runs complete in <1s (was ~30s).
- `evals run math` failed: `_load_dataset` required `builtin:` prefix —
  bare builtin names now accepted (fixed in agent-evals).

## Extension points
- **Evidence**: swap `build_evidence` internals for real observability
  APIs (logs/metrics/traces); pack shape is the contract.
- **Telemetry**: TelemetryHub is synthetic — same shape accepts a real
  metrics feed.
- **LLM**: `LLM_PROVIDER=anthropic|openai|openrouter` env → JSON-mode
  reasoner wrapper; fallback on error keeps runs deterministic.
- **Graph**: add node to `incident_graph_spec`; `when` exprs gate edges.
- **Evals**: add `_case` rows in `evalgate._raw_cases`; swap custom
  scorers for `judge` metric + rubric when LLM judge configured.
- **RAG**: wire hybrid-rag-engine for runbook retrieval — runbook refs
  are already in the evidence pack.
- **Storage**: `db.py` single-module SQLite→Postgres swap.

## Invariants
- Every run emits terminal `run_end`; eval only on `completed`.
- Keys are write-once-display; DB stores sha256 only.
- WS `after` resume is durable (SQLite), not in-memory.
- Guardrail `verdict_allowlist` bounds agent outputs to known verdicts.
- Audit writes happen **after** the owning transaction commits.
