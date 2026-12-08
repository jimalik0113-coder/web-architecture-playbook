# 01 · Foundations, Git, Load Balancing, Caching & Delivery (Ch00–Ch04)

## 1. Request Path & Hardware Latency Hierarchy (Ch00)
Every web action traverses: **Client Browser → DNS → Public Internet → Firewall (`:443/:8080`) → Server Process/Threads/Coroutines → RAM (Cache) → Disk (Database)**.

- **Latency orders of magnitude** (design around these):
  - RAM access: `~100 ns` (volatile — lost on power-off)
  - SSD/Disk random I/O: `~0.1–10 ms` (persistent, 10,000× slower than RAM)
  - Cross-city network RTT: `~20–50 ms` (fresh DNS + TCP 3-way + TLS handshake costs `2–4 RTTs` → ALWAYS use **keep-alive connection pools** and **HTTP/2 multiplexing**!)
- **Database Indexing Rule**:
  - 100K-row unindexed full-table scan: `~420 ms` (kills DB under concurrency).
  - B+ Tree index (3–4 levels): `~1 ms` (300×+ faster).
  - **Trade-off**: Every extra index slows `INSERT`/`UPDATE`/`DELETE` and consumes buffer-pool RAM. Index high-selectivity query predicates and composite `(status, id)` filters; never blindly index every column.
- **ACID Transactions**: Always bundle related state mutations (e.g., check stock + decrement stock + insert order) in a single atomic transaction (`UPDATE books SET stock = stock - 1 WHERE id = ? AND stock > 0`).

## 2. Team Git Workflow (Ch01 — Quick Summary)
> See **[00 · Git, CI/CD, Zero-Downtime Migrations & API Hygiene](./00-git-cicd-and-engineering-workflow.md)** for full Conventional Commits spec, 3-way conflict resolution, PR/CR checklist, GitHub Actions pipeline, and Expand-and-Contract DB migrations.

- A Git branch is just a **40-byte pointer** to a commit SHA inside a **DAG** (creating one takes `<1 ms`).
- **Iron Rules**:
  1. Protect `main`; never commit or force-push directly to `main`. Use `feat/`, `fix/`, `hotfix/`, `refactor/`, `chore/` branches with atomic **Conventional Commits** (`feat:`, `fix:`, `perf:`, etc.).
  2. **Personal, unpushed feature branches**: `git fetch origin && git rebase origin/main` keeps history linear and clean.
  3. **Shared / already-pushed branches**: **NEVER `git rebase`** — rewriting commit SHAs (`c7a2 → r1a2`) breaks every teammate's local history. Always use **`git merge`**.
  4. **Long-running branches with many conflicts**: Prefer `git merge` (resolve once in a 3-way merge) over `git rebase` (resolving commit-by-commit). Run `git-hygiene-check.mjs` before every commit/PR.

## 3. Deployment, Reverse Proxy & Load Balancing (Ch02)
- **Vertical vs Horizontal Scaling**: Vertical scaling hits hardware ceilings and retains a single point of failure. Scale **horizontally** behind a **Reverse Proxy (Nginx)** serving your public domain.
- **Load Balancing Algorithms**:
  - **Round Robin (RR)**: Fails badly under heterogeneous hardware or variable query latencies — floods slow nodes, spikes **P99** latency, and triggers `504`.
  - **Weighted RR (WRR)**: Static weights help heterogeneous hardware but miss transient slowness (e.g., GC pause or hot query on a fast node).
  - **Least Connections (LC)**: Picks node with fewest active requests; handles transient slowness well.
  - **PEWMA (Peak Exponentially Weighted Moving Average — Latency + Queue Aware)**: Tracks smoothed latency per node and multiplies by active queue depth:
    $$\text{ewma}_i \leftarrow 0.72 \cdot \text{ewma}_i + 0.28 \cdot \text{latency}_i, \qquad \text{pick } \arg\min_i \big(\text{ewma}_i \cdot (\text{queued}_i + 1)\big)$$
    Dynamically routes around both slow hardware and live queue spikes, flattening P99 (e.g., `3,000 ms → 180 ms`).
- **CRITICAL LC Failure Mode ("500 Black Hole")**:
  - A broken instance returning HTTP `500` in `1 ms` has `0` active connections → LC sends it **100% of site traffic**!
  - **Mandatory Mitigation**: Always configure passive/active health checks (`max_fails=3 fail_timeout=15s` in Nginx) to eject failing nodes immediately.
- **HTTP `502` vs `504` Triage**:
  - `502 Bad Gateway`: Proxy received invalid/no response (backend crashed, OOMKilled, port refused).
  - `504 Gateway Time-out`: Backend alive but exceeded `proxy_read_timeout` (slow SQL, pool exhaustion, lock contention).

## 4. Database Scaling, Redis Cache-Aside & Bloom Filters (Ch03)
- **Stateless App Tier**: Move login `Session` out of local app memory into shared **Redis** so any load-balanced instance can serve any user without random logouts.
- **Primary-Replica Read/Write Split**:
  - Writes go to Primary; binlog replicates asynchronously to Replicas for reads.
  - **Replication Lag Trap**: Immediately after a user writes (e.g., borrowing a book or placing an order), route their read-your-own-write check to the **Primary** (strong consistency), while general catalog browsing uses **Redis + Replicas** (eventual consistency — CAP trade-off).
- **Cache-Aside Pattern**:
  - **Read**: `BloomFilter → Redis → (miss) DB Replica → Redis SET with randomized TTL` (jittered TTL prevents synchronized **Cache Avalanche**).
  - **Write**: **Update DB FIRST, then `DEL` cache** (never `SET` cache concurrently — out-of-order writes leave stale cache permanently). On `DEL` failure, retry via MQ/CDC.
- **Bloom Filter (Anti-Cache-Penetration)**:
  - Math: $m = -\frac{n \ln p}{(\ln 2)^2}$, optimal hashes $k = \frac{m}{n}\ln 2$, runtime empirical false-positive rate $\text{FPR} \approx (\text{activeBits} / m)^k$.
  - Benchmark: `5,000,000` keys at `1%` false-positive rate needs only **`5.71 MB` RAM** (`k = 7` hashes) — blocking `99%` of fake-ID attacks before MySQL (`ERROR 1040: Too many connections`).
  - **Never delete from a Standard Bloom Filter**: Zeroing a shared bit causes **false negatives** (deleting `baz` falsely hides valid key `foo`, violating Bloom's core "zero false negatives" invariant).
  - **Counting Bloom Filter (CBF) Hidden Hazard**: Uses 4–8 bit counters per slot (`4–8×` RAM = `22.8–45.7 MB` for 5M keys), risks counter overflow, AND **deleting a "ghost" key that was never inserted** decrements a colliding valid key's counter to `0` — silently introducing false negatives! Validate key existence in DB/source-of-truth before decrementing CBF.

## 5. Containers, All 8 Linux Namespaces & Safe CI/CD Delivery (Ch04)
- **Container Reality**: A Docker container is NOT a lightweight VM — it is a host **Linux process** sharing the host kernel, isolated by **8 Namespaces** and resource-capped by **`cgroup v2`**, booting in `1–2 s`:

| Namespace | What It Isolates | What Breaks If Disabled / Misconfigured |
| :--- | :--- | :--- |
| **`PID`** | Process ID tree (app sees itself as PID `1`) | Container sees/signals host processes. |
| **`NET`** | Network interfaces, IP, routing, ports | Two containers binding `:8080` crash with `Address already in use` (`EADDRINUSE`)! |
| **`MNT`** | Filesystem mount points / rootfs | Container shares host filesystem view. |
| **`UTS`** | Hostname & NIS domain name | Cannot give each container its own hostname. |
| **`IPC`** | System V IPC & POSIX message queues | Containers collide on shared memory segments. |
| **`USER`** | UID/GID mapping (rootless container maps container `root` → unprivileged host UID) | Container `root` equals real host `root`! |
| **`CGROUP`** | Container's view of `/proc/self/cgroup` | App sees host cgroup hierarchy instead of its own limits. |
| **`TIME`** | Monotonic & boottime clock offsets | Cannot adjust container clock independently. |

- **Two Classic Container Traps**:
  1. **JVM / Runtime OOMKilled under cgroup**: Container limit (`4 GiB`) covers heap PLUS off-heap (`Metaspace`, `DirectByteBuffer`, native threads). Always set `-XX:MaxRAMPercentage=75.0` (or explicit memory headroom) and explicit K8s `limits.memory`.
  2. **Untrusted Multi-Tenant Code**: Because containers share the host Linux kernel, a kernel privilege escalation compromises sibling containers. Isolate untrusted workloads with **gVisor** or **Kata Containers** (microVMs).
- **Safe Release Pipeline**:
  - Protected `main` → PR/MR → Code Review → CI (build + lint/static analysis + unit/integration tests + **secret scanning**) → **Immutable Docker Image tagged by `GIT_SHA`** (NEVER `:latest` and never SSH-edit running containers!) → Staging → **10% Canary Rollout** monitoring 5xx & P99 → Auto/1-click **Rollback** to prior SHA image if **`5xx > 1.5%`**.
  - Continuous Delivery = manual production promotion gate after staging; Continuous Deployment = fully automated promotion after tests pass.
  - Pair every rolling/canary deploy with a **`SIGTERM` graceful shutdown handler** (see [00](./00-git-cicd-and-engineering-workflow.md#7-production-web-api-hygiene--graceful-shutdown)) so draining pods do not emit `502` blips.
