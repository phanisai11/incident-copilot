# infra — incident-copilot on AWS (Terraform)

Topology: one ECS Fargate task running **api** (FastAPI :8000) and
**web** (Next.js :3000) sidecars; an ALB routes `/v1/*` + `/healthz` to
api and everything else to web — the browser stays same-origin and the
agent event WebSocket (`wss://<alb>/v1/ws/...`) rides the same path.

## Deploy

```bash
# 1. build + push images (from repo root)
AWS_REGION=us-east-1
ECR=$(aws ecr describe-repositories --repository-names incident-copilot \
      --query 'repositories[0].repositoryUri' --output text)
aws ecr get-login-password | docker login --username AWS --password-stdin \
  ${ECR%/*}
docker build -t $ECR:api backend
NEXT_PUBLIC_API_URL= docker build -t $ECR:web web   # same-origin build
docker push $ECR:api && docker push $ECR:web

# 2. terraform
cd infra
terraform init
terraform apply \
  -var 'api_image='$ECR':api' \
  -var 'web_image='$ECR':web' \
  -var 'vpc_id=vpc-xxx' \
  -var 'public_subnets=["subnet-a","subnet-b"]' \
  -var 'private_subnets=["subnet-c","subnet-d"]' \
  -var 'bootstrap_admin_key=<strong-key>' \
  -var 'openrouter_api_key=<key>'      # optional
```

Notes:
- First boot prints a generated admin key to CloudWatch logs if
  `bootstrap_admin_key` is empty.
- SQLite lives on the container filesystem — fine for demo/POC; the
  documented production path is swapping `app/db.py` to Postgres
  (RDS) — see docs/PRD.md.
- LLM keys go through Secrets Manager → ECS `secrets`, never env files.
