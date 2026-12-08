---
name: web-architecture-playbook
description: >-
  2026-calibrated end-to-end production website and backend engineering playbook for AI coding agents
  designing, scaffolding, building, securing, testing, committing, deploying, scaling, or troubleshooting
  real web applications. Covers stage-matched architecture selection (MVP monolith to 1M+ DAU cloud-native),
  Git workflows (Conventional Commits, branch protection, merge vs rebase, 3-way conflict resolution,
  PR/CR checklists, GitHub Actions CI/CD, immutable SHA images, Canary rollback), zero-downtime
  Expand-and-Contract DB migrations, API hygiene (cursor pagination, Idempotency-Key, RFC 9457 errors,
  SIGTERM graceful shutdown), HTTP/CDN caching & Core Web Vitals (LCP/INP/CLS), OWASP hardening
  (SQLi/SSRF/IDOR/CORS/Argon2id/RLS), RFC 10017 BFF auth, Nginx/PEWMA/Gateway API, MySQL/PgBouncer/Redis/Bloom,
  Docker 8-Namespaces/K8s/KEDA, gRPC/Protobuf, circuit breakers/bulkheads, Kafka/Outbox/Saga, Fencing Token locks,
  OpenTelemetry LGTM + CFS throttling + 28ms latency budgets, SRE runbooks, and 4 executable verification CLIs.
  Use whenever building or reviewing a production website, planning capacity, scaffolding repo baselines,
  making Git commits/PRs/CI-CD, writing auth/DB/cache/queue/container/K8s code, or debugging 502/504/ERROR 1040/oversell/latency incidents.
  Do NOT trigger for standalone algorithm puzzles, static personal notes, desktop/mobile native-only apps, or ML model training.
---

# Production Web Architecture Playbook (2026 · Open-Source V3)

An end-to-end engineering framework, 25-blueprint config library, incident runbook, and 4-tool zero-dependency CLI suite for AI coding agents shipping production websites — from first `git commit` to 1M+ DAU cloud-native scale.

## 1. Mandatory 5-Step Agent Execution Loop

Follow this sequence whenever designing, building, or reviewing a real website (execute scripts relative to this skill's root directory, using Node v18+ with zero `npm install`):

1. **Size Before Architecting (Anti-Overengineering)** — Run [scripts/arch-advisor.mjs](./scripts/arch-advisor.mjs) to select Stage 1–4, detect burst QPS Mean Traps, size DB connection pools / Bloom filters, and compute monthly SLO error budgets.
2. **Scaffold Hygiene Baseline (New Projects)** — Run [scripts/scaffold-web-baseline.mjs](./scripts/scaffold-web-baseline.mjs) (`--dry-run` first) to bootstrap `.gitignore`, `.env.example`, PR template, CI/CD + `gitleaks` workflow, and pinned non-root `Dockerfile`.
3. **Load Only Matching References** — Use the Routing Table below (Progressive Disclosure); do not load unrelated manuals.
4. **Verify Code & Infra Against 26 Production Rules** — Run [scripts/audit-web-repo.mjs](./scripts/audit-web-repo.mjs) (`--strict`) after writing code/configs and fix every `HIGH` finding before finalizing.
5. **Gate Every Commit & PR** — Run [scripts/git-hygiene-check.mjs](./scripts/git-hygiene-check.mjs) (`--msg "..." --strict`) BEFORE running `git commit` or opening a Pull Request.

## 2. Stage-Matched Architecture Matrix (Never Over-Engineer)

| Stage | Scale & Team | Recommended Stack (DO) | Explicit Guardrail (DO NOT) |
| :--- | :--- | :--- | :--- |
| **Stage 1 · MVP / Launch** | `< 5K DAU`, 1–5 devs | Clean modular **Monolith** + single SQL DB (B+ tree indexes, cursor pagination, ACID tx) + **Git branch/PR/Conventional Commits** + HTTPS + `HttpOnly; Secure; SameSite` Cookie auth + OWASP baseline + immutable `GIT_SHA` Docker image + `SIGTERM` graceful shutdown + CI secret scan | **DO NOT** introduce Kubernetes, microservices, Kafka, TiDB, or Service Mesh yet. |
| **Stage 2 · Growth & High Read** | `5K–100K DAU`, 5–20 devs | **Stateless** horizontal app instances + **Nginx** reverse proxy (`least_conn`/PEWMA + `max_fails` health check) + Primary/Replica read-write split + PgBouncer/pool math + **Redis** Cache-Aside & shared Session + **Bloom Filter** + CDN/HTTP Cache-Control + Expand-and-Contract DB migrations + **10% Canary** (`5xx > 1.5%` auto-rollback) | **DO NOT** store Session in app memory; **DO NOT** shard SQL under ~10M rows; **DO NOT** delete bits from a standard Bloom filter; **DO NOT** deploy `:latest`. |
| **Stage 3 · Multi-Team Scale** | `100K–1M DAU`, 20+ devs | Business-bounded **Microservices** (outer `HTTP+JSON`, inner `gRPC+Protobuf` with `reserved`) + **K8s** + **KEDA** (`0↔1↔N` async workers; `min ≥ 2` + Cron pre-warm for sync APIs) + Timeout / Sliding-Window Circuit Breaker / Bulkhead / Degradation + **K8s Gateway API** + **Kafka/MQ** + consumer idempotency + **OTel + Grafana LGTM** (`RED` + `USE` + `Exemplars`) | **DO NOT** use retired community `kubernetes/ingress-nginx`; **DO NOT** retry non-idempotent writes blindly; **DO NOT** add Service Mesh for `<50` single-language services. |
| **Stage 4 · Production Deep Water** | `1M+ DAU` or strict money/inventory/seat invariants | **TiDB** NewSQL (`256 MiB` Region / `384 MiB` split + TiFlash HTAP) or Vitess + **PostgreSQL RLS** + **Transactional Outbox** (`FOR UPDATE SKIP LOCKED` / Debezium CDC) + **3-Phase Saga** (Compensatable → Pivot → Retryable) + **etcd Lease + Monotonic Fencing Token** + DB Unique Index + **IETF RFC 10017 BFF Auth** + SPIFFE/SPIRE mTLS + **SLO Error Budget** + **Chaos Mesh** + FinOps | **DO NOT** rely on client-side Redis lock checks or Watchdog alone for correctness; **DO NOT** store long-lived JWTs in `localStorage`; **DO NOT** size capacity by daily mean QPS. |

## 3. Sixteen Non-Negotiable Production Iron Rules

1. **Git Collaboration**: Never commit or force-push directly to `main`. Branch (`feat/`, `fix/`, `hotfix/`, `refactor/`, `chore/`), write atomic **Conventional Commits**, resolve 3-way merge conflicts without blind `--ours`/`--theirs`, and **NEVER `git rebase` commits already pushed to a shared branch** (use `git merge`).
2. **CI/CD & Graceful Shutdown**: Gate PRs with `lint + tests + gitleaks secret scan`. Build **immutable Docker images tagged by `GIT_SHA`** (NEVER `:latest`). Promote via Staging → **10% Canary** (`5xx > 1.5%` auto-rollback). Wire **`SIGTERM` graceful shutdown** (flip `/healthz/ready` → `503`, drain in-flight requests, close pools).
3. **Zero-Downtime DB Migrations & Queries**: Never `DROP`/`RENAME` columns while `v1` and `v2` pods coexist — use **3-Release Expand-and-Contract**. Never ship leading-wildcard `LIKE '%foo%'`, `SELECT *`, or deep `OFFSET` pagination (use cursor pagination `WHERE id < :cursor`).
4. **DB Pools & Short Transactions**: Size pools via `floor(dbMaxConns * 0.7 / maxReplicas)` (use PgBouncer/ProxySQL at scale). **NEVER call external HTTP/payment APIs inside an open SQL transaction!** Run automated PITR backups + monthly restore drills.
5. **API Contracts & Errors**: External APIs use `HTTP+JSON`, exact status codes (`201/401/403/409/422/429`), **RFC 9457 Problem Details** (`application/problem+json`, never leaking stack traces), and **`Idempotency-Key`** on state-changing `POST`s. Internal RPCs use `gRPC+Protobuf` with retired field numbers permanently locked by `reserved`.
6. **Auth (2026 IETF RFC 10017)**: Never store Access/Refresh JWTs in `localStorage` (`BBOC` is XSS-vulnerable). Prefer **BFF** (tokens server-side; browser holds `HttpOnly; Secure; SameSite=Lax` Cookie + CSRF token + CSP) + mandatory **PKCE** on OAuth/OIDC. Enforce **PostgreSQL RLS** on shared multi-tenant tables and **SPIFFE/SPIRE** mTLS internally.
7. **OWASP Practical Hardening**: Parameterized SQL ONLY (zero string interpolation); verify actor/tenant from session (anti-IDOR/BOLA); validate outbound user URLs against private/metadata IPs `169.254.169.254` (anti-SSRF); strict CORS allowlist (never `*` or blind Origin reflection with `credentials: true`); hash passwords with **`Argon2id`** (never MD5/SHA1/SHA256); sandbox uploaded files; enforce HSTS/CSP/`nosniff`.
8. **HTTP/CDN Caching & Core Web Vitals**: Content-hashed assets get `public, max-age=31536000, immutable`; HTML shells get `no-cache` + `ETag`; **authenticated APIs MUST send `Cache-Control: private, no-store`**. Target `LCP <= 2.5s`, `INP <= 200ms`, `CLS <= 0.1`; prefer SSG/SSR over heavy SPAs for content pages.
9. **Cache Consistency & Penetration**: Follow **Cache-Aside** (update DB first, then `DEL` cache + randomized TTL). Guard fake-key floods with a **Bloom Filter** (`5.71 MB` holds 5M keys @ 1% FP) + short-TTL null cache; never delete bits in a standard Bloom filter or unverified ghost keys in a Counting Bloom Filter.
10. **Stateless Instances & Load Balancing**: Externalize sessions to Redis. Pair Nginx `least_conn` or **PEWMA** (`ewma = 0.72*ewma + 0.28*lat; argmin(ewma*(q+1))`) with **`max_fails` / `fail_timeout`** health checks to prevent fast-500 traffic black holes.
11. **Containers & Memory**: Containers are kernel-shared host processes (**8 Linux Namespaces** + `cgroup v2`), NOT VMs. Run non-root, pin base versions, set CPU/memory limits, JVM `-XX:MaxRAMPercentage=75.0`, and `readinessProbe`. Isolate untrusted code with **gVisor / Kata Containers**.
12. **Resilience**: Set explicit timeouts on every outbound call (`upstream > downstream`). Isolate dependencies with **Bulkheads** + **Sliding-Window Circuit Breakers** (`minCalls >= 10`, `window=20`, `>=50%` → `OPEN`, `3` `HALF_OPEN` probes) + graceful **Degradation**. Retry ONLY idempotent calls with exponential backoff + jitter.
13. **2026 Kubernetes Edge, KEDA & Mesh**: New K8s ingress MUST use **Gateway API** (`GatewayClass` → `Gateway` [TLS/`allowedRoutes`] → `HTTPRoute`); community `kubernetes/ingress-nginx` retired read-only on `2026-03-24`. KEDA `minReplicaCount: 0` is for async workers ONLY (`>= 2` + Cron pre-warm for sync APIs). Skip Service Mesh for `<50` homogeneous services; if using **Istio Ambient Mesh**, allow **TCP `15008`** in `NetworkPolicy`.
14. **Async & Distributed Consistency**: Eliminate dual-write gaps via **Transactional Outbox** (business write + `outbox_events` in one ACID tx; relay via `FOR UPDATE SKIP LOCKED` or Debezium CDC) + consumer `event_id` deduplication. Never roll back past a Saga **Pivot**; retry forward.
15. **Concurrency & Locking**: Efficiency locks use Redis `SET NX PX` + **atomic Lua compare-and-delete** (never bare `DEL`). Correctness locks (money/seats/inventory) MUST use consensus lease (**etcd**) + **Monotonic Fencing Token** checked at DB (`WHERE last_token < :token`) + **`UNIQUE INDEX`**.
16. **Observability, Testing & Capacity**: Instrument **OpenTelemetry** (`OTLP :4317`, `W3C traceparent`, Head + Tail Sampling) into **Grafana LGTM** (`Exemplars`, `RED` + `USE`, monitoring **DB pool saturation** & **Linux 100ms CFS Throttling**). Target the **`~28 ms` sync latency budget**, test SQL/locks against real engines (never mocked DBs), and size capacity for **burst peak × retries**, never daily mean.

## 4. Executable CLI Toolkit (Portable, Zero Dependencies, Node v18+)

Run any tool from this skill's directory (pass `--help` on any script for full options):

```bash
# 1. Stage selection, Mean-Trap burst math, DB pool sizing, Bloom RAM & SLO budget
node scripts/arch-advisor.mjs --dau 200000 --burst-pct 10 --burst-sec 10 --retry-mult 3 --team 12 --replicas 16 --db-max-conns 200 --bloom-items 5000000 --slo 99.95

# 2. Scaffold production baseline (.gitignore, .env.example, PR template, CI+gitleaks, pinned Dockerfile)
node scripts/scaffold-web-baseline.mjs --dir "<target-project>" --stack node --dry-run

# 3. Scan any website repo against 26 production & OWASP anti-patterns
node scripts/audit-web-repo.mjs --dir "<target-project>" --strict

# 4. Pre-commit & pre-PR Git hygiene guard (branch, Conventional Commits, conflicts, secrets, .gitignore)
node scripts/git-hygiene-check.mjs --dir "<target-project>" --msg "feat(orders): add Idempotency-Key guard" --strict
```

## 5. Task → Reference Routing Table (Load On Demand)

| Active Engineering Task | Load Only These References |
| :--- | :--- |
| Git workflow, commit messages, conflicts, PR/CI-CD, DB migrations, API pagination, `SIGTERM` | [00 · Git, CI/CD, Migrations & API Hygiene](./references/00-git-cicd-and-engineering-workflow.md) |
| Nginx LB/PEWMA, MySQL indexes/replicas, Redis Cache-Aside, Bloom filters, Docker 8 Namespaces | [01 · Foundations, LB, Cache, Bloom & Containers](./references/01-foundations-and-scaling.md) |
| Microservices, gRPC/Protobuf wire math, K8s/KEDA, Circuit Breakers, Gateway API, Service Mesh | [02 · Microservices, K8s/KEDA, Resilience & Mesh](./references/02-microservices-and-mesh.md) |
| Kafka/MQ peak shaving, TiDB HTAP, PostgreSQL RLS, Outbox + 3-Phase Saga, Fencing Token locks | [03 · Queues, Distributed SQL, Outbox/Saga & Locks](./references/03-async-data-and-consistency.md) |
| RFC 10017 BFF/TMB/BBOC auth, SPIFFE/SPIRE, OTel LGTM, CFS throttling, 28ms budget, SLO/Chaos/FinOps | [04 · Security, OTel Observability, Capacity & FinOps](./references/04-security-observability-sre.md) |
| Live outage triage (`504`, `ERROR 1040`, dual-write loss, seat double-booking, Ingress/15008 break) | [05 · 5 High-Severity Production Incident Runbooks](./references/05-incident-runbooks.md) |
| Copy-ready Nginx, Docker, K8s, KEDA, SQL, RLS, Lua, CI/CD, SSRF, CORS, PgBouncer & `k6` configs | [06 · 25 Copy-Ready Production Blueprints](./references/06-production-configs.md) |
| CDN/HTTP `Cache-Control`, Core Web Vitals (`LCP/INP/CLS`), OWASP (SQLi/SSRF/IDOR/CORS/Argon2id), DB pools, PITR & Testing Pyramid | [07 · Frontend Perf, OWASP Security, Pools & Testing](./references/07-frontend-perf-security-and-testing.md) |
