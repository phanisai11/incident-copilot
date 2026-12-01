"""Incident evidence packs — realistic synthetic observability data.

Every incident gets a deterministic evidence pack seeded by its id:
domain-appropriate services have their own component topology, log
formats, failure signatures, and runbooks. A failure mode is sampled
(bad_deploy / dependency_down / capacity_saturation / config_drift /
noisy_neighbor / cert_expiry) and drives coherent logs + metrics +
deploy records, so the agent graph analyzes *one consistent story*
rather than unrelated mock numbers.

Determinism: random.Random(sha256(iid)) — the same incident always
produces the same pack, so runs are reproducible and evals stable.
"""
from __future__ import annotations

import hashlib
import random
import time
from datetime import datetime, timedelta, timezone
from typing import Optional

# ---------------------------------------------------------------------------
# Domain profiles — what each service actually is
# ---------------------------------------------------------------------------

PROFILES = {
    "payment-api": {
        "team": "payments", "tier": "tier-0",
        "components": ["charge-svc", "refund-svc", "ledger-writer",
                       "stripe-gateway"],
        "deps": ["postgres-orders", "redis-cache", "stripe-api"],
        "log_app": "pay-svc", "env": "prod-us-east",
        "runbook": "docs/runbooks/payment-api.md",
        "errors": {
            "bad_deploy": [
                "ERROR ledger-writer duplicate key violation on "
                "ledger_entries(payout_id)",
                "ERROR charge-svc NullPointerException in "
                "PayoutBatchWriter.flush()",
                "WARN  stripe-gateway retry storm: 14 pending "
                "captures > 30s",
            ],
            "dependency_down": [
                "ERROR stripe-gateway upstream timeout after 3000ms "
                "(stripe-api)",
                "WARN  charge-svc circuit breaker OPEN for stripe-api",
                "ERROR ledger-writer connection refused "
                "postgres-orders:5432",
            ],
            "capacity_saturation": [
                "ERROR charge-svc HikariPool-1 connection timeout "
                "(pool exhausted, active=50/50)",
                "WARN  ledger-writer queue depth 18422 > threshold 5000",
                "ERROR refund-svc 503 — worker pool saturated",
            ],
            "config_drift": [
                "ERROR charge-svc feature flag PAY_V2_ROUTING "
                "enabled without PAY_V2_SECRET",
                "WARN  ledger-writer falling back to v1 schema",
                "ERROR stripe-gateway signature verification failed "
                "for 12 events",
            ],
            "noisy_neighbor": [
                "WARN  charge-svc GC pause 2.4s (G1 Young) — heap "
                "pressure from batch job payout-recon",
                "ERROR charge-svc p99 latency 8.2s > SLO 1.5s",
                "INFO  batch job payout-recon CPU 340% of quota",
            ],
            "cert_expiry": [
                "ERROR stripe-gateway TLS handshake failure: "
                "certificate verify failed (stripe-api)",
                "WARN  charge-svc mTLS cert expires in 6h",
                "ERROR refund-svc webhook delivery failed: "
                "x509: certificate has expired",
            ],
        },
        "infos": [
            "INFO  charge-svc request completed method=POST "
            "/v1/charges status=200 dur=84ms",
            "INFO  ledger-writer batch committed rows=412 "
            "offset=88120",
            "INFO  health-check ok component=stripe-gateway",
            "DEBUG refund-svc idempotency key cache hit ratio=0.97",
        ],
    },
    "auth": {
        "team": "identity", "tier": "tier-0",
        "components": ["login-svc", "token-svc", "session-store",
                       "oauth-broker"],
        "deps": ["postgres-users", "redis-sessions", "kms"],
        "log_app": "auth-svc", "env": "prod-us-east",
        "runbook": "docs/runbooks/auth.md",
        "errors": {
            "bad_deploy": [
                "ERROR token-svc JWT signing key rotation failed: "
                "kid=2026-11 missing in JWKS",
                "ERROR login-svc 401 storm — 340 failed logins/min "
                "for single tenant",
                "WARN  oauth-broker refresh token replay detected",
            ],
            "dependency_down": [
                "ERROR session-store timeout connecting "
                "redis-sessions:6379",
                "WARN  token-svc falling back to stateless verify",
                "ERROR login-svc user lookup failed: "
                "postgres-users connection reset",
            ],
            "capacity_saturation": [
                "ERROR login-svc worker pool exhausted "
                "(active=200/200)",
                "WARN  session-store redis ops/sec 48k > quota 30k",
                "ERROR token-svc bcrypt cost factor recompute "
                "queue depth 1204",
            ],
            "config_drift": [
                "ERROR oauth-broker OIDC issuer mismatch: "
                "expected https://idp.corp, got http://idp.corp",
                "WARN  token-svc TTL override AUTH_TOKEN_TTL=30 "
                "not in allowlist",
                "ERROR login-svc SAML metadata stale (>24h)",
            ],
            "noisy_neighbor": [
                "WARN  login-svc GC pause 1.8s — heap pressure from "
                "bulk-import job",
                "ERROR token-svc p99 latency 4.1s > SLO 800ms",
                "INFO  bulk-import job CPU 280% of quota",
            ],
            "cert_expiry": [
                "ERROR oauth-broker TLS verify failed for idp.corp: "
                "certificate has expired",
                "WARN  token-svc mTLS cert expires in 4h",
                "ERROR login-svc SAML signature validation failed: "
                "x509 certificate expired",
            ],
        },
        "infos": [
            "INFO  login-svc auth success user=u_**** method=password "
            "dur=112ms",
            "INFO  token-svc issued access_token scope=read:write "
            "ttl=3600",
            "INFO  session-store SET session ttl=28800 keys=184221",
            "DEBUG oauth-broker discovery doc cached age=42s",
        ],
    },
    "search": {
        "team": "discovery", "tier": "tier-1",
        "components": ["query-svc", "indexer", "reranker",
                       "suggest-svc"],
        "deps": ["elasticsearch-01", "postgres-catalog", "redis-query-cache"],
        "log_app": "search-svc", "env": "prod-us-east",
        "runbook": "docs/runbooks/search.md",
        "errors": {
            "bad_deploy": [
                "ERROR query-svc mapping conflict: field 'price' "
                "changed long->keyword",
                "ERROR indexer bulk index rejected: 3 docs failed "
                "mapper_parsing_exception",
                "WARN  reranker model version mismatch "
                "(expected v14, loaded v13)",
            ],
            "dependency_down": [
                "ERROR query-svc elasticsearch-01 NoNodeAvailable "
                "Exception — cluster red",
                "WARN  query-svc circuit breaker OPEN for "
                "elasticsearch-01",
                "ERROR suggest-svc autocomplete degraded: "
                "fallback to prefix match",
            ],
            "capacity_saturation": [
                "ERROR query-svc search thread pool queue rejected "
                "(queue=1000/1000)",
                "WARN  elasticsearch-01 JVM heap 94% — GC thrashing",
                "ERROR indexer indexing backlog 2.1M docs",
            ],
            "config_drift": [
                "ERROR query-svc analyzer config drift: 'edge_ngram' "
                "min_gram changed 2->3",
                "WARN  reranker feature flag RERANK_V2 enabled "
                "without model artifact",
                "ERROR indexer synonym filter 'typos' loading "
                "failed: file missing",
            ],
            "noisy_neighbor": [
                "WARN  query-svc GC pause 3.1s — heap pressure from "
                "reindex job catalog-full",
                "ERROR query-svc p99 latency 6.7s > SLO 900ms",
                "INFO  reindex job catalog-full progress=67%",
            ],
            "cert_expiry": [
                "ERROR query-svc TLS handshake failure to "
                "elasticsearch-01: certificate verify failed",
                "WARN  indexer mTLS cert expires in 5h",
                "ERROR suggest-svc HTTPS fetch of synonyms failed: "
                "x509: certificate has expired",
            ],
        },
        "infos": [
            "INFO  query-svc search q='wireless headphones' hits=42 "
            "took=38ms",
            "INFO  indexer indexed batch docs=5000 index=catalog_v3",
            "INFO  reranker scored 20 candidates model=v14",
            "DEBUG suggest-svc prefix cache hit ratio=0.91",
        ],
    },
    "checkout": {
        "team": "commerce", "tier": "tier-0",
        "components": ["cart-svc", "pricing-svc", "promo-svc",
                       "order-svc"],
        "deps": ["postgres-orders", "redis-cart", "pricing-engine"],
        "log_app": "checkout-svc", "env": "prod-us-east",
        "runbook": "docs/runbooks/checkout.md",
        "errors": {
            "bad_deploy": [
                "ERROR pricing-svc rounding mismatch: cart total "
                "differs from order total by $0.01 on 8% of carts",
                "ERROR promo-svc NullPointerException in "
                "StackPromoEngine.apply()",
                "WARN  order-svc duplicate order_id generated "
                "for cart c_88213",
            ],
            "dependency_down": [
                "ERROR pricing-svc upstream timeout after 2000ms "
                "(pricing-engine)",
                "WARN  cart-svc circuit breaker OPEN for "
                "pricing-engine",
                "ERROR order-svc tax calc failed: connection "
                "refused tax-service:443",
            ],
            "capacity_saturation": [
                "ERROR cart-svc redis ops timeout — "
                "redis-cart memory 98%",
                "WARN  order-svc write queue depth 8400",
                "ERROR promo-svc rule engine CPU quota exceeded",
            ],
            "config_drift": [
                "ERROR pricing-svc tax jurisdiction table stale "
                "(version 2025-Q4 vs expected 2026-Q1)",
                "WARN  promo-svc coupon stack limit changed "
                "5->2 without migration",
                "ERROR order-svc currency precision config "
                "JPY=2 (expected 0)",
            ],
            "noisy_neighbor": [
                "WARN  cart-svc GC pause 2.2s — heap pressure from "
                "flash-sale warmup",
                "ERROR pricing-svc p99 latency 5.4s > SLO 700ms",
                "INFO  flash-sale warmup job CPU 310% of quota",
            ],
            "cert_expiry": [
                "ERROR pricing-svc TLS verify failed for "
                "pricing-engine: certificate has expired",
                "WARN  order-svc payment webhook cert expires in 7h",
                "ERROR promo-svc fetch of campaign config failed: "
                "x509: certificate has expired",
            ],
        },
        "infos": [
            "INFO  cart-svc cart updated cart=c_88213 items=3 "
            "total=$84.20",
            "INFO  pricing-svc quote computed sku=SKU-9912 "
            "price=$29.99",
            "INFO  order-svc order created ord=ord_551902 "
            "status=pending",
            "DEBUG promo-svc rule eval cache hit=0.94",
        ],
    },
    "notifications": {
        "team": "comms", "tier": "tier-1",
        "components": ["push-svc", "email-svc", "sms-svc",
                       "template-renderer"],
        "deps": ["sqs-notify", "postgres-notify", "fcm-api", "ses"],
        "log_app": "notify-svc", "env": "prod-us-east",
        "runbook": "docs/runbooks/notifications.md",
        "errors": {
            "bad_deploy": [
                "ERROR template-renderer missing template "
                "'order_shipped_v2' — fell back to v1",
                "ERROR push-svc payload schema invalid: "
                "field 'deeplink' required",
                "WARN  email-svc unsubscribe header missing "
                "for batch job",
            ],
            "dependency_down": [
                "ERROR push-svc FCM upstream timeout after 2500ms",
                "WARN  push-svc circuit breaker OPEN for fcm-api",
                "ERROR email-svc SES throttled: 454 Throttling — "
                "max_send_rate exceeded",
            ],
            "capacity_saturation": [
                "ERROR push-svc worker pool exhausted "
                "(active=500/500)",
                "WARN  sqs-notify queue depth 1.2M msgs "
                "> alarm 100k",
                "ERROR template-renderer render queue rejected",
            ],
            "config_drift": [
                "ERROR push-svc FCM server key rotated but "
                "FCM_V1_ENABLED still false",
                "WARN  email-svc sender domain 'mail.corp' "
                "SPF misaligned",
                "ERROR sms-svc provider routing table missing "
                "region eu-west",
            ],
            "noisy_neighbor": [
                "WARN  push-svc GC pause 1.9s — heap pressure from "
                "campaign blast",
                "ERROR email-svc p99 latency 4.8s > SLO 2s",
                "INFO  campaign blast job rate=8400 msgs/min",
            ],
            "cert_expiry": [
                "ERROR push-svc TLS handshake failure to fcm-api: "
                "certificate verify failed",
                "WARN  email-svc webhook cert expires in 3h",
                "ERROR sms-svc provider API TLS error: "
                "x509: certificate has expired",
            ],
        },
        "infos": [
            "INFO  push-svc sent notification device=d_**** "
            "type=order_update",
            "INFO  email-svc sent template=order_shipped "
            "to=u_****@example.com",
            "INFO  sms-svc delivered to +1*** ***  duration=1.2s",
            "DEBUG template-renderer cache hit ratio=0.96",
        ],
    },
    "inventory": {
        "team": "supply", "tier": "tier-2",
        "components": ["stock-svc", "warehouse-sync", "forecast-svc",
                       "reservation-svc"],
        "deps": ["postgres-inventory", "kafka-inventory", "wms-api"],
        "log_app": "inv-svc", "env": "prod-us-east",
        "runbook": "docs/runbooks/inventory.md",
        "errors": {
            "bad_deploy": [
                "ERROR reservation-svc oversell detected: sku=SKU-1042 "
                "reserved=120 available=87",
                "ERROR warehouse-sync delta offset regression: "
                "replayed 40k events",
                "WARN  forecast-svc model artifact checksum "
                "mismatch after deploy",
            ],
            "dependency_down": [
                "ERROR warehouse-sync WMS API timeout after 4000ms",
                "WARN  stock-svc circuit breaker OPEN for wms-api",
                "ERROR reservation-svc kafka consumer lag 2.4M "
                "on inventory.events",
            ],
            "capacity_saturation": [
                "ERROR stock-svc postgres connection pool exhausted "
                "(active=80/80)",
                "WARN  kafka-inventory consumer lag 890k",
                "ERROR forecast-svc batch job OOM-killed x3",
            ],
            "config_drift": [
                "ERROR reservation-svc safety stock threshold "
                "negative for sku=SKU-2088",
                "WARN  warehouse-sync sync window misconfigured: "
                "lookback=30d (expected 7d)",
                "ERROR stock-svc unit-of-measure mapping missing "
                "for supplier SUP-77",
            ],
            "noisy_neighbor": [
                "WARN  stock-svc GC pause 2.8s — heap pressure from "
                "cycle-count job",
                "ERROR reservation-svc p99 latency 7.1s > SLO 1s",
                "INFO  cycle-count job scanned 1.2M bins",
            ],
            "cert_expiry": [
                "ERROR warehouse-sync TLS verify failed for wms-api: "
                "certificate has expired",
                "WARN  reservation-svc mTLS cert expires in 8h",
                "ERROR forecast-svc model registry fetch failed: "
                "x509: certificate has expired",
            ],
        },
        "infos": [
            "INFO  stock-svc stock check sku=SKU-1042 qty=87 "
            "warehouse=WH-EAST",
            "INFO  reservation-svc reserved sku=SKU-9912 qty=2 "
            "ttl=900s",
            "INFO  warehouse-sync synced delta warehouse=WH-EAST "
            "rows=12408",
            "DEBUG forecast-svc demand forecast sku=SKU-1042 "
            "d7=342",
        ],
    },
}

DEFAULT_PROFILE = {
    "team": "platform", "tier": "tier-2",
    "components": ["api-svc", "worker-svc"],
    "deps": ["postgres-main", "redis-cache"],
    "log_app": "svc", "env": "prod",
    "runbook": "docs/runbooks/generic.md",
    "errors": {m: [f"ERROR api-svc {m} failure detected"]
               for m in ("bad_deploy", "dependency_down",
                         "capacity_saturation", "config_drift",
                         "noisy_neighbor", "cert_expiry")},
    "infos": ["INFO api-svc request completed status=200"],
}

FAILURE_MODES = ["bad_deploy", "dependency_down", "capacity_saturation",
                 "config_drift", "noisy_neighbor", "cert_expiry"]
MODE_SEVERITY_WEIGHT = {  # how failure mode interacts with declared sev
    "bad_deploy": 1.0, "dependency_down": 0.95,
    "capacity_saturation": 0.9, "config_drift": 0.85,
    "noisy_neighbor": 0.6, "cert_expiry": 0.8,
}
MODE_TITLE = {
    "bad_deploy": "regression from recent deploy",
    "dependency_down": "downstream dependency failure",
    "capacity_saturation": "resource saturation",
    "config_drift": "configuration drift",
    "noisy_neighbor": "noisy-neighbor contention",
    "cert_expiry": "certificate/TLS failure",
}

BASE_ERR_RATE = {"SEV-1": 8.5, "SEV-2": 4.2, "SEV-3": 1.6,
                 "SEV-4": 0.5}
BASE_P99_MS = {"SEV-1": 4200, "SEV-2": 2100, "SEV-3": 900,
               "SEV-4": 350}
BASE_RPS = {"payment-api": 420, "auth": 610, "search": 880,
            "checkout": 310, "notifications": 540, "inventory": 260}


def _seed(iid: str, *parts: str) -> random.Random:
    h = hashlib.sha256((iid + "|" + "|".join(parts)).encode()).digest()
    return random.Random(int.from_bytes(h[:8], "big"))


def _iso(ts: float) -> str:
    return datetime.fromtimestamp(ts, tz=timezone.utc).strftime(
        "%Y-%m-%dT%H:%M:%SZ")


def build_evidence(incident: dict) -> dict:
    """Generate the full evidence pack for an incident dict
    (must contain id, service, severity, title, created_at)."""
    iid = incident.get("id", "inc-unknown")
    svc = incident.get("service", "unknown")
    sev = incident.get("severity", "SEV-3")
    prof = dict(PROFILES.get(svc, DEFAULT_PROFILE))
    rng = _seed(iid, svc, sev)

    mode = rng.choices(FAILURE_MODES,
                       weights=[24, 22, 20, 14, 12, 8])[0]
    # declared severity biases which modes are plausible
    if sev == "SEV-4" and mode in ("bad_deploy", "dependency_down"):
        mode = rng.choice(["noisy_neighbor", "config_drift",
                           "cert_expiry"])

    now = incident.get("created_at") or time.time()
    window_min = {"SEV-1": 45, "SEV-2": 35, "SEV-3": 25,
                  "SEV-4": 15}[sev]
    start_ts = now - window_min * 60

    # ---- metric series: 1-min buckets, baseline -> onset -> peak -> sustain
    n = window_min
    err_peak = BASE_ERR_RATE[sev] * rng.uniform(0.8, 1.25)
    err_base = max(0.05, err_peak / rng.uniform(14, 30))
    p99_peak = BASE_P99_MS[sev] * rng.uniform(0.85, 1.3)
    p99_base = p99_peak / rng.uniform(4, 9)
    rps_base = BASE_RPS.get(svc, 300) * rng.uniform(0.9, 1.1)
    onset = int(n * rng.uniform(0.25, 0.45))
    metrics = []
    for i in range(n):
        t = start_ts + i * 60
        if i < onset:
            err = err_base * rng.uniform(0.8, 1.3)
            p99 = p99_base * rng.uniform(0.85, 1.2)
            rps = rps_base * rng.uniform(0.95, 1.05)
        else:
            prog = min(1.0, (i - onset) / max(3, n - onset))
            err = err_base + (err_peak - err_base) * prog \
                * rng.uniform(0.85, 1.15)
            p99 = p99_base + (p99_peak - p99_base) * prog \
                * rng.uniform(0.8, 1.2)
            rps = rps_base * (1 - prog * rng.uniform(0.15, 0.45))
        metrics.append({"t": _iso(t), "error_rate": round(err, 2),
                        "p99_ms": round(p99), "rps": round(rps)})

    # ---- logs: realistic lines across the window
    err_lines = prof["errors"][mode]
    logs = []
    for i in range(n):
        t = start_ts + i * 60 + rng.uniform(0, 55)
        if i >= onset:
            # error density ramps with severity
            density = {"SEV-1": 0.9, "SEV-2": 0.7, "SEV-3": 0.45,
                       "SEV-4": 0.2}[sev]
            if rng.random() < density:
                comp = rng.choice(prof["components"])
                msg = rng.choice(err_lines)
                lvl = "WARN" if msg.lstrip().startswith("WARN") \
                    else "ERROR"
                # rewrite component token to the sampled one
                msg = msg.replace(
                    msg.split()[1] if len(msg.split()) > 1 else "",
                    comp, 1)
                logs.append({"ts": _iso(t), "level": lvl,
                             "msg": msg})
            elif rng.random() < 0.3:
                logs.append({"ts": _iso(t), "level": "WARN",
                             "msg": rng.choice(err_lines).replace(
                                 "ERROR", "WARN", 1)})
        if rng.random() < 0.55:
            info = rng.choice(prof["infos"])
            comp = rng.choice(prof["components"])
            parts = info.split(" ", 2)
            if len(parts) > 1:
                info = f"{parts[0]} {comp} {parts[2] if len(parts) > 2 else ''}"
            logs.append({"ts": _iso(t), "level": "INFO",
                         "msg": info.strip()})
    logs.sort(key=lambda l: l["ts"])
    logs = logs[-140:]  # cap payload size

    # ---- deploy record (only meaningful for bad_deploy mode)
    deploy = None
    if mode == "bad_deploy" or rng.random() < 0.25:
        deploy = {
            "sha": f"{rng.getrandbits(32):08x}",
            "service": svc,
            "deployed_at": _iso(start_ts + onset * 60
                                - rng.uniform(60, 900)),
            "author": f"{rng.choice(['j.chen','m.okafor','a.silva','r.patel','k.tanaka'])}",
            "title": rng.choice([
                "feat: migrate payout batching to v2",
                "fix: connection pool sizing",
                "chore: bump deps + config",
                "feat: rollout feature flag X",
                "perf: cache layer rewrite",
            ]),
            "minutes_before_onset": round(
                (start_ts + onset * 60
                 - (now - window_min * 60)) / 60, 1),
        }

    # ---- impact math
    err_samples = [m["error_rate"] for m in metrics[onset:]]
    mean_err = sum(err_samples) / len(err_samples) if err_samples else 0
    dur_min = (n - onset)
    est_failed = int(mean_err / 100 * rps_base * dur_min * 60)
    affected_deps = prof["deps"][:rng.randint(1, len(prof["deps"]))]

    # ---- error budget: SLO 99.9% monthly -> burn math
    slo_budget_30d = 0.001 * 30 * 24 * 60  # error-minutes allowed
    err_min_consumed = mean_err / 100 * dur_min
    burn_rate = err_min_consumed / max(slo_budget_30d * 0.02, 1e-6)
    budget = {
        "slo_target": "99.9%",
        "error_minutes_this_incident": round(err_min_consumed, 1),
        "monthly_budget_remaining_pct": round(
            max(0, 100 - burn_rate * 8), 1),
        "breached": burn_rate > 1.0 or sev in ("SEV-1", "SEV-2"),
        "burn_rate_x": round(burn_rate, 2),
    }

    first_err = next((l["ts"] for l in logs if l["level"] == "ERROR"),
                     None)
    last_err = next((l["ts"] for l in reversed(logs)
                     if l["level"] == "ERROR"), None)

    return {
        "incident_id": iid,
        "service": svc,
        "severity": sev,
        "team": prof["team"], "tier": prof["tier"],
        "environment": prof["env"],
        "components": prof["components"],
        "dependencies": prof["deps"],
        "failure_mode": mode,
        "failure_mode_label": MODE_TITLE[mode],
        "runbook": prof["runbook"],
        "window": {"start": _iso(start_ts), "end": _iso(now),
                   "minutes": window_min, "onset_min": onset},
        "metrics": metrics,
        "metric_summary": {
            "error_rate_peak": round(max(
                m["error_rate"] for m in metrics), 2),
            "error_rate_baseline": round(err_base, 3),
            "p99_peak_ms": round(max(m["p99_ms"] for m in metrics)),
            "rps_baseline": round(rps_base),
            "rps_floor": round(min(m["rps"] for m in metrics)),
        },
        "logs": logs,
        "log_summary": {
            "total_lines": len(logs),
            "error_count": sum(1 for l in logs
                               if l["level"] == "ERROR"),
            "warn_count": sum(1 for l in logs
                              if l["level"] == "WARN"),
            "first_error_ts": first_err,
            "last_error_ts": last_err,
            "top_signature": _top_signature(logs),
        },
        "deploy": deploy,
        "impact": {
            "estimated_failed_requests": est_failed,
            "error_minutes": round(err_min_consumed, 1),
            "affected_dependencies": affected_deps,
            "affected_endpoints": _affected_endpoints(svc, mode),
            "customer_facing": prof["tier"] == "tier-0",
        },
        "error_budget": budget,
        "generated_at": _iso(now),
        "generator": "evidence-pack-v1",
    }


def _top_signature(logs: list[dict]) -> str:
    """Most common ERROR signature — strip volatile tokens."""
    import re
    from collections import Counter
    sigs = Counter()
    for l in logs:
        if l["level"] != "ERROR":
            continue
        msg = re.sub(r"0x[0-9a-f]+|\d+", "N", l["msg"])
        sigs[msg[:110]] += 1
    return sigs.most_common(1)[0][0] if sigs else ""


def _affected_endpoints(service: str, mode: str) -> list[str]:
    table = {
        "payment-api": ["POST /v1/charges", "POST /v1/refunds",
                        "GET /v1/payouts"],
        "auth": ["POST /oauth/token", "POST /login",
                 "GET /session/validate"],
        "search": ["GET /v1/search", "GET /v1/suggest",
                   "POST /v1/reindex"],
        "checkout": ["POST /v1/cart/quote", "POST /v1/orders",
                     "GET /v1/promos/validate"],
        "notifications": ["POST /v1/notify/push",
                          "POST /v1/notify/email",
                          "POST /v1/notify/sms"],
        "inventory": ["GET /v1/stock", "POST /v1/reservations",
                      "GET /v1/forecast"],
    }
    eps = table.get(service, ["GET /v1/health", "POST /v1/events"])
    k = {"dependency_down": 3, "capacity_saturation": 3,
         "bad_deploy": 2}.get(mode, 2)
    return eps[:k]
