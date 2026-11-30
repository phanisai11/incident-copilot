# BRD — incident-copilot v1.0

## 1. Executive summary
SRE/on-call teams lose critical minutes triaging incidents manually.
incident-copilot turns incident declaration into an investigated,
verdicted, postmortem-drafted artifact in seconds — with every agent
decision streamed live and every output contract-tested by an eval gate
before a human signs off.

## 2. Business context & drivers
| Driver | Evidence |
|---|---|
| MTTR pressure | Manual triage adds minutes-to-hours; agent graph investigates in seconds |
| Decision auditability | Every node output + event is persisted; verdicts are explainable |
| Quality assurance | "Did the agent do the right thing?" answered by evals, not vibes |
| Multi-tenant readiness | API-key RBAC + per-user attribution from day one |

## 3. Problem statement
**Current**: incident → Slack thread → whoever's awake → manual log
diving → verbal verdict → postmortem written days later.
**Desired**: incident → structured record → agent graph investigates
(telemetry, risk, verdict, mitigation, postmortem) → live event stream
→ eval-gated verdict → human approves/escalates.

## 4. Stakeholders & interests
- **On-call engineer**: fast, trustworthy triage; doesn't want agent
  hallucinations paging them wrongly.
- **Engineering manager**: audit trail, consistent process, metrics.
- **Platform team**: deployable, auth'd, observable service.

## 5. Business objectives (measurable)
1. Incident → verdict in <30s for demo telemetry (measured `wall` time).
2. 100% of completed runs eval-gated (auto `eval_verdict` event).
3. Zero unauthenticated access to incident data (401 enforced, tested).
4. Role separation enforced: viewer cannot mutate (403, tested).
5. Deployable via one `docker compose up` and via Terraform→AWS.

## 6. Scope
**In**: incident CRUD, agent graph runs (6 nodes, conditional edges),
live WS event streaming with durable resume, eval gate, API-key RBAC,
Next.js dashboard, Docker + AWS IaC, deterministic offline mode.
**Out**: real observability integrations (mock telemetry backend),
Postgres (SQLite now; swap documented), multi-region, SSO/SAML.

## 7. Assumptions
- Mock observability is acceptable for portfolio/demo; tool layer is the
  seam where real Datadog/PagerDuty adapters plug in.
- SQLite suffices for single-node deployment; Postgres path documented.
- LLM providers optional — deterministic reasoners are the default.

## 8. Risks
| Risk | Mitigation |
|---|---|
| Agent verdict wrong | eval gate + human status override via PATCH |
| LLM hallucination | rules-fallback on any LLM error; guardrail allowlist on verdicts |
| Event loss on disconnect | durable SQLite event log + `?after=` resume |
| Key leakage | sha256-at-rest, shown once, revocable |

## 9. Roadmap
v1.1: Postgres + real telemetry adapters · v1.2: Slack/webhook
notifications, run comparison · v2.0: multi-tenant orgs, SSO.
