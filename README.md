<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/banner-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="./assets/banner-light.svg" />
    <img src="./assets/banner-dark.svg" alt="Web Architecture Playbook — Stop AI coding assistants from shipping toy demos that break in production" width="100%"/>
  </picture>
</p>

<p align="center">
  <strong>Stop Claude Code, Cursor, Windsurf &amp; Antigravity from shipping toy demos that break in production.</strong><br/>
  Drop-in 2026 Agent Skill + 4 zero-dependency Node.js CLIs for 26-rule OWASP &amp; production audits, <code>--ai-prompt</code> auto-remediation, capacity presets, and PR gatekeeping.
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/web-architecture-playbook"><img src="https://img.shields.io/npm/v/web-architecture-playbook?color=38bdf8&amp;label=npm" alt="npm version"/></a>
  <a href="https://www.npmjs.com/package/web-architecture-playbook"><img src="https://img.shields.io/npm/dw/web-architecture-playbook?color=3FB950&amp;label=downloads" alt="npm weekly downloads"/></a>
  <a href="https://github.com/marketplace/actions/web-architecture-playbook-audit"><img src="https://img.shields.io/badge/Marketplace-GitHub%20Action-58A6FF.svg" alt="GitHub Actions Marketplace"/></a>
  <a href="https://github.com/jimalik0113-coder/web-architecture-playbook/actions/workflows/ci.yml"><img src="https://github.com/jimalik0113-coder/web-architecture-playbook/actions/workflows/ci.yml/badge.svg" alt="CI"/></a>
  <a href="https://jimalik0113-coder.github.io/web-architecture-playbook/"><img src="https://img.shields.io/badge/Live%20Calculator-GitHub%20Pages-3FB950.svg" alt="Live Interactive Calculator"/></a>
  <a href="https://nodejs.org"><img src="https://img.shields.io/badge/node-%3E%3D18.0.0-34d399.svg" alt="Node >= 18"/></a>
  <img src="https://img.shields.io/badge/dependencies-zero-a78bfa.svg" alt="Zero Dependencies"/>
  <img src="https://img.shields.io/badge/audit%20rules-26-f59e0b.svg" alt="26 Audit Rules"/>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-yellow.svg" alt="MIT License"/></a>
</p>

<p align="center">
  <strong>English</strong> · <a href="./README.zh-CN.md">简体中文</a> · <a href="https://www.npmjs.com/package/web-architecture-playbook">npm Package</a> · <a href="https://github.com/marketplace/actions/web-architecture-playbook-audit">GitHub Action</a> · <a href="https://jimalik0113-coder.github.io/web-architecture-playbook/">Interactive Calculator</a> · <a href="./SKILL.md">Agent Entrypoint (SKILL.md)</a> · <a href="./CONTRIBUTING.md">Contribute a Rule</a>
</p>

---

### Try It On Your Own Repo in 3 Seconds (Zero Install)

```bash
# 1. Audit your repo (or test on ./examples/vulnerable-starter)
npx web-architecture-playbook audit .

# 2. Generate a structured remediation prompt to paste straight into Claude Code / Cursor
npx web-architecture-playbook audit . --ai-prompt
```

*(On mobile? Try the **[Live Interactive Capacity Calculator & 26-Rule Explorer](https://jimalik0113-coder.github.io/web-architecture-playbook/)** right in your browser!)*

<p align="center">
  <img src="./assets/demo.gif" alt="Live terminal demo: auditing an AI-generated web app in milliseconds, catching the 130x Mean Trap, and passing Grade A+ with Git hygiene checks" width="920"/>
</p>

---

## Why This Exists: Raw AI Output vs. With This Skill

AI coding assistants are fantastic at generating plausible demos — and notorious for shipping subtle production timebombs (or over-engineering a 500-DAU MVP into microservices + Kafka). Dumping a 50 KB prompt into context degrades model reasoning; instead, this skill uses **Progressive Disclosure** (`SKILL.md` + 8 focused on-demand manuals) paired with **4 executable verification CLIs** that enforce production invariants deterministically.

| Production Concern | Default AI Output (Breaks in Prod) | With Web Architecture Playbook |
| :--- | :--- | :--- |
| **Browser Auth** | Stores long-lived JWT in `localStorage` (1-line XSS theft) | **IETF RFC 10017 BFF** (`HttpOnly; Secure; SameSite=Lax`) + PKCE + CSRF + CSP |
| **DB Schema Changes** | `ALTER TABLE DROP/RENAME` locks tables & crashes live `v1` pods | **3-Release Expand-and-Contract** zero-downtime migrations + cursor pagination |
| **Concurrency & Locks** | Bare Redis `SET NX` + `DEL` (fails STW GC pauses → double-booking) | **etcd Lease + Monotonic Fencing Token** (`WHERE last_token < ?`) + `UNIQUE INDEX` |
| **2026 K8s Ingress** | Retired community `kubernetes/ingress-nginx` (`2026-03-24`) + snippets | **Kubernetes Gateway API** (`Gateway` TLS/whitelist + namespace `HTTPRoute` canary) |
| **Capacity & DB Pools** | Sizes by daily mean QPS (`451 QPS`) & opens `100` DB conns/pod | Exposes **130× Mean Trap** (`58,500 peak QPS`), **PgBouncer pool math**, `5.71 MB` Bloom |
| **Git & Releases** | Commits to `main`, deploys `:latest`, zero graceful shutdown | Protected branches, **Conventional Commits**, `gitleaks`, `GIT_SHA` images, **`SIGTERM` drain** |

---

## Core Engineering Impact & Reproducible Benchmarks (2026)

Every guardrail in this playbook is verifiable locally — cutting AI-generated starter defects from **`GRADE F` (4 HIGH, 6 MEDIUM) → `GRADE A+` (0 findings)** in `<10 ms`, exposing the **130× burst Mean Trap**, and enforcing a **`28 ms` end-to-end sync latency budget**:

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/architecture-benchmark-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="./assets/architecture-benchmark-light.svg" />
    <img src="./assets/architecture-benchmark-dark.svg" alt="Core engineering impact: (a) 26-rule auto-audit impact GRADE F to A+, (b) 130x Capacity Mean Trap at 1.95M DAU, (c) 28 ms end-to-end sync latency budget" width="100%"/>
  </picture>
</p>

**Reproduce this `GRADE F (10) → GRADE A+ (0)` benchmark locally in 3 seconds** (verified on every CI run):

```bash
# Unassisted AI starter -> GRADE F (4 HIGH, 6 MEDIUM)
npx web-architecture-playbook audit ./examples/vulnerable-starter

# Generate exact remediation prompt for Claude Code / Cursor
npx web-architecture-playbook audit ./examples/vulnerable-starter --ai-prompt

# Same app after applying Web Architecture Playbook -> GRADE A+ (0 findings)
npx web-architecture-playbook audit ./examples/production-ready --strict
```

---

## How Agents Use It (Zero Context Bloat)

```mermaid
flowchart LR
  A["1. Size & Stage\narch-advisor.mjs"] --> B["2. Scaffold Baseline\nscaffold-web-baseline.mjs"]
  B --> C["3. Load 1-2 Manuals\nSKILL.md Routing Table"]
  C --> D["4. Audit 26 Rules\naudit-web-repo.mjs --strict"]
  D --> E["5. Pre-Commit Guard\ngit-hygiene-check.mjs --strict"]
```

---

## 1-Command Installation (Claude Code · Cursor · Antigravity · Windsurf · Codex)

```bash
# Option A: Install directly via npx (copies SKILL.md, references/, scripts/, bin/)
npx web-architecture-playbook install claude       # ~/.claude/skills/
npx web-architecture-playbook install cursor       # .cursor/skills/
npx web-architecture-playbook install antigravity  # ~/.gemini/config/skills/
npx web-architecture-playbook install project      # .agents/skills/ (team Git)

# Option B: Clone directly via Git (requires only Node.js >= 18, zero npm install)
git clone https://github.com/jimalik0113-coder/web-architecture-playbook.git ~/.claude/skills/web-architecture-playbook
```

Once installed, your coding agent automatically activates [SKILL.md](./SKILL.md) whenever you architect, build, harden, review, commit, or debug a web application.

---

## 4 Zero-Dependency CLI Tools

Every CLI supports `--help`, `--json`, `--strict`, and runs with bare **Node.js >= 18** (`wap` / `web-architecture-playbook` / `node scripts/*.mjs`):

```bash
# 1. Audit any web repo against 26 OWASP & production rules (or generate --ai-prompt fix loop)
npx web-architecture-playbook audit . --strict
npx web-architecture-playbook audit . --ai-prompt

# 2. Instant architecture presets (startup | growth | scale) or zero-dep interactive wizard
npx web-architecture-playbook advisor --preset growth
npx web-architecture-playbook advisor --interactive

# 3. Scaffold .gitignore, .env.example, PR checklist, CI+gitleaks & pinned non-root Dockerfile
npx web-architecture-playbook scaffold ./my-app --stack node --dry-run

# 4. Pre-commit & pre-PR Git guard (branch, Conventional Commits, conflicts, staged secrets, .gitignore)
npx web-architecture-playbook git-check . --msg "feat(orders): add Idempotency-Key" --strict
```

---

## Gate Every Pull Request (GitHub Action + Grade A+ Badge)

Drop this **10-line workflow** into `.github/workflows/wap-audit.yml` to audit every PR automatically and publish a Markdown Grade summary:

```yaml
name: Production Architecture Audit
on: [pull_request]
jobs:
  audit:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: jimalik0113-coder/web-architecture-playbook@v3.2.0
        with:
          path: "."
          strict: "true"
```

Once your repo passes `--strict` with **0 HIGH, 0 MEDIUM**, showcase your **Grade A+ Badge**:

```markdown
[![Web Architecture Grade A+](https://img.shields.io/badge/Web%20Arch%20Audit-Grade%20A%2B-3FB950.svg)](https://github.com/jimalik0113-coder/web-architecture-playbook)
```

---

## Progressive-Disclosure Knowledge Map

<details open>
<summary><strong>8 Focused Manuals + 25 Production Blueprints (click to collapse)</strong></summary>

| File | Coverage |
| :--- | :--- |
| [SKILL.md](./SKILL.md) | Agent entrypoint: 5-step execution loop, 4-stage anti-overengineering matrix, 16 Iron Rules, task routing table |
| [references/00-git-cicd-and-engineering-workflow.md](./references/00-git-cicd-and-engineering-workflow.md) | Git DAG, Conventional Commits, `merge` vs `rebase`, 3-way conflicts, PR/CR rubric, CI/CD Canary (`5xx > 1.5%`), Expand-and-Contract DB migrations, cursor pagination, `Idempotency-Key`, `SIGTERM` drain |
| [references/01-foundations-and-scaling.md](./references/01-foundations-and-scaling.md) | Latency hierarchy, B+ trees, Nginx `least_conn` & PEWMA formula, Primary/Replica lag, Cache-Aside, Bloom & CBF ghost-delete trap, Linux 8 Namespaces & `cgroup v2` |
| [references/02-microservices-and-mesh.md](./references/02-microservices-and-mesh.md) | Outer HTTP/JSON vs inner gRPC/Protobuf wire math (`reserved`), K8s reconciliation loop, KEDA + Cron pre-warming, Circuit Breaker exact state machine, Gateway API (2026), Sidecar vs Ambient (`15008`) vs Cilium eBPF |
| [references/03-async-data-and-consistency.md](./references/03-async-data-and-consistency.md) | Kafka/MQ peak shaving & lag triage, TiDB (`256/384 MiB` + TiFlash `ReadIndex`), PostgreSQL RLS, Transactional Outbox (`FOR UPDATE SKIP LOCKED`/Debezium), 3-Phase Saga, etcd Fencing Token + Lua unlock |
| [references/04-security-observability-sre.md](./references/04-security-observability-sre.md) | IETF RFC 10017 BFF vs TMB vs BBOC, SPIFFE/SPIRE mTLS, OpenTelemetry + Grafana LGTM (`Exemplars`, RED/USE, Linux 100ms CFS Throttling), `~28 ms` sync latency budget, 130× Mean Trap, SLO/Chaos/FinOps |
| [references/05-incident-runbooks.md](./references/05-incident-runbooks.md) | 5 step-by-step ICS outage playbooks (`504` avalanche, MySQL `ERROR 1040`, dual-write loss, concurrent oversell, Ingress/15008 break) |
| [references/06-production-configs.md](./references/06-production-configs.md) | **25 copy-ready blueprints**: Nginx, Cache-Aside, Docker, Protobuf, KEDA, Resilience4j, Gateway API, Outbox SQL, OTel Tail Sampling, Ambient `NetworkPolicy`, Fencing Token SQL, BFF Cookie, Chaos Mesh, GitHub Actions CI/CD, `.gitignore`/PR template, `SIGTERM` + `Idempotency-Key`, Expand-Contract + Cursor SQL, PostgreSQL RLS, Redis Lua unlock, Security Headers/CORS, SSRF Guard, PgBouncer, `k6` Spike Test, RFC 9457 Problem Details |
| [references/07-frontend-perf-security-and-testing.md](./references/07-frontend-perf-security-and-testing.md) | HTTP/CDN `Cache-Control` matrix, Core Web Vitals (`LCP/INP/CLS`), OWASP hardening (SQLi/IDOR/SSRF/CORS/Argon2id/uploads/headers), DB connection pool math, No-HTTP-in-TX rule, PITR restore drills & Testing Pyramid |

</details>

<details>
<summary><strong>All 26 Automated Audit Rules in <code>audit-web-repo.mjs</code> (click to expand)</strong></summary>

| Rule ID | Severity | What It Catches |
| :--- | :---: | :--- |
| `AUTH-01` | HIGH | JWT / auth token persisted in `localStorage` / `sessionStorage` (BBOC anti-pattern) |
| `AUTH-02` | HIGH | `Set-Cookie` / `res.cookie()` missing `HttpOnly` or `SameSite` |
| `SEC-01` | HIGH | Hardcoded AWS keys, private keys, or API secrets committed to repo |
| `SEC-02` | HIGH | Dangerous CORS `*` or blind `req.headers.origin` reflection with `credentials: true` |
| `SEC-03` | HIGH | SQL Injection via template literal `${...}` or Python `f"..."` inside `.query()` / `.execute()` |
| `SEC-04` | HIGH | Weak password hashing (`MD5`, `SHA-1`, or raw `SHA-256`) |
| `SEC-05` | MEDIUM | Raw user-supplied URL passed to `fetch`/`axios`/`requests` without SSRF IP guard |
| `GW-01` | HIGH | Dangerous `ingress-nginx` snippet annotations (community repo retired `2026-03-24`) |
| `GW-02` | MEDIUM | Legacy `Ingress` targeting `ingressClassName: nginx` instead of Gateway API |
| `LB-01` | MEDIUM | Nginx `least_conn` upstream missing `max_fails`/`fail_timeout` (500 black-hole trap) |
| `DB-01` | MEDIUM | Leading-wildcard `LIKE '%...'` full-table scan |
| `DB-02` | MEDIUM | Deep `OFFSET` pagination or `SELECT * FROM` in production queries |
| `RES-01` | MEDIUM | Outbound `fetch()` missing `AbortSignal.timeout()` / explicit timeout |
| `TX-01` | MEDIUM | External HTTP call inside an active SQL transaction (`$transaction` / `.transaction`) |
| `CACHE-01` | MEDIUM | `Cache-Control: public` near authenticated/private API routes (`/api/me`, `Set-Cookie`) |
| `K8S-01` / `K8S-02` | MEDIUM | Kubernetes `Deployment` missing `resources.limits` or `readinessProbe` |
| `K8S-03` | MEDIUM | KEDA `ScaledObject` setting `minReplicaCount: 0` on a synchronous user-facing API |
| `DOCKER-01` | MEDIUM | Java `Dockerfile` missing `-XX:MaxRAMPercentage` (cgroup v2 OOMKilled risk) |
| `DOCKER-02` | MEDIUM | Mutable `:latest` image tag in `Dockerfile` or K8s manifest |
| `RPC-01` | HIGH | Protobuf message with field-number gaps missing `reserved` lock |
| `LOCK-01` / `LOCK-02` | MEDIUM | Redis lock without DB Fencing Token guard, or unsafe bare `del()` unlock without Lua check |
| `MESH-01` | HIGH | `NetworkPolicy` alongside Istio Ambient/ztunnel missing TCP `15008` (HBONE) |
| `SHUTDOWN-01` | MEDIUM | HTTP server entrypoint missing `SIGTERM` graceful shutdown handler |
| `GIT-01` | HIGH | Leftover merge conflict markers (`<<<<<<<`) or `.env` unprotected by `.gitignore` |

</details>

---

## Verify Locally & Contribute

```bash
git clone https://github.com/jimalik0113-coder/web-architecture-playbook.git
cd web-architecture-playbook
npm test   # Runs 153 assertions across all 4 CLIs, 26 audit rules, 4 stacks, and link integrity
```

Run `audit` on your own web repo — spotted a production failure mode we didn't cover yet? **PRs for Rule #27+ are warmly welcomed!** See [CONTRIBUTING.md](./CONTRIBUTING.md).

## License

[MIT](./LICENSE) — free to adopt, fork, and ship across personal and commercial AI agent workflows.
