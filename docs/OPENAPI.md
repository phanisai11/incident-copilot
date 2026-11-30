# OpenAPI surface (summary — generated spec available at runtime)

FastAPI auto-generates `/openapi.json`. Key routes:

```
GET    /healthz
GET    /v1/me
GET    /v1/incidents[?status=]
POST   /v1/incidents
GET    /v1/incidents/{id}
PATCH  /v1/incidents/{id}
POST   /v1/incidents/{id}/runs
GET    /v1/runs[?incident_id=]
GET    /v1/runs/{id}
GET    /v1/runs/{id}/events?after=&limit=
POST   /v1/runs/{id}/evaluate
GET    /v1/evals[?run_id=]
GET    /v1/keys          (admin)
POST   /v1/keys          (admin)
DELETE /v1/keys/{id}      (admin)
WS     /v1/ws/runs/{id}?key=&after=
```
