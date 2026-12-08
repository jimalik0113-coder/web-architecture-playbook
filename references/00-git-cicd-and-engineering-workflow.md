# 00 · Git Collaboration, CI/CD Delivery, Zero-Downtime Migrations & API Hygiene

A production website succeeds or fails long before Kubernetes — it starts with disciplined Git commits, safe conflict resolution, automated CI/CD gates, zero-downtime schema changes, and clean HTTP API contracts. Follow this workflow on **every** repository you touch.

---

## 1. Git DAG Internals & Iron Rules (Ch01)

- **Under the Hood**:
  - Every **Commit** is an immutable snapshot with a 40-char SHA fingerprint and parent pointer(s) forming a **DAG** (Directed Acyclic Graph).
  - Every **Branch** is just a **40-byte text pointer** to a commit SHA (creating/switching branches takes `< 1 ms`).
- **Branch Protection & Naming**:
  - **NEVER commit or force-push directly to `main` / `master` / `production`.**
  - Always branch from up-to-date `main`:
    - `feat/<scope>` — new capability (e.g., `feat/cursor-pagination`)
    - `fix/<scope>` — bug fix (e.g., `fix/redis-null-cache`)
    - `hotfix/<scope>` — urgent production incident patch
    - `refactor/<scope>` — behavior-preserving cleanup
    - `chore/<scope>` — deps, CI, config, docs

## 2. Conventional Commits & Atomic Commit Discipline

Format every commit message as `<type>(<optional-scope>): <imperative summary>` so changelogs, automated releases, and `git revert` work cleanly:

| Type | When to Use | Example |
| :--- | :--- | :--- |
| `feat` | User-visible or API feature | `feat(orders): add Idempotency-Key support for POST /orders` |
| `fix` | Production or test bug fix | `fix(nginx): add max_fails health check to least_conn upstream` |
| `perf` | Measurable latency/memory gain | `perf(catalog): replace OFFSET with cursor pagination` |
| `refactor` | Structural change, same behavior | `refactor(auth): extract BFF session store interface` |
| `test` | Add or strengthen tests | `test(lock): verify stale fencing token rejection in DB` |
| `ci` / `build` | CI pipeline, Dockerfile, deps | `ci(release): add gitleaks secret scan and SHA image tag` |
| `docs` / `chore` | Docs, formatting, `.gitignore` | `docs(runbook): document 504 avalanche triage steps` |
| `revert` | Undo an earlier commit cleanly | `revert: feat(orders): ...` |

- **Atomic Commit Rule**: Keep **one logical concern per commit** (do not mix a schema migration, a feature, and unrelated auto-formatting in one commit). If a Canary rollout triggers `5xx > 1.5%`, a clean atomic commit lets the team `git revert <sha>` in seconds without collateral breakage.
- **Pre-Commit Guard**: Always run `git-hygiene-check.mjs` before committing or opening a PR!

## 3. `git merge` vs `git rebase` Decision Tree

| Situation | Use | Why |
| :--- | :--- | :--- |
| **Personal, unpushed feature branch** syncing latest `main` | `git fetch origin && git rebase origin/main` | Replays local commits cleanly on top of `main` for a readable linear DAG. |
| **Shared / already-pushed branch** that teammates may have pulled | **`git merge`** (**NEVER `rebase`**) | `rebase` rewrites every replayed commit's SHA (`c7a2 → r1a2`), breaking teammates' local history and causing duplicate commits or lost code. |
| **Long-running branch with many overlapping conflicts** | **`git merge`** | Resolves all conflicts **once** in a single 3-way merge commit (`M1`), instead of fighting commit-by-commit replay conflicts. |
| **Force-pushing a solo PR branch after squashing/rebasing** | `git push --force-with-lease` ONLY | Refuses to overwrite if anyone else pushed new commits to that branch. **NEVER `git push --force` to `main`/`develop`.** |

### 3-Way Merge Conflict Resolution Protocol
When Git pauses with conflict markers (`<<<<<<<`, `=======`, `>>>>>>>`):
1. **NEVER blindly run `git checkout --ours` or `--theirs`** on shared files — you will silently destroy a teammate's work.
2. Enable 3-way diff context (`git config merge.conflictstyle zdiff3`) so you see **base**, **ours**, and **theirs** side by side.
3. Combine both intents intentionally, remove **every** conflict marker, run unit/integration tests, and verify zero leftover `<<<<<<<` markers before finishing the merge.

## 4. Pull Request, Code Review & Automated CI/CD Pipeline (Ch01, Ch04, Ch15)

### Mandatory PR Description Structure
1. **Problem & Root Cause**: What bug/requirement is addressed (link issue/incident).
2. **Solution & Scope**: Key files/APIs/DB changes made.
3. **Risk & Rollback Plan**: Is the DB migration backward-compatible with running `v1` pods? Can we roll back image tag safely?
4. **Verification Evidence**: Exact test commands run and pass output.

### 6-Point AI Code Review Checklist
Before approving or merging any PR:
- [ ] **Correctness & DB**: High-frequency queries indexed? Multi-step writes in one ACID tx? Zero leading-wildcard `LIKE '%...'` or deep `OFFSET`?
- [ ] **Security**: No `localStorage` JWTs? Cookies have `HttpOnly; Secure; SameSite`? Zero hardcoded keys/tokens? Tenant `WHERE tenant_id = ?` / RLS enforced?
- [ ] **Resilience**: Every outbound HTTP/RPC/DB call has an explicit timeout? Retries restricted to idempotent calls? Graceful `SIGTERM` shutdown wired?
- [ ] **Schema Compatibility**: Protobuf retired field numbers locked with `reserved`? DB schema change safe for simultaneous `v1` + `v2` pods?
- [ ] **Observability**: Structured logs include `trace_id`? Metrics cover RED + USE?
- [ ] **Repo Hygiene**: `.env` gitignored? No build artifacts or large binaries staged?

### 6-Stage Production CI/CD Pipeline
```text
PR Opened → [1. Lint & Typecheck] → [2. Unit + Integration Tests] → [3. Secret Scan (gitleaks)]
         → Merge to main → [4. Immutable Docker Build tagged :sha-<GIT_SHA> (NEVER :latest!)]
         → [5. Staging Deploy + Smoke Test]
         → [6. 10% Canary Rollout (watch 5xx & P99) → Auto-Rollback if 5xx > 1.5% → 100%]
```
- **Continuous Delivery** = automated up to Staging, then a human clicks Promote to Production.
- **Continuous Deployment** = passing automated tests + canary gates promote to 100% automatically.
- **Immutable Artifact Rule**: Build the Docker image **once** and tag it with immutable `GIT_SHA` (and digest `@sha256:...`). Promote that exact digest from Staging → Canary → Prod; **NEVER rebuild per environment or deploy `:latest`** (mutable `:latest` makes rollback unpredictable!).

## 5. Repo Hygiene & Configuration Discipline
- **`.gitignore` Mandatory Baseline**: Always ignore `.env`, `.env.local`, `.env.*.local`, `*.pem`, `*.key`, `node_modules/`, `dist/`, `build/`, `.venv/`, `__pycache__/`, `target/`, OS junk (`.DS_Store`, `Thumbs.db`).
- **`.env.example`**: Commit a template listing every required env key with safe dummy values (e.g., `DATABASE_URL=postgres://user:pass@localhost:5432/app`).
- **Fail-Fast Boot Validation**: Parse and validate all required env vars at process startup — crash immediately with a clear error if `SESSION_SECRET` or `DATABASE_URL` is missing rather than throwing `500` on the first user request.

## 6. Zero-Downtime Database Migrations (Expand-and-Contract Pattern)

During a 10% Canary or K8s rolling update, **`v1` and `v2` application containers run simultaneously against the same database!** A naive `ALTER TABLE DROP COLUMN` or `RENAME COLUMN` instantly breaks every running `v1` pod.

Always split breaking schema changes across **3 safe releases** (mirrors Protobuf's `reserved` backward-compatibility rule):
1. **Release 1 · Expand**:
   - Add the new column (nullable or with safe default) / new table / non-blocking index (`CREATE INDEX CONCURRENTLY` in Postgres; `ALGORITHM=INPLACE, LOCK=NONE` in MySQL).
   - Deploy `v2` writing to **both** old and new columns while still reading the old column (or coalescing `COALESCE(new_col, old_col)`).
2. **Release 2 · Backfill**:
   - Backfill historical rows in **small throttled batches** (`LIMIT 1000` with short sleep between batches) so replication lag and undo logs never spike!
   - Switch reads to the new column once backfill hits 100%.
3. **Release 3 · Contract**:
   - Only AFTER 100% of `v1` instances have terminated and rollback window has passed: stop writing the old column, then drop it in a separate clean migration.

## 7. Production Web API Hygiene & Graceful Shutdown

Apply these defaults on every HTTP API server:

- **Strict HTTP Status Codes**:
  - `200 OK` (read/update), `201 Created` (resource created + `Location`), `204 No Content` (delete)
  - `400 Bad Request` (malformed syntax), `401 Unauthorized` (missing/expired auth), `403 Forbidden` (authenticated, lacks permission), `404 Not Found`
  - `409 Conflict` (duplicate booking, unique key collision, stale Fencing Token rejected), `422 Unprocessable Entity` (validation failure), `429 Too Many Requests` (rate limit + `Retry-After`)
  - `500` (unhandled bug), `502` (upstream crash/refused), `503` (overloaded/shedding), `504` (upstream timeout)
- **Cursor (Keyset) Pagination Over Deep `OFFSET`**:
  - `SELECT ... ORDER BY id DESC LIMIT 20 OFFSET 100000` forces the DB to scan and discard 100,000 rows every call!
  - Use **cursor pagination**: `SELECT id, title, created_at FROM items WHERE id < :last_seen_id ORDER BY id DESC LIMIT 20` — stays `O(log N)` at page 1 or page 10,000.
  - **Avoid `SELECT *`** in production code: fetches unneeded blobs, breaks covering indexes, and risks leaking newly added sensitive columns into JSON responses.
- **API Mutation Idempotency (`Idempotency-Key`)**:
  - State-changing `POST` endpoints (checkout, payment, booking) should accept an `Idempotency-Key: <uuid>` header stored with a unique DB constraint (or Redis `SET NX`) so mobile retries on flaky networks return the exact original result instead of double-charging.
- **Graceful Shutdown (`SIGTERM`)**:
  - When Kubernetes replaces a Pod during rolling update or scale-down, it sends `SIGTERM` while removing the Pod IP from endpoints asynchronously.
  - Handle `SIGTERM` in every server: (1) Flip `/healthz/ready` → `503` immediately (wait `2–5 s` for kube-proxy/LB endpoint propagation if high QPS); (2) Call `server.close()` to stop accepting new connections while draining in-flight requests (`< terminationGracePeriodSeconds: 30`); (3) Flush OpenTelemetry spans/logs; (4) Close DB/Redis/MQ pools cleanly and exit `0`. Eliminates deploy-time `502` blips!
