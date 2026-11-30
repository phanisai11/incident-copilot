# incident-copilot — agent skill

## Run
- Backend: `cd backend && .venv/bin/python -m uvicorn app.main:app --port 8000`
  (env: `BOOTSTRAP_ADMIN_KEY`, `DATABASE_PATH`, `LLM_PROVIDER`,
  `ANTHROPIC_API_KEY`/`OPENAI_API_KEY`/`OPENROUTER_API_KEY`)
- Frontend: `cd web && npm run dev` (Next.js 16, proxies /v1 → :8000)
- Compose: `docker compose up --build`
- Tests: `backend/.venv/bin/python -m pytest tests -q`

## Verify a change
1. `pytest tests -q` — API + lifecycle + eval gate
2. Boot uvicorn + `npm run dev`; declare a SEV-1 incident; confirm
   `escalated` status, `node_*` events on the WS feed, and an eval
   verdict on `/v1/evals`.

## Extend
- New agent: add SubAgent in `backend/app/incident_agents.py`, wire into
  `incident_graph_spec` (nodes + conditional `when` edges).
- New eval case: add `_case(...)` in `backend/app/evalgate.py::_raw_cases`.
- New source of truth: swap `backend/app/db.py` (SQLite → Postgres).
- Real LLM: set `LLM_PROVIDER` + provider key — reasoners fall back to
  rules on any LLM error.
