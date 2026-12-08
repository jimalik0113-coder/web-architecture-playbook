# 03 · Async Queues, Distributed SQL, Transactions & Locks (Ch09, Ch12–Ch14)

## 1. Message Queues: Shock Absorption & Event Decoupling (Ch09)
- **Why a Real MQ (`Kafka` / `RocketMQ`) Beats In-Process Goroutines/Threads**:
  - In-process async tasks vanish on container crash/restart and OOM the service under `300K/s` bursts.
  - Durable sequential-disk MQ lets core sync endpoints return in `~80 ms` instead of blocking `1,280 ms` on notifications/analytics/recommendations.
- **3 Core Roles**:
  1. **Peak Shaving / Natural Backpressure**: Absorbs burst spikes (area between arrival spike and flat consumer throughput slope) on durable disk so downstream services drain steadily.
  2. **Event Decoupling**: Adding new subscribers (points, audit, BI) requires **zero code changes** to the core producer.
  3. **At-Least-Once + Idempotent Consumer = Effectively-Once**: MQs default to at-least-once delivery under network retries. Consumers MUST enforce idempotency via a unique **`event_id` deduplication table** (`INSERT IGNORE INTO msg_dedup(event_id)`) or Redis `SET NX` (7-day TTL) + business terminal state machine. Partition and archive/drop old dedup rows by day to prevent unbounded table growth.
- **Consumer Lag Backlog Triage** (e.g., 3M queued notifications):
  1. Check first whether consumers are stalled on a rate-limited external API (WeChat/SMS/SMTP) — scaling consumers blindly just gets more `429`s!
  2. Within partition count limits, scale consumer replicas via KEDA and enable batch consumption (`max.poll.records`).
  3. Degrade/sample non-core telemetry or analytics topics to free broker/consumer headroom.

## 2. Scaling Databases, Multi-Tenancy RLS & Distributed NewSQL (Ch12)
- **Rule #1: Do Not Shard Early**: Single-node MySQL/PostgreSQL with proper indexes, cursor pagination (avoid deep `OFFSET`), archiving, and Read Replicas handles tens of millions of rows easily. Manual sharding immediately kills cross-shard `JOIN`s, global unique indexes, and simple ACID transactions.
- **Zero-Downtime Schema Evolution**: Whenever altering production tables while `v1` and `v2` app replicas coexist, strictly follow **Expand-and-Contract** ([00 · Git, CI/CD & Migrations](./00-git-cicd-and-engineering-workflow.md#6-zero-downtime-database-migrations-expand-and-contract-pattern)) — never drop/rename a column in the same deploy as app code!
- **Multi-Tenancy Trade-offs**:
  1. **Shared table + `tenant_id` + Row-Level Security (RLS)**: Lowest cost, easiest cross-tenant analytics; enforce tenant isolation **at the database engine layer** via PostgreSQL `ENABLE/FORCE ROW LEVEL SECURITY` bound to `current_setting('app.tenant_id')` (see [06 · Blueprint 18](./06-production-configs.md)) so a forgotten `WHERE tenant_id = ?` in app code can NEVER leak cross-tenant rows!
  2. **Schema per tenant**: Balanced isolation and resource density.
  3. **Database per tenant**: Strongest isolation, heavy connection pooling & cross-tenant query pain.
- **When Write QPS Exceeds Single Primary (`> 50K write QPS`, `> 1M DAU`, or Real-Time HTAP)**:
  - **TiDB / TiKV (2026 Calibrated Parameters)**:
    - Current stable TiKV defaults: **`256 MiB` Region size**, **`384 MiB` auto-split threshold** (NOT the legacy `96 MB` paper figure). **Multi-Raft** automatically splits hot Regions and rebalances Leaders across nodes without manual resharding.
    - **TiFlash (Real-Time HTAP)**: Replicates TiKV row-store asynchronously as a **Raft Learner** into columnar storage. Optimizer auto-routes OLTP point lookups to TiKV and heavy OLAP aggregations to TiFlash — eliminating overnight ETL! Supports **weak-consistency sub-second dashboards** OR **strong consistency via Raft `ReadIndex`** when exact real-time numbers are required.
  - **TiDB vs Vitess**: Pick **TiDB** for cross-shard ACID transactions or real-time HTAP; pick **Vitess** if you have deep MySQL ops expertise and partition cleanly without heavy cross-shard transactions.

## 3. Distributed Transactions: Transactional Outbox & 3-Phase Saga (Ch13)
- **The Dual-Write Gap**: Doing `DB COMMIT` then `kafka.publish()` in app code ALWAYS breaks on crash/OOM between the two calls (stock deducted, notification lost). Swapping order (`kafka.publish()` first, then `DB COMMIT`) breaks in reverse (user notified of success, DB rolled back!).
- **Solution 1 — Transactional Outbox (Mandatory Foundation)**:
  1. Write business row update AND `INSERT INTO outbox_events(...)` inside the **same local ACID transaction**.
  2. Relay `PENDING` rows to MQ via:
     - **Moderate throughput**: Multi-instance polling workers using **`SELECT ... WHERE status='PENDING' ORDER BY id LIMIT 50 FOR UPDATE SKIP LOCKED`** (lets multiple relays grab distinct batches concurrently without blocking). Index `(status, id)` and archive/drop sent rows older than 7 days.
     - **High throughput / sub-10ms latency**: **Debezium CDC** tailing database WAL/binlog (accepting replication-slot ops overhead).
  3. Consumer deduplicates by `event_id` → end-to-end effectively-once.
- **Solution 2 — Chris Richardson 3-Phase Saga (Cross-Service Long Flows)**:
  - **NEVER build a Saga without Outbox** (dropped step events freeze Sagas forever).
  - Partition steps strictly into 3 phases:
    1. **Compensatable Transactions** (before Pivot): Reversible via semantic compensating actions on failure (e.g., release held quota).
    2. **Pivot Transaction** (the point of no return): Go/no-go boundary (e.g., final stock deduction / payment capture).
    3. **Retryable Transactions** (after Pivot): **CANNOT be rolled back** — must be idempotent and retried with exponential backoff until guaranteed completion (e.g., send confirmation notification).

## 4. High-Concurrency Mutual Exclusion & Distributed Locks (Ch14)
- **Classify the Lock First**:
  - **Efficiency Lock** (avoid redundant work; rare duplicate execution is harmless, e.g., cache rebuild): Single-node **Redis `SET key <owner_token> NX PX ttl`** + **atomic Lua compare-and-delete unlock** ([06 · Blueprint 19](./06-production-configs.md)) is sufficient. **NEVER unlock with bare `DEL key`** — if your lock expired, bare `DEL` deletes the next owner's valid lock!
  - **Correctness Lock** (duplicate execution corrupts money, unique seats, or rare inventory): Redis/Redlock alone is **UNSAFE**.
- **Why Pure Client-Side Locks & Redlock Fail (Kleppmann Analysis)**:
  - Client A acquires a `5 s` lock → hits an `8 s` **STW GC pause** (or network stall) → lock expires → Client B acquires lock and writes DB → Client A wakes up and **silently overwrites B's write**!
  - **Redis Watchdog fails too**: A full-process STW GC freezes the Watchdog renewal thread at the exact same time!
  - **Client-side "GET lock again right before DB write" fails too**: A pause or network delay can still strike in the gap between `GET` and DB packet arrival.
  - **Redlock** additionally relies on unsafe wall-clock assumptions and generates no monotonic token.
- **The Only Complete Correctness Architecture (Defense-in-Depth)**:
  1. **Application/Cache Gate**: Use consensus lock (**etcd Lease** / ZooKeeper) to filter `99.9%` of concurrent contention before hitting MySQL row locks/deadlocks, issuing a strictly **monotonically increasing Fencing Token** (`33`, `34`, ...).
  2. **Storage-Layer Enforcement (Non-Negotiable)**: Database verifies token monotonicity atomically on write:
     ```sql
     UPDATE seats SET owner_id = ?, last_token = ?
     WHERE seat_id = ? AND last_token < ?; -- Rejects zombie Token #33 when #34 already committed!
     ```
  3. **Schema Invariant**: Always back it with a database **`UNIQUE INDEX`** (e.g., `(seat_id, slot_date)`).
