# TDD — incident-copilot v1.0

## Test strategy
API-level integration tests via FastAPI TestClient (real app, real
SQLite in tmp dir, real agent runtime). 8 tests, all green (~0.7s).

## Cases
| ID | Area | Scenario | Assert |
|---|---|---|---|
| TC-01 | health | GET /healthz | 200 ok |
| TC-02 | auth | no/bad bearer | 401 both |
| TC-03 | lifecycle | SEV-1 incident auto-run | completed → escalated + ESCALATE |
| TC-04 | lifecycle | SEV-4 incident | completed → triaged/resolved, no ESCALATE |
| TC-05 | events | run events + after=N | ordered, run_queued first, seq filter |
| TC-06 | evals | auto eval after run | verdict recorded, pass_rate ≥0.8 |
| TC-07 | keys | admin→operator→viewer chain | create allowed per role; viewer 403 on POST; keys list hides plaintext |
| TC-08 | patch | status/verdict override | 200 + persisted |

## Manual verification checklist
- [ ] `npm run build` clean (verified)
- [ ] uvicorn + `npm run dev`: declare SEV-1 → live node events →
      escalated → eval PASS
- [ ] WS reconnect with `?after=` shows no duplicates (seq dedup)
- [ ] revoke key → subsequent calls 401
