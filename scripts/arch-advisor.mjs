#!/usr/bin/env node
/**
 * Production Web Architecture Stage Selector & Capacity / Pool / Bloom / SLO Calculator.
 * Supports quick presets (--preset startup|growth|scale), zero-dep interactive wizard (-i),
 * and full custom CLI flags.
 *
 * Usage:
 *   node scripts/arch-advisor.mjs --preset growth
 *   node scripts/arch-advisor.mjs --interactive
 *   node scripts/arch-advisor.mjs --dau 200000 --team 12 --replicas 20 --db-max-conns 200 --bloom-items 5000000 --slo 99.95 [--json]
 */
import readline from "node:readline/promises";

const PRESETS = {
  startup: {
    label: "Startup MVP / Early Growth (10K DAU)",
    dau: 10000, readsPerUser: 15, burstPct: 8, burstSec: 15, retryMult: 2,
    team: 4, replicas: 2, dbMaxConns: 100, bloomItems: 500000, bloomFp: 0.01,
    slo: 99.9, strictTx: false, htap: false, untrustedCode: false
  },
  growth: {
    label: "Growth SaaS / High Read (200K DAU)",
    dau: 200000, readsPerUser: 20, burstPct: 10, burstSec: 10, retryMult: 3,
    team: 12, replicas: 20, dbMaxConns: 200, bloomItems: 5000000, bloomFp: 0.01,
    slo: 99.95, strictTx: false, htap: false, untrustedCode: false
  },
  scale: {
    label: "High-Scale Platform / Strict Invariants (1.95M DAU)",
    dau: 1950000, readsPerUser: 20, burstPct: 10, burstSec: 10, retryMult: 3,
    team: 35, replicas: 48, dbMaxConns: 300, bloomItems: 5000000, bloomFp: 0.01,
    slo: 99.95, strictTx: true, htap: true, untrustedCode: false
  }
};

if (process.argv.includes("--help") || process.argv.includes("-h")) {
  console.log(`
Production Web Architecture Advisor (2026)

Usage:
  node scripts/arch-advisor.mjs [options]
  wap advisor [--preset startup|growth|scale | --interactive]

Quick Presets (override any flag on top):
  --preset startup       10K DAU, 4 devs, 2 replicas, 100 DB conns, 99.9% SLO
  --preset growth        200K DAU, 12 devs, 20 replicas, 200 DB conns, 5M Bloom, 99.95% SLO
  --preset scale         1.95M DAU, 35 devs, 48 replicas, strict-tx + HTAP, 99.95% SLO
  --interactive, -i      Zero-dependency guided Q&A wizard (also auto-starts when run with no args in a TTY)

Custom Options:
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

function argStr(name, fallback = "") {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] !== undefined ? process.argv[i + 1] : fallback;
}
function argNum(name, fallback) {
  const i = process.argv.indexOf(name);
  if (i < 0 || process.argv[i + 1] === undefined) return fallback;
  const n = Number(process.argv[i + 1]);
  return Number.isFinite(n) ? n : fallback;
}
const hasFlag = (name) => process.argv.includes(name);
const asJson = hasFlag("--json");

const presetName = argStr("--preset", "").toLowerCase();
if (presetName && !PRESETS[presetName]) {
  console.error(`Unknown --preset "${presetName}". Available presets: ${Object.keys(PRESETS).join(", ")}`);
  process.exit(1);
}
const base = presetName
  ? { ...PRESETS[presetName] }
  : {
      dau: 5000, readsPerUser: 20, burstPct: 10, burstSec: 10, retryMult: 3,
      team: 3, replicas: 0, dbMaxConns: 200, bloomItems: 0, bloomFp: 0.01,
      slo: 99.95, strictTx: false, htap: false, untrustedCode: false
    };

const interactive = hasFlag("--interactive") || hasFlag("-i") || (process.argv.length <= 2 && Boolean(process.stdin.isTTY) && !asJson);

async function runWizard(defaults) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  console.log("\n=== Production Web Architecture Advisor · Interactive Wizard ===");
  console.log("Press Enter to accept the default value shown in [brackets].\n");
  try {
    const askNum = async (q, def) => {
      const ans = (await rl.question(`${q} [${def}]: `)).trim();
      if (!ans) return def;
      const n = Number(ans.replace(/[,_\s]/g, ""));
      return Number.isFinite(n) && n >= 0 ? n : def;
    };
    const askYesNo = async (q, def) => {
      const ans = (await rl.question(`${q} [${def ? "Y/n" : "y/N"}]: `)).trim().toLowerCase();
      if (!ans) return def;
      return ans === "y" || ans === "yes";
    };
    defaults.dau = Math.max(1, await askNum("1. Daily Active Users (DAU)", defaults.dau));
    defaults.team = Math.max(1, await askNum("2. Engineering team headcount", defaults.team));
    defaults.replicas = Math.max(0, Math.floor(await askNum("3. Peak app replicas (0 to skip DB pool math)", defaults.replicas || 4)));
    if (defaults.replicas > 0) {
      defaults.dbMaxConns = Math.max(20, Math.floor(await askNum("4. Primary DB max_connections", defaults.dbMaxConns)));
    }
    defaults.bloomItems = Math.max(0, Math.floor(await askNum("5. Catalog keys for Bloom filter sizing (0 to skip)", defaults.bloomItems || 1000000)));
    defaults.strictTx = await askYesNo("6. Strict money / inventory / seat uniqueness invariants?", defaults.strictTx);
    defaults.htap = await askYesNo("7. Real-time cross-tenant OLAP analytics (HTAP)?", defaults.htap);
  } finally {
    rl.close();
  }
  return defaults;
}

if (interactive) {
  await runWizard(base);
}

const dau = Math.max(1, argNum("--dau", base.dau));
const readsPerUser = Math.max(1, argNum("--reads-per-user", base.readsPerUser));
const burstPct = Math.max(0.1, argNum("--burst-pct", base.burstPct));
const burstSec = Math.max(1, argNum("--burst-sec", base.burstSec));
const retryMult = Math.max(1, argNum("--retry-mult", base.retryMult));
const team = Math.max(1, argNum("--team", base.team));
const replicas = Math.max(0, Math.floor(argNum("--replicas", base.replicas)));
const dbMaxConns = Math.max(20, Math.floor(argNum("--db-max-conns", base.dbMaxConns)));
const bloomItems = Math.max(0, argNum("--bloom-items", base.bloomItems));
const bloomFp = Math.min(0.5, Math.max(0.0001, argNum("--bloom-fp", base.bloomFp)));
const slo = Math.min(99.9999, Math.max(90, argNum("--slo", base.slo)));
const strictTx = hasFlag("--strict-tx") || base.strictTx;
const htap = hasFlag("--htap") || base.htap;
const untrustedCode = hasFlag("--untrusted-code") || base.untrustedCode;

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
  preset: presetName || null,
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
if (presetName) console.log(`Preset       : ${presetName} — ${PRESETS[presetName].label}`);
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
