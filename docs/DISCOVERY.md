# DISCOVERY — incident-copilot

## Vendored modules (why, not copied blindly)
| Source repo | Modules used | Adaptation |
|---|---|---|
| agent-harness (private) | graphs.GraphRunner, guardrails, agent.SubAgent/Tool | `on_event` callback added for live node streaming; `resolve_templates` patched: pure `{path}` returns object not string |
| agent-evals (public) | cases.Dataset/EvalCase, runner.EvalRunner, metrics custom `_scorer` | eval cases generated per-run from graph output; scorers embedded via `_scorer` extension point |
| stream-forge | (patterns only) | durable `?after=` resume mirrors its replay design; WS auth via query key |

## Extension points
- **Telemetry**: swap mock fns in `incident_agents.py` for real clients —
  same signatures, agents unchanged.
- **LLM**: `LLM_PROVIDER` env → JSON-mode reasoner wrapper; fallback on
  error keeps runs deterministic.
- **Graph**: add node to `incident_graph_spec`; `when` exprs gate edges.
- **Evals**: add `_case` rows in `evalgate._raw_cases`; swap custom
  scorers for `judge` metric + rubric when LLM judge configured.
- **Storage**: `db.py` single-module SQLite→Postgres swap.

## Invariants
- Every run emits terminal `run_end`; eval only on `completed`.
- Keys are write-once-display; DB stores sha256 only.
- WS `after` resume is durable (SQLite), not in-memory.
- Guardrail `verdict_allowlist` bounds agent outputs to known verdicts.
