# 05 · Production Incident Runbooks (5 High-Severity Outage Playbooks)

Use these verified decision trees when diagnosing live production incidents or designing automated alerting/runbooks. **Always stop the bleeding FIRST (ICS discipline), then pinpoint root cause.**

## Runbook 1: `504 Gateway Time-out` Avalanche & P99 Spike
- **Symptoms**: P99 latency explodes (`> 10,000 ms`), `504` error rate spikes (`40%+`), SLO error budget burning rapidly.
- **Step 1 — Bleed Stop (Immediate)**:
  - **DO**: Disable non-core synchronous dependencies (recommendations, analytics) at gateway/caller via degradation flag + tighten edge `429` rate limits to protect core transactions.
  - **NEVER**: Run `kubectl rollout restart` across all pods simultaneously! Cold starts + cold caches amplify the outage into a secondary `85%+` failure avalanche.
  - **NEVER**: Increase upstream timeouts to `60 s` — hanging threads exhaust connection pools even faster.
- **Step 2 — Root Cause (1-Minute OTel Jump)**:
  - Click Prometheus P99 spike **Exemplar** → inspect slowest red Span in **Tempo** → check correlated **Loki** logs by `trace_id` (commonly unindexed `LIKE '%...'` full-table scan) → confirm DB pool `Saturation = 100%` in **USE** dashboard.
- **Permanent Fix**: Add missing composite/B+ tree index; enforce `200 ms` downstream timeout + sliding-window circuit breaker + isolated bulkhead pool; add monthly Chaos Mesh slow-downstream drill.

## Runbook 2: MySQL `ERROR 1040 (Too many connections)` + Low Redis Hit Rate
- **Symptoms**: MySQL rejects connections (`ERROR 1040`), Redis hit rate plunges (e.g., `11%`), slow-query log shows NO full-table scans.
- **Diagnosis**: **Cache Penetration** (massive queries for non-existent keys bypassing Redis straight to DB), NOT Cache Avalanche.
- **Step 1 — Bleed Stop**:
  - **DO**: Trigger edge `429` rate limiting on abusive IPs/accounts immediately.
  - **NEVER**: Restart Redis! Restarting online Redis wipes all hot keys and converts localized penetration into a full-site **Cache Avalanche**.
  - **NEVER**: Crank MySQL `max_connections` from `500` to `50,000` — triggers Linux OOM Killer and crashes the database.
- **Step 2 — Permanent Fix**: Front the lookup with a **Bloom Filter** (`~5.71 MB` for 5M keys @ 1% FP) + short-TTL (`60 s`) null-value caching in Redis.

## Runbook 3: Dual-Write Split (Order/Stock Committed, Async Notification Lost)
- **Symptoms**: Core DB mutation succeeded, but downstream Kafka/email/WeChat notification vanished after a container OOM/restart; some users also see stale stock on refresh.
- **Diagnosis**: App committed DB and called MQ in two separate uncoordinated steps; immediate post-write read hit lagging Read Replica.
- **Step 1 — Fix Consistency**:
  - **DO**: Implement **Transactional Outbox** — write business mutation + `outbox_events` row inside **one local ACID transaction**; relay with `FOR UPDATE SKIP LOCKED` or Debezium CDC.
  - **DO**: Route read-your-own-write confirmation pages to DB Primary.
  - **NEVER**: Swap order to "publish Kafka first, then DB commit" — DB rollback leaves ghost notifications for non-existent orders!
  - **NEVER**: Turn off Kafka durability to avoid duplicates.
- **Step 2 — Consumer Guard**: Add unique `event_id` deduplication table on consumer side for idempotency.

## Runbook 4: Concurrent Double-Booking / Oversell Despite Redis Lock
- **Symptoms**: Two users simultaneously win the exact same seat/unique item during a peak spike even though code acquires a `5 s` Redis distributed lock.
- **Diagnosis**: Client A suffered an `> 5 s` STW GC pause (or network stall), lock TTL expired, Client B acquired lock and committed, then Client A woke up and silently overwrote B's row.
- **Step 1 — Fix Correctness**:
  - **DO**: Switch correctness lock to consensus lease (**etcd Lease** / ZK) issuing a **Monotonic Fencing Token** + enforce `WHERE last_token < :token` in SQL + add a database **`UNIQUE INDEX`** on `(resource_id, slot)`.
  - **NEVER**: Expect `Redlock` or "re-check Redis `GET` right before DB write" or Watchdog auto-renewal to eliminate STW GC windows.

## Runbook 5: Shared Ingress Annotation Outage / Cluster-Wide TLS Break
- **Symptoms**: One app team edits an Ingress `configuration-snippet`, breaking global TLS reload or hijacking another team's `/api/*` route; or `kubernetes/ingress-nginx` (retired read-only `2026-03-24`) has unpatched CVEs.
- **Step 1 — Bleed Stop**: Roll back the offending Ingress manifest via GitOps/CI immediately.
- **Step 2 — Architecture Migration**:
  - Migrate to **Kubernetes Gateway API** (`Envoy Gateway` / `Cilium`) using `ingress2gateway v1.0`: lock TLS certificates and `allowedRoutes` inside platform-owned `Gateway`; restrict app teams to namespace-scoped `HTTPRoute` with native canary weights.
  - Also verify Prometheus metrics, access-log parsers, and `cert-manager` solvers during migration.
  - **If running Istio Ambient Mesh and pods go dark**: Check `NetworkPolicy` immediately — ensure **TCP `15008`** (HBONE) is explicitly allowed!
