# Web Architecture Playbook (2026 · Agent Skill)

[![Node >= 18](https://img.shields.io/badge/node-%3E%3D18.0.0-brightgreen.svg)](https://nodejs.org)
[![Zero Dependencies](https://img.shields.io/badge/dependencies-zero-blue.svg)](#cli-toolkit)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)

An open-source, **2026-calibrated production website & backend engineering Agent Skill** that teaches AI coding agents (Antigravity, Claude Code, Cursor, Codex, OpenCode, Windsurf) how to design, scaffold, secure, test, commit, deploy, scale, and troubleshoot real production web applications — from a single-server MVP monolith to a 1M+ DAU cloud-native platform.

> **中文简介**：这是一套可直接安装给各类 AI 编程助手的**全生命周期生产级建站与后端架构 Skill（2026 校订版）**。涵盖防过度设计四阶段选型、Git 协作与 Conventional Commits、CI/CD 不可变镜像与灰度回滚、零停机数据库迁移、OWASP 安全与 RFC 10017 BFF 认证、HTTP/CDN 缓存与 Core Web Vitals、MySQL/PgBouncer/Redis/布隆过滤器、Docker 8 类 Namespace/K8s/KEDA/Gateway API、熔断/舱壁/Outbox/Saga/围栏令牌分布式锁、OpenTelemetry LGTM 可观测性、5 套高危故障 Runbook、**25 份生产配置蓝图**以及 **4 个零依赖自动化 CLI 工具**。

---

## Why This Skill Exists

Most AI coding agents either **over-engineer a 500-DAU MVP into microservices + Kafka** OR **ship subtle production timebombs**:
- Storing JWTs in `localStorage` instead of **IETF RFC 10017 BFF** / `HttpOnly; Secure; SameSite` cookies
- Committing straight to `main`, rebasing shared branches, or deploying mutable `:latest` Docker images
- Deploying retired community `kubernetes/ingress-nginx` (archived read-only `2026-03-24`) instead of **Gateway API**
- Sizing servers by daily average QPS instead of **burst peak × retries** (the 130× Mean Trap)
- Trusting bare Redis locks under STW GC pauses instead of **Monotonic Fencing Tokens + DB `UNIQUE INDEX`**
- Holding SQL transactions open across external HTTP calls, or leaking authenticated JSON via `Cache-Control: public`

This skill gives agents **progressive-disclosure manuals** (`SKILL.md` + 8 focused references) paired with **4 executable zero-dependency verification CLIs** so production standards are enforced automatically — not just suggested.

---

## Quick Install (Works Across AI Coding Agents)

Clone into your agent's skill directory (requires only **Node.js v18+**, zero `npm install`):

```bash
# Antigravity (global)
git clone https://github.com/jimalik0113-coder/web-architecture-playbook.git ~/.gemini/config/skills/web-architecture-playbook

# Antigravity / Open Agent Skills (project-local, shared with team via Git)
git clone https://github.com/jimalik0113-coder/web-architecture-playbook.git .agents/skills/web-architecture-playbook

# Claude Code (global)
git clone https://github.com/jimalik0113-coder/web-architecture-playbook.git ~/.claude/skills/web-architecture-playbook

# Cursor (project-local)
git clone https://github.com/jimalik0113-coder/web-architecture-playbook.git .cursor/skills/web-architecture-playbook
```

Once installed, the agent auto-discovers [SKILL.md](./SKILL.md) via progressive disclosure whenever you build, scale, harden, review, commit, or debug a website.

---

## Included CLI Toolkit (Zero External Dependencies)

Every script runs with bare `node` (Node v18+) and supports `--help` and `--json`:

### 1. Architecture & Capacity Sizing Advisor (`scripts/arch-advisor.mjs`)
Selects Stage 1–4, detects burst **Mean Traps**, sizes **DB connection pools / PgBouncer**, computes **Bloom filter RAM**, and calculates monthly **SLO error budgets**:

```bash
node scripts/arch-advisor.mjs \
  --dau 200000 --burst-pct 10 --burst-sec 10 --retry-mult 3 \
  --team 12 --replicas 16 --db-max-conns 200 \
  --bloom-items 5000000 --slo 99.95
```

### 2. Production Baseline Scaffolder (`scripts/scaffold-web-baseline.mjs`)
Bootstraps `.gitignore`, `.env.example`, `.github/pull_request_template.md`, `.github/workflows/ci.yml` (`gitleaks` secret scan + `GIT_SHA` immutable image), and a pinned non-root `Dockerfile` (`node` | `python` | `go` | `java`):

```bash
node scripts/scaffold-web-baseline.mjs --dir /path/to/my-web-app --stack node --dry-run
node scripts/scaffold-web-baseline.mjs --dir /path/to/my-web-app --stack node
```

### 3. Production & OWASP Repo Auditor — 26 Rules (`scripts/audit-web-repo.mjs`)
Scans any web repo for 26 real-world production & OWASP traps (auth cookies/`localStorage`, hardcoded secrets, CORS wildcard+credentials, SQLi interpolation, weak password hashing, SSRF, private-route public caching, HTTP inside DB transactions, `LIKE '%...'`, deep `OFFSET`/`SELECT *`, missing `fetch` timeouts, `SIGTERM` graceful shutdown, Nginx `least_conn` without `max_fails`, retired `ingress-nginx` snippets, `:latest` images, Java `MaxRAMPercentage`, K8s limits/readiness, KEDA sync scale-to-zero, Protobuf `reserved`, Ambient Mesh `15008`, Redis lock Fencing Token & Lua unlock, merge conflicts):

```bash
node scripts/audit-web-repo.mjs --dir /path/to/my-web-app --strict
```

### 4. Git Collaboration & Pre-PR Hygiene Guard (`scripts/git-hygiene-check.mjs`)
Run before `git commit` or opening a PR to block direct `main` commits, validate **Conventional Commits** (`--msg` + history), catch leftover merge conflict markers, block staged `.env`/private keys/hardcoded secrets/`>2MB` blobs, check `.gitignore`, and warn against rebasing shared upstream branches:

```bash
node scripts/git-hygiene-check.mjs --dir /path/to/my-web-app --msg "feat(orders): add Idempotency-Key guard" --strict
```

---

## Knowledge Architecture (Progressive Disclosure)

| File | Coverage |
| :--- | :--- |
| [SKILL.md](./SKILL.md) | Agent entrypoint: 5-step execution loop, 4-stage anti-overengineering matrix, 16 Iron Rules, task routing table |
| [references/00-git-cicd-and-engineering-workflow.md](./references/00-git-cicd-and-engineering-workflow.md) | Git DAG, Conventional Commits, `merge` vs `rebase`, 3-way conflicts, PR/CR rubric, CI/CD Canary (`5xx > 1.5%`), Expand-and-Contract DB migrations, cursor pagination, `Idempotency-Key`, `SIGTERM` shutdown |
| [references/01-foundations-and-scaling.md](./references/01-foundations-and-scaling.md) | Hardware latency hierarchy, B+ trees, Nginx `least_conn` & PEWMA formula, Primary/Replica lag, Cache-Aside, Bloom & CBF ghost-delete trap, Linux 8 Namespaces & `cgroup v2` |
| [references/02-microservices-and-mesh.md](./references/02-microservices-and-mesh.md) | Outer HTTP/JSON vs inner gRPC/Protobuf wire math (`reserved`), K8s reconciliation loop, KEDA + Cron pre-warming, Circuit Breaker exact state machine, Gateway API (2026), Sidecar vs Ambient Mesh (`15008`) vs Cilium eBPF |
| [references/03-async-data-and-consistency.md](./references/03-async-data-and-consistency.md) | Kafka/MQ peak shaving & lag triage, TiDB (`256/384 MiB` + TiFlash `ReadIndex`), PostgreSQL RLS, Transactional Outbox (`FOR UPDATE SKIP LOCKED`/Debezium), 3-Phase Saga, etcd Monotonic Fencing Token + Lua unlock |
| [references/04-security-observability-sre.md](./references/04-security-observability-sre.md) | IETF RFC 10017 BFF vs TMB vs BBOC, SPIFFE/SPIRE mTLS, OpenTelemetry + Grafana LGTM (`Exemplars`, RED/USE, Linux 100ms CFS Throttling), `~28 ms` sync latency budget, 130× Mean Trap, SLO/Chaos/FinOps |
| [references/05-incident-runbooks.md](./references/05-incident-runbooks.md) | 5 step-by-step ICS outage playbooks (`504` avalanche, MySQL `ERROR 1040`, dual-write loss, concurrent oversell, Ingress/15008 outage) |
| [references/06-production-configs.md](./references/06-production-configs.md) | **25 copy-ready production blueprints** (Nginx, Cache-Aside, Docker, Protobuf, KEDA, Resilience4j, Gateway API, Outbox SQL, OTel Tail Sampling, Ambient `NetworkPolicy`, Fencing Token SQL, BFF Cookie, Chaos Mesh, GitHub Actions CI/CD, `.gitignore`/PR template, `SIGTERM` + `Idempotency-Key`, Expand-and-Contract + Cursor SQL, PostgreSQL RLS, Redis Lua unlock, Security Headers/CORS, SSRF Guard, PgBouncer, `k6` Spike Test, RFC 9457 Problem Details) |
| [references/07-frontend-perf-security-and-testing.md](./references/07-frontend-perf-security-and-testing.md) | HTTP/CDN `Cache-Control` matrix, Core Web Vitals (`LCP/INP/CLS`), OWASP practical hardening (SQLi/IDOR/SSRF/CORS/Argon2id/uploads/headers), DB connection pool math, No-HTTP-in-TX rule, PITR restore drills & Testing Pyramid |

---

## Verify Locally

Run the built-in self-test suite (verifies all 4 CLIs, all 26 audit rules, 0 false positives on clean code, real Git repo checks, scaffold output validation, portability check, and all internal Markdown links):

```bash
npm test
# or directly:
node test/run-tests.mjs
```

## License

[MIT](./LICENSE) — free to adopt, fork, and bundle into personal or commercial agent workflows.
