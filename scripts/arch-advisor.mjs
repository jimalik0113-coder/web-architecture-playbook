#!/usr/bin/env node
/**
 * Production Web Architecture Stage Selector & Capacity / Pool / Bloom / SLO Calculator.
 * Distilled from the 2026 production web architecture playbook.
 *
 * Usage:
 *   node scripts/arch-advisor.mjs --dau 200000 --team 12 --burst-pct 10 --burst-sec 10 --retry-mult 3 --replicas 16 --db-max-conns 200 --bloom-items 5000000 --slo 99.95 [--strict-tx] [--htap] [--untrusted-code] [--json] [--help]
 */

if (process.argv.includes("--help") || process.argv.includes("-h")) {
  console.log(`
Production Web Architecture Advisor (2026)

Usage:
  node scripts/arch-advisor.mjs [options]

Options:
  --dau <n>              Daily active users (default: 5000)
  --reads-per-user <n>   Average daily read requests per user (default: 20)
  --burst-pct <n>        Percent of DAU clicking in peak spike window (default: 10)
  --burst-sec <n>        Duration of peak burst window in seconds (default: 10)
  --retry-mult <n>       User/client retry amplification multiplier under spike (default: 3)
  --team <n>             Engineering team headcount (default: 3)
  --replicas <n>         Peak app replica count for DB connection pool math (optional)
  --db-max-conns <n>     Primary DB max_connections limit (default: 200)
  --bloom-items <n>      Catalog/key count for Bloom filter sizing (default: 0 = skip)
  --bloom-fp <p>         Target Bloom false-positive rate, e.g. 0.01 = 1% (default: 0.01)
  --slo <pct>            Monthly availability SLO percentage (default: 99.95)
  --strict-tx            Strict money/inventory/unique-seat invariants required
  --htap                 Real-time cross-tenant OLAP analytics required
  --untrusted-code       Runs untrusted third-party/user code
  --json                 Output machine-readable JSON
  --help, -h             Show this help message
`);
  process.exit(0);
}

function argNum(name, fallback) {
  const i = process.argv.indexOf(name);
  if (i < 0 || process.argv[i + 1] === undefined) return fallback;
  const n = Number(process.argv[i + 1]);
  return Number.isFinite(n) ? n : fallback;
}
const hasFlag = (name) => process.argv.includes(name);

const dau = Math.max(1, argNum("--dau", 5000));
const readsPerUser = Math.max(1, argNum("--reads-per-user", 20));
const burstPct = Math.max(0.1, argNum("--burst-pct", 10));
const burstSec = Math.max(1, argNum("--burst-sec", 10));
const retryMult = Math.max(1, argNum("--retry-mult", 3));
const team = Math.max(1, argNum("--team", 3));
const replicas = Math.max(0, Math.floor(argNum("--replicas", 0)));
const dbMaxConns = Math.max(20, Math.floor(argNum("--db-max-conns", 200)));
const bloomItems = Math.max(0, argNum("--bloom-items", 0));
const bloomFp = Math.min(0.5, Math.max(0.0001, argNum("--bloom-fp", 0.01)));
const slo = Math.min(99.9999, Math.max(90, argNum("--slo", 99.95)));
const strictTx = hasFlag("--strict-tx");
const htap = hasFlag("--htap");
const untrustedCode = hasFlag("--untrusted-code");
const asJson = hasFlag("--json");

// 1. Capacity Math (Mean Trap detection)
const avgQps = (dau * readsPerUser) / 86400;
const burstUsers = dau * (burstPct / 100);
const peakQpsRaw = burstUsers / burstSec;
const peakQpsWithRetries = peakQpsRaw * retryMult;
const peakToMean = peakQpsWithRetries / Math.max(0.01, avgQps);

// 2. Stage Determination
let stage = 1;
if (dau >= 500000 || peakQpsWithRetries >= 20000 || htap || (strictTx && dau >= 100000)) stage = 4;
else if (dau >= 100000 || team >= 20 || peakQpsWithRetries >= 5000) stage = 3;
else if (dau >= 5000 || team >= 6 || peakQpsWithRetries >= 300) stage = 2;

const STAGE_PLANS = {
  1: {
    name: "Stage 1 · MVP / Clean Modular Monolith",
    use: [
      "Modular monolith + single SQL DB (B+ tree indexes, cursor pagination, ACID transactions)",
      "Git protected main + PR/CR + Conventional Commits + CI tests + gitleaks secret scanning",
      "HTTPS + HttpOnly/Secure/SameSite Cookie auth + OWASP baseline (parameterized SQL, Argon2id, strict CORS)",
      "Immutable GIT_SHA Docker image (pinned non-root, cgroup RAM headroom) + SIGTERM graceful shutdown"
    ],
    avoid: [
      "Kubernetes, microservices, Kafka, TiDB/sharding, Service Mesh (pure over-engineering at this scale)"
    ]
  },
  2: {
    name: "Stage 2 · Growth & High-Read Scaling",
    use: [
      "Stateless horizontal app instances (externalize Session to Redis)",
      "Nginx Reverse Proxy with least_conn/PEWMA + mandatory max_fails/fail_timeout health checks",
      "Primary-Replica read/write split (route read-your-own-write to Primary) + PgBouncer/pool sizing",
      "Redis Cache-Aside (DB first, then DEL cache + jittered TTL) + Bloom Filter + HTTP/CDN Cache-Control",
      "Expand-and-Contract zero-downtime migrations + Staging + 10% Canary rollout (5xx > 1.5% rollback)"
    ],
    avoid: [
      "Manual DB sharding (< 10M rows), deleting bits from standard Bloom Filter, mutable :latest images, Service Mesh"
    ]
  },
  3: {
    name: "Stage 3 · Multi-Team Cloud-Native Scale",
    use: [
      "Business-bounded Microservices: outer HTTP+JSON, inner gRPC+Protobuf (lock retired tags with `reserved`)",
      "Kubernetes + KEDA (Scale-to-Zero for async workers; minReplicaCount >= 2 + Cron pre-warm for sync APIs)",
      "Mandatory timeouts + Sliding-Window Circuit Breaker (minCalls=10, win=20, 50%, 3 probes) + Bulkheads + idempotent-only retries",
      "Kubernetes Gateway API (GatewayClass/Gateway/HTTPRoute — NOT retired community ingress-nginx)",
      "Kafka/MQ shock absorption + consumer event_id dedup table",
      "OpenTelemetry (OTLP :4317, Head+Tail Sampling) + Grafana LGTM (RED + USE + Exemplars)"
    ],
    avoid: [
      "Retired community kubernetes/ingress-nginx, blind non-idempotent retries, Service Mesh for <50 single-language services"
    ]
  },
  4: {
    name: "Stage 4 · Production Deep Water (High Scale & Strict Invariants)",
    use: [
      "All Stage 3 foundations PLUS:",
      "Distributed NewSQL (TiDB: 256 MiB Region / 384 MiB split + TiFlash HTAP) or Vitess when single primary hits >50K write QPS",
      "PostgreSQL Row-Level Security (RLS) on shared multi-tenant tables",
      "Transactional Outbox (single ACID tx + FOR UPDATE SKIP LOCKED / Debezium CDC) + 3-Phase Saga (Compensatable → Pivot → Retryable)",
      "Correctness Distributed Locks via etcd Lease + Monotonic Fencing Token enforced in DB (`WHERE last_token < ?`) + UNIQUE INDEX",
      "IETF RFC 10017 BFF Auth (tokens server-side, HttpOnly Cookie + PKCE + CSRF + CSP) + SPIFFE/SPIRE mTLS Zero Trust",
      "SLO Error Budget release gates + scoped Chaos Mesh drills + FinOps cost optimization"
    ],
    avoid: [
      "Sizing capacity by daily average QPS, relying on Redlock/Watchdog/client-GET for correctness locks, localStorage JWTs, Ambient Mesh without allowing TCP 15008"
    ]
  }
};

// 3. DB Connection Pool Sizing (optional when --replicas provided)
let dbPool = null;
if (replicas > 0) {
  const usable = Math.floor(dbMaxConns * 0.7);
  const perReplica = Math.max(2, Math.floor(usable / replicas));
  const needsPooler = replicas * 10 > usable;
  dbPool = {
    replicas,
    dbMaxConnections: dbMaxConns,
    safeAppBudget: usable,
    recommendedPoolPerReplica: perReplica,
    recommendPgBouncerOrProxySQL: needsPooler
  };
}

// 4. Extra Context-Specific Additions
const extras = [];
if (strictTx && stage < 4) extras.push("Strict Money/Inventory/Seat Invariants requested → Add Transactional Outbox + DB Unique Index + Monotonic Fencing Token (do NOT trust bare Redis lock under STW GC).");
if (htap) extras.push("Real-Time Cross-Tenant Analytics (HTAP) → Use TiDB + TiFlash Raft Learner (avoid running heavy OLAP scans on OLTP primary).");
if (untrustedCode) extras.push("Untrusted Third-Party Code Execution → Standard Docker shares host Linux kernel; isolate with gVisor or Kata Containers.");
if (peakToMean >= 20 && peakQpsWithRetries >= 100) extras.push(`MEAN TRAP ALERT: Peak QPS is ${Math.round(peakToMean)}× the daily mean! Size edge, Redis/Bloom, and Kafka buffers for ${Math.round(peakQpsWithRetries).toLocaleString("en-US")} QPS, NOT ${Math.round(avgQps)} QPS.`);
if (dbPool && dbPool.recommendPgBouncerOrProxySQL) extras.push(`DB POOL ALERT: ${replicas} replicas competing for ${dbPool.safeAppBudget} safe DB slots (only ${dbPool.recommendedPoolPerReplica}/replica) — deploy PgBouncer (transaction mode) or ProxySQL!`);

// 5. Bloom Filter Sizing
let bloom = null;
if (bloomItems > 0) {
  const ln2 = Math.LN2;
  const bits = Math.ceil((-bloomItems * Math.log(bloomFp)) / (ln2 * ln2));
  const k = Math.max(1, Math.round((bits / bloomItems) * ln2));
  const mb = bits / 8 / (1024 * 1024);
  bloom = {
    items: bloomItems,
    falsePositivePct: +(bloomFp * 100).toFixed(3),
    memoryMB: +mb.toFixed(2),
    optimalHashes: k,
    countingBloomRangeMB: `${(mb * 4).toFixed(1)}–${(mb * 8).toFixed(1)} MB (4–8× overhead)`
  };
}

// 6. SLO Error Budget (30-day month = 43,200 min)
const errBudgetMinMonth = +(((100 - slo) / 100) * 43200).toFixed(2);
const errBudgetSecDay = +(((100 - slo) / 100) * 86400).toFixed(1);

const result = {
  inputs: { dau, readsPerUser, burstPct, burstSec, retryMult, team, replicas, dbMaxConns, strictTx, htap, untrustedCode, slo },
  recommendedStage: stage,
  stageName: STAGE_PLANS[stage].name,
  capacity: {
    dailyAvgQps: +avgQps.toFixed(1),
    burstRawQps: Math.round(peakQpsRaw),
    burstPeakWithRetriesQps: Math.round(peakQpsWithRetries),
    peakToMeanRatio: +peakToMean.toFixed(1)
  },
  dbPool,
  sloBudget: {
    targetPct: slo,
    allowedDowntimeMinPerMonth: errBudgetMinMonth,
    allowedDowntimeSecPerDay: errBudgetSecDay
  },
  bloomFilter: bloom,
  doStack: STAGE_PLANS[stage].use,
  doNotOverengineer: STAGE_PLANS[stage].avoid,
  contextAlerts: extras
};

if (asJson) {
  console.log(JSON.stringify(result, null, 2));
  process.exit(0);
}

console.log(`\n=== Production Web Architecture Advisor (2026) ===`);
console.log(`Target Stage : ${result.stageName}`);
console.log(`\n[Capacity & Mean-Trap Analysis]`);
console.log(`  Daily Avg QPS            : ${result.capacity.dailyAvgQps} QPS`);
console.log(`  Burst Raw QPS            : ${result.capacity.burstRawQps.toLocaleString("en-US")} QPS (${burstPct}% DAU in ${burstSec}s)`);
console.log(`  Burst Peak (×${retryMult} retries) : ${result.capacity.burstPeakWithRetriesQps.toLocaleString("en-US")} QPS  [${result.capacity.peakToMeanRatio}× daily mean]`);
if (dbPool) {
  console.log(`\n[DB Connection Pool Sizing (${replicas} replicas vs ${dbMaxConns} max_connections)]`);
  console.log(`  Safe App Connection Cap  : ${dbPool.safeAppBudget} (70% headroom rule)`);
  console.log(`  Max Pool Size / Replica  : ${dbPool.recommendedPoolPerReplica}`);
  console.log(`  PgBouncer / ProxySQL?    : ${dbPool.recommendPgBouncerOrProxySQL ? "YES — strongly recommended" : "Optional at current replica count"}`);
}
console.log(`\n[SLO Error Budget @ ${slo}%]`);
console.log(`  Monthly Error Budget     : ${errBudgetMinMonth} min / 30d (${errBudgetSecDay} sec / day)`);
if (bloom) {
  console.log(`\n[Bloom Filter Sizing (${bloom.items.toLocaleString("en-US")} keys @ ${bloom.falsePositivePct}% FP)]`);
  console.log(`  Standard Bloom RAM       : ${bloom.memoryMB} MB  (optimal hashes k = ${bloom.optimalHashes})`);
  console.log(`  Counting Bloom RAM       : ${bloom.countingBloomRangeMB}`);
}
console.log(`\n[Recommended Stack — DO]`);
result.doStack.forEach((x) => console.log(`  ✓ ${x}`));
console.log(`\n[Anti-Overengineering Guardrails — DO NOT]`);
result.doNotOverengineer.forEach((x) => console.log(`  ✗ ${x}`));
if (extras.length) {
  console.log(`\n[Critical Context Alerts]`);
  extras.forEach((x) => console.log(`  ⚠ ${x}`));
}
console.log("");
