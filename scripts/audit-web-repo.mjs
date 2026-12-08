#!/usr/bin/env node
/**
 * Automated Production-Readiness & OWASP Anti-Pattern Scanner for Web Repositories.
 * Checks 26 high-impact production pitfalls distilled from Ch00–Ch16 + OWASP/Web Perf (2026 calibrated).
 *
 * Usage:
 *   node scripts/audit-web-repo.mjs --dir "<repo-path>" [--json] [--strict] [--help]
 */
import fs from "node:fs";
import path from "node:path";

if (process.argv.includes("--help") || process.argv.includes("-h")) {
  console.log(`
Production Web Repo Auditor (26 Rules — 2026 Edition)

Usage:
  node scripts/audit-web-repo.mjs --dir <repo-path> [options]

Options:
  --dir <path>   Repository directory to scan (default: current directory; positional arg also supported)
  --ai-prompt    Output a structured remediation prompt to paste into Claude Code / Cursor / Antigravity
  --json         Output machine-readable JSON report
  --strict       Exit with code 1 if any HIGH severity finding is detected
  --color        Force ANSI colorized terminal output
  --no-color     Disable ANSI colors
  --help, -h     Show this help message
`);
  process.exit(0);
}

const t0 = performance.now();

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}
function positionalDir() {
  const skipNext = new Set(["--dir"]);
  for (let i = 2; i < process.argv.length; i++) {
    const tok = process.argv[i];
    if (skipNext.has(tok)) { i++; continue; }
    if (!tok.startsWith("-")) return tok;
  }
  return null;
}
const rootDir = path.resolve(arg("--dir", positionalDir() || process.cwd()));
const asJson = process.argv.includes("--json");
const aiPrompt = process.argv.includes("--ai-prompt");
const strict = process.argv.includes("--strict");
const useColor = !asJson && !aiPrompt && !process.argv.includes("--no-color") && !process.env.NO_COLOR && (process.argv.includes("--color") || Boolean(process.stdout.isTTY));
const C = useColor
  ? { reset: "\x1b[0m", bold: "\x1b[1m", dim: "\x1b[2m", red: "\x1b[31m", green: "\x1b[32m", yellow: "\x1b[33m", cyan: "\x1b[36m", bgRed: "\x1b[41;97m", bgYellow: "\x1b[43;30m", bgGreen: "\x1b[42;30m" }
  : { reset: "", bold: "", dim: "", red: "", green: "", yellow: "", cyan: "", bgRed: "", bgYellow: "", bgGreen: "" };

if (!fs.existsSync(rootDir)) {
  console.error(`Directory not found: ${rootDir}`);
  process.exit(1);
}

const SKIP_DIRS = new Set(["node_modules", ".git", "dist", "build", ".next", ".nuxt", "vendor", "target", "__pycache__", ".venv", "test", "tests", "__tests__"]);
const CODE_EXTS = new Set([".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx", ".vue", ".svelte", ".py", ".go", ".java", ".sql", ".yaml", ".yml", ".conf", ".nginx", ".proto", ".http"]);

function walk(dir, out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.isDirectory()) {
      if (!SKIP_DIRS.has(ent.name)) walk(path.join(dir, ent.name), out);
    } else if (ent.isFile()) {
      const ext = path.extname(ent.name).toLowerCase();
      if (CODE_EXTS.has(ext) || ent.name === "Dockerfile" || ent.name.startsWith("Dockerfile.")) {
        out.push(path.join(dir, ent.name));
      }
    }
  }
  return out;
}

const findings = [];
function add(severity, ruleId, lesson, file, line, message, fix) {
  findings.push({ severity, ruleId, lesson, file: path.relative(rootDir, file), line, message, fix });
}

function lineNumAt(text, idx) {
  return text.slice(0, idx).split("\n").length;
}

const files = walk(rootDir);

// Repo-level GIT-01 check: exposed .env without .gitignore protection
const rootEnv = path.join(rootDir, ".env");
const rootGitignore = path.join(rootDir, ".gitignore");
if (fs.existsSync(rootEnv)) {
  const giText = fs.existsSync(rootGitignore) ? fs.readFileSync(rootGitignore, "utf8") : "";
  if (!/(?:^|\r?\n)\s*(?:\.env|\*\.env)(?:\s|$|\r?\n)/m.test(giText)) {
    add("HIGH", "GIT-01", "Ch01/Ch15", rootEnv, 1,
      "`.env` file exists in repository root without a matching `.env` ignore rule in `.gitignore`.",
      "Add `.env` and `.env.*` (with `!.env.example`) to `.gitignore` and never commit secrets.");
  }
}

for (const file of files) {
  const stat = fs.statSync(file);
  if (stat.size > 1.5 * 1024 * 1024) continue;
  const text = fs.readFileSync(file, "utf8");
  const base = path.basename(file);
  const ext = path.extname(file).toLowerCase();
  const isJsTs = [".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx", ".vue", ".svelte"].includes(ext);
  const isYaml = ext === ".yaml" || ext === ".yml";
  const isNginx = ext === ".conf" || ext === ".nginx" || base.includes("nginx");

  // 1. AUTH-01 (Ch15): localStorage / sessionStorage storing JWT or auth tokens
  if (isJsTs) {
    for (const m of text.matchAll(/(?:localStorage|sessionStorage)\.setItem\s*\(\s*["'`]([^"'`]*(?:token|jwt|auth|refresh|session)[^"'`]*)["'`]/gi)) {
      add("HIGH", "AUTH-01", "Ch15", file, lineNumAt(text, m.index),
        `Browser storage persists auth token key "${m[1]}" (BBOC anti-pattern vulnerable to XSS).`,
        "Adopt IETF RFC 10017 BFF: keep Access/Refresh tokens server-side and send only HttpOnly; Secure; SameSite Cookie.");
    }
  }

  // 2. AUTH-02 (Ch15): Set-Cookie / cookie() missing HttpOnly or SameSite
  for (const m of text.matchAll(/Set-Cookie\s*:\s*([^\n\r"']+)/gi)) {
    const val = m[1];
    if (!/httponly/i.test(val) || !/samesite/i.test(val)) {
      add("HIGH", "AUTH-02", "Ch15", file, lineNumAt(text, m.index),
        `Set-Cookie header missing HttpOnly or SameSite attribute: "${val.trim().slice(0, 60)}"`,
        "Set HttpOnly; Secure; SameSite=Lax (or Strict) and pair with CSRF protection.");
    }
  }
  if (isJsTs) {
    for (const m of text.matchAll(/res\.cookie\s*\([^)]*\{([^}]*)\}/gs)) {
      const opts = m[1];
      if (!/httpOnly\s*:\s*true/i.test(opts) || !/sameSite/i.test(opts)) {
        add("HIGH", "AUTH-02", "Ch15", file, lineNumAt(text, m.index),
          "res.cookie() call missing httpOnly: true or sameSite option.",
          "Add { httpOnly: true, secure: true, sameSite: 'lax' }.");
      }
    }
  }

  // 3. SEC-01 (Ch15): Hardcoded secrets
  for (const m of text.matchAll(/(?:AKIA[0-9A-Z]{16}|-----BEGIN (?:RSA |EC )?PRIVATE KEY-----|sk-[A-Za-z0-9]{24,})/g)) {
    add("HIGH", "SEC-01", "Ch15", file, lineNumAt(text, m.index),
      "Potential hardcoded credential / private key detected in repository.",
      "Remove immediately, rotate key, load from secret manager/env, and enable CI secret scanning.");
  }

  // 4. GW-01 (Ch08): Retired community ingress-nginx / dangerous snippet annotations
  if (isYaml) {
    for (const m of text.matchAll(/nginx\.ingress\.kubernetes\.io\/(?:configuration-snippet|server-snippet|stream-snippet)/g)) {
      add("HIGH", "GW-01", "Ch08", file, lineNumAt(text, m.index),
        `Dangerous shared Ingress snippet annotation "${m[0]}" (community kubernetes/ingress-nginx retired 2026-03-24).`,
        "Migrate to Kubernetes Gateway API (Gateway + namespace-scoped HTTPRoute with native weights) via ingress2gateway.");
    }
    if (/kind:\s*Ingress\b/.test(text) && /ingressClassName:\s*nginx\b/.test(text)) {
      const m = text.match(/ingressClassName:\s*nginx\b/);
      add("MEDIUM", "GW-02", "Ch08", file, lineNumAt(text, m.index),
        "Legacy Ingress targeting nginx class (verify not using retired community kubernetes/ingress-nginx).",
        "Prefer Kubernetes Gateway API (Envoy Gateway / Cilium) for new deployments.");
    }
  }

  // 5. LB-01 (Ch02): Nginx least_conn without max_fails health check
  if (isNginx && /upstream\s+\w+\s*\{/.test(text)) {
    for (const m of text.matchAll(/upstream\s+(\w+)\s*\{([\s\S]*?)\}/g)) {
      const body = m[2];
      if (/least_conn\s*;/.test(body) && !/max_fails\s*=/.test(body)) {
        add("MEDIUM", "LB-01", "Ch02", file, lineNumAt(text, m.index),
          `Nginx upstream "${m[1]}" uses least_conn without max_fails/fail_timeout health check.`,
          "Add max_fails=3 fail_timeout=15s so fast-500 broken nodes cannot become a traffic black hole.");
      }
    }
  }

  // 6. DB-01 (Ch00/Ch10): Leading-wildcard SQL LIKE '%...' full-table scan
  for (const m of text.matchAll(/\bLIKE\s+['"]%[^'"]*['"]/gi)) {
    add("MEDIUM", "DB-01", "Ch00/Ch10", file, lineNumAt(text, m.index),
      `Leading-wildcard SQL query (${m[0]}) cannot use a standard B+ tree index and triggers full-table scan.`,
      "Use prefix search (LIKE 'abc%'), inverted/full-text index, or dedicated search engine (OpenSearch/Meilisearch).");
  }

  // 7. RES-01 (Ch07): Unbounded outbound HTTP calls without timeout
  if (isJsTs) {
    for (const m of text.matchAll(/\bfetch\s*\(([^;]{0,220})\)/g)) {
      const args = m[1];
      if (!/signal\s*:|AbortSignal|timeout/i.test(args)) {
        add("MEDIUM", "RES-01", "Ch07", file, lineNumAt(text, m.index),
          "fetch() call lacks an explicit timeout / AbortSignal.timeout().",
          "Pass { signal: AbortSignal.timeout(3000) } so slow downstreams cannot exhaust caller resources.");
      }
    }
  }

  // 8. K8S-01 (Ch04/Ch06): Deployment missing resources.limits or readinessProbe
  if (isYaml && /kind:\s*Deployment\b/.test(text)) {
    if (!/\blimits\s*:/.test(text)) {
      add("MEDIUM", "K8S-01", "Ch04/Ch06", file, 1,
        "Kubernetes Deployment missing resources.limits (risk of noisy-neighbor OOM or unbounded usage).",
        "Define explicit resources.requests and resources.limits for CPU and memory.");
    }
    if (!/\breadinessProbe\s*:/.test(text)) {
      add("MEDIUM", "K8S-02", "Ch04/Ch06", file, 1,
        "Kubernetes Deployment missing readinessProbe (traffic may hit booting pods during rollouts).",
        "Add readinessProbe so kube-proxy/Gateway routes traffic only to warm, ready Pods.");
    }
  }

  // 9. DOCKER-01 & DOCKER-02 (Ch04): Java cgroup RAM headroom & mutable :latest image tags
  if (base === "Dockerfile" || base.startsWith("Dockerfile.")) {
    if (/\bjava\b/.test(text) && !/MaxRAMPercentage/.test(text)) {
      add("MEDIUM", "DOCKER-01", "Ch04", file, 1,
        "Dockerfile invokes java without -XX:MaxRAMPercentage (risk of cgroup v2 OOMKilled when heap+off-heap exceeds limit).",
        "Add -XX:MaxRAMPercentage=75.0 to leave headroom for Metaspace & DirectByteBuffer.");
    }
    for (const m of text.matchAll(/^\s*FROM\s+([^\s]+:latest)\b/gim)) {
      add("MEDIUM", "DOCKER-02", "Ch04", file, lineNumAt(text, m.index),
        `Mutable base image tag "${m[1]}" breaks deterministic builds and safe rollback.`,
        "Pin an explicit semver tag or immutable digest (e.g., node:22.14-alpine or @sha256:...).");
    }
  }
  if (isYaml && /kind:\s*(?:Deployment|StatefulSet|DaemonSet|Job|CronJob)\b/.test(text)) {
    for (const m of text.matchAll(/\bimage\s*:\s*["']?([^\s"']+:latest)["']?/gi)) {
      add("MEDIUM", "DOCKER-02", "Ch04", file, lineNumAt(text, m.index),
        `Kubernetes workload uses mutable image tag "${m[1]}" (breaks immutable Canary/Rollback discipline).`,
        "Tag and deploy immutable images by GIT_SHA (e.g., app:sha-9f3c2a1) or digest.");
    }
  }

  // 10. RPC-01 (Ch05): Protobuf file without reserved check when fields look non-contiguous
  if (ext === ".proto") {
    const nums = [...text.matchAll(/=\s*(\d+)\s*;/g)].map((m) => Number(m[1])).sort((a, b) => a - b);
    const hasGap = nums.some((n, i) => i > 0 && n - nums[i - 1] > 1);
    if (hasGap && !/\breserved\b/.test(text)) {
      add("HIGH", "RPC-01", "Ch05", file, 1,
        "Protobuf message has gaps in field numbering without a `reserved` declaration.",
        "Lock retired field numbers with `reserved <num>;` so future edits can never silently reuse them.");
    }
  }

  // 11. LOCK-01 & LOCK-02 (Ch14): Redis SET NX lock without Fencing Token & unsafe bare DEL unlock
  if (/\b(?:SETNX|NX["'`\s,]+PX|redlock)\b/i.test(text)) {
    if (!/fenc|last_token|version\s*=/i.test(text)) {
      const m = text.match(/\b(?:SETNX|NX["'`\s,]+PX|redlock)\b/i);
      add("MEDIUM", "LOCK-01", "Ch14", file, lineNumAt(text, m.index),
        "Redis/Redlock distributed lock detected without storage-layer Fencing Token or optimistic version guard.",
        "Safe for efficiency locks only; for correctness (money/seats/inventory), use etcd Lease + Monotonic Fencing Token checked in DB + UNIQUE INDEX.");
    }
    const delMatch = text.match(/\.\s*del\s*\([^)]*lock/i);
    if (delMatch && !/\b(?:eval|evalsha|ARGV\[1\]|lua)\b/i.test(text)) {
      add("MEDIUM", "LOCK-02", "Ch14", file, lineNumAt(text, delMatch.index),
        "Redis lock unlocked via bare `del(...)` without atomic Lua owner check.",
        "Use atomic Lua compare-and-delete (`if redis.call('get',KEYS[1])==ARGV[1] then return redis.call('del',KEYS[1]) end`) so an expired holder never deletes another worker's lock.");
    }
  }

  // 12. MESH-01 (Ch11): NetworkPolicy alongside Ambient Mesh without TCP 15008
  if (isYaml && /kind:\s*NetworkPolicy\b/.test(text) && /ambient|ztunnel|hbone/i.test(text) && !/\b15008\b/.test(text)) {
    add("HIGH", "MESH-01", "Ch11", file, 1,
      "NetworkPolicy references Istio Ambient/ztunnel without explicitly allowing TCP port 15008 (HBONE).",
      "Allow TCP 15008 in ingress/egress rules to prevent silent inter-node traffic black-holes.");
  }

  // 13. DB-02 (Ch00/Ch12): Deep OFFSET pagination or SELECT * in production queries
  if (!isYaml && !isNginx && ext !== ".proto") {
    for (const m of text.matchAll(/\bOFFSET\s+(?:[1-9]\d{2,}|\?|\$\d+|:\w+)/gi)) {
      add("MEDIUM", "DB-02", "Ch00/Ch12", file, lineNumAt(text, m.index),
        `Deep or dynamic SQL OFFSET pagination ("${m[0]}") scans and discards skipped rows on every page.`,
        "Replace with Cursor/Keyset pagination (`WHERE id < :cursor ORDER BY id DESC LIMIT 20`).");
    }
    for (const m of text.matchAll(/\bSELECT\s+\*\s+FROM\b/gi)) {
      add("MEDIUM", "DB-02", "Ch00/Ch12", file, lineNumAt(text, m.index),
        "`SELECT * FROM` fetches unneeded columns, breaks covering indexes, and risks leaking sensitive fields.",
        "List only the exact required columns explicitly.");
    }
  }

  // 14. SHUTDOWN-01 (Ch04/Ch06): Web server listener without SIGTERM graceful shutdown
  if (isJsTs || ext === ".go" || ext === ".py") {
    const codeNoComments = text.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\/|#[^\n]*/g, "");
    const listenMatch = codeNoComments.match(/(?:\b(?:app|server)\s*\.\s*listen\s*\(|\bhttp\.ListenAndServe\s*\(|\buvicorn\.run\s*\()/);
    if (listenMatch && !/\bSIGTERM\b|graceful|signal\.Notify|NotifyContext/i.test(codeNoComments)) {
      const rawMatch = text.match(/(?:\b(?:app|server)\s*\.\s*listen\s*\(|\bhttp\.ListenAndServe\s*\(|\buvicorn\.run\s*\()/);
      add("MEDIUM", "SHUTDOWN-01", "Ch04/Ch06", file, lineNumAt(text, rawMatch ? rawMatch.index : 0),
        "HTTP server entrypoint lacks a `SIGTERM` graceful shutdown handler (causes 502 blips during K8s rolling/canary deploys).",
        "Handle SIGTERM: flip /healthz/ready to 503, call server.close() to drain in-flight requests, flush telemetry, then close DB/Redis pools.");
    }
  }

  // 15. GIT-01 (Ch01): Unresolved merge conflict markers inside source files
  if (/^<{7}\s/m.test(text) && /^={7}\s*$/m.test(text) && /^>{7}\s/m.test(text)) {
    const m = text.match(/^<{7}\s/m);
    add("HIGH", "GIT-01", "Ch01", file, lineNumAt(text, m.index),
      "Unresolved Git merge conflict markers (`<<<<<<<` / `=======` / `>>>>>>>`) left in source file.",
      "Resolve the 3-way conflict carefully without blind overwrite, remove all markers, and re-run tests.");
  }

  // 16. K8S-03 (Ch06): KEDA Scale-to-Zero on a synchronous user-facing API
  if (isYaml && /kind:\s*ScaledObject\b/.test(text) && /\bminReplicaCount\s*:\s*0\b/.test(text)) {
    const targetMatch = text.match(/(?:scaleTargetRef[\s\S]{0,120}?name\s*:\s*([\w-]+)|metadata[\s\S]{0,120}?name\s*:\s*([\w-]+))/);
    const targetName = (targetMatch && (targetMatch[1] || targetMatch[2])) || "";
    const looksSync = /(?:api|web|gateway|bff|frontend|order|borrow|checkout|auth|payment)/i.test(targetName);
    const looksAsync = /(?:worker|consumer|job|cron|async|batch|notify|mail|report|queue)/i.test(targetName);
    if (looksSync && !looksAsync) {
      const m = text.match(/\bminReplicaCount\s*:\s*0\b/);
      add("MEDIUM", "K8S-03", "Ch06", file, lineNumAt(text, m.index),
        `KEDA ScaledObject "${targetName}" sets minReplicaCount: 0 on a synchronous API (risks cold-start 504 timeouts).`,
        "Reserve Scale-to-Zero for async workers; keep minReplicaCount >= 2 for core sync APIs and use a Cron Scaler to pre-warm before spikes.");
    }
  }

  // 17. SEC-02 (OWASP/Ch15): Dangerous CORS wildcard or blind Origin reflection with credentials
  if (isJsTs || ext === ".py" || ext === ".go" || isNginx) {
    const corsWild = text.match(/(?:origin\s*:\s*(?:["'`]\*["'`]|true)[\s\S]{0,120}?credentials\s*:\s*true|credentials\s*:\s*true[\s\S]{0,120}?origin\s*:\s*(?:["'`]\*["'`]|true))/i);
    if (corsWild) {
      add("HIGH", "SEC-02", "OWASP/Ch15", file, lineNumAt(text, corsWild.index),
        "CORS allows wildcard/arbitrary origin together with `credentials: true` (enables cross-site credentialed theft).",
        "Validate `Origin` against an explicit static allowlist and return `Vary: Origin`.");
    }
    const corsReflect = text.match(/Access-Control-Allow-Origin["'`\s:,]+req(?:uest)?\.headers(?:\.origin|\[["']origin["']\])/i);
    if (corsReflect && !/ALLOWED_ORIGINS|allowlist|whitelist/i.test(text)) {
      add("HIGH", "SEC-02", "OWASP/Ch15", file, lineNumAt(text, corsReflect.index),
        "CORS blindly reflects `req.headers.origin` into `Access-Control-Allow-Origin` without allowlist check.",
        "Check `ALLOWED_ORIGINS.has(origin)` before setting Access-Control-Allow-Origin.");
    }
  }

  // 18. SEC-03 (OWASP/SQLi): Parameter-less SQL string interpolation
  if (isJsTs) {
    for (const m of text.matchAll(/\.(?:query|execute|raw)\s*\(\s*`[^`]*(?:SELECT|INSERT|UPDATE|DELETE)[^`]*\$\{[^}]+\}[^`]*`/gi)) {
      add("HIGH", "SEC-03", "OWASP/SQLi", file, lineNumAt(text, m.index),
        "SQL query uses template literal `${...}` interpolation (critical SQL Injection vulnerability).",
        "Use parameterized queries / prepared statements (e.g., `db.query('SELECT id FROM users WHERE id = $1', [id])`).");
    }
  }
  if (ext === ".py") {
    for (const m of text.matchAll(/\.execute\s*\(\s*f["'][^"']*(?:SELECT|INSERT|UPDATE|DELETE)[^"']*\{[^}]+\}/gi)) {
      add("HIGH", "SEC-03", "OWASP/SQLi", file, lineNumAt(text, m.index),
        "Python SQL `.execute(f\"...\")` uses f-string interpolation (critical SQL Injection vulnerability).",
        "Pass bound parameters as the second argument: `cursor.execute('SELECT id FROM users WHERE id = %s', (user_id,))`.");
    }
  }

  // 19. SEC-04 (OWASP/Auth): Weak password hashing (MD5 / SHA-1 / plain SHA-256)
  if (isJsTs || ext === ".py" || ext === ".go" || ext === ".java") {
    for (const m of text.matchAll(/(?:createHash\s*\(\s*["'`](?:md5|sha1|sha256)["'`]\s*\)|hashlib\.(?:md5|sha1|sha256)\s*\()[^\n]{0,120}(?:passw|pwd)/gi)) {
      add("HIGH", "SEC-04", "OWASP/Auth", file, lineNumAt(text, m.index),
        "Weak fast hash (MD5/SHA-1/SHA-256) used for password hashing (trivially cracked offline on GPUs).",
        "Use Argon2id (recommended: >=64 MiB memory, >=3 iterations) or bcrypt (cost >= 12) / scrypt.");
    }
  }

  // 20. SEC-05 (OWASP/SSRF): Unvalidated outbound fetch using raw user request URL
  if (isJsTs || ext === ".py") {
    for (const m of text.matchAll(/\b(?:fetch|axios\.(?:get|post)|requests\.(?:get|post))\s*\(\s*(?:req\.(?:query|body|params)|request\.(?:args|json|form))\b/gi)) {
      if (!/isBlockedIP|ALLOWED_HOSTS|ssrf/i.test(text)) {
        add("MEDIUM", "SEC-05", "OWASP/SSRF", file, lineNumAt(text, m.index),
          "Outbound HTTP request passes user-controlled URL directly without SSRF IP/domain validation.",
          "Enforce https-only allowlist, resolve DNS and block 127.0.0.0/8, RFC 1918 private ranges, and 169.254.169.254 cloud metadata.");
      }
    }
  }

  // 21. CACHE-01 (WebPerf/Sec): Public CDN caching on authenticated / private API route
  if (isJsTs || isNginx || ext === ".py" || ext === ".go") {
    for (const m of text.matchAll(/Cache-Control["'`\s:,=]+[^;\n\r"']*public\b/gi)) {
      const before = text.slice(Math.max(0, m.index - 220), m.index);
      // Bound context to the current route/location block so adjacent routes don't bleed in
      const lastBoundary = Math.max(before.lastIndexOf("app."), before.lastIndexOf("router."), before.lastIndexOf("location "));
      const localBefore = lastBoundary >= 0 ? before.slice(lastBoundary) : before;
      const localAfter = text.slice(m.index, Math.min(text.length, m.index + 80)).split(/\n\s*\n/)[0];
      const snippet = localBefore + localAfter;
      if (/\/api\/(?:me|account|profile|orders|user)|Set-Cookie|Authorization/i.test(snippet)) {
        add("MEDIUM", "CACHE-01", "WebPerf/Sec", file, lineNumAt(text, m.index),
          "`Cache-Control: public` configured near an authenticated/private endpoint (risk of cross-user CDN cache leak!).",
          "Set `Cache-Control: private, no-store` on all user-specific/authenticated API responses.");
      }
    }
  }

  // 22. TX-01 (DB/Resilience): External HTTP call inside active SQL transaction
  if (isJsTs || ext === ".py" || ext === ".go") {
    for (const m of text.matchAll(/(?:\$transaction|\.transaction)\s*\([\s\S]{0,500}?\b(?:fetch|axios\.(?:get|post|put)|http\.Post)\s*\(/g)) {
      add("MEDIUM", "TX-01", "DB/Resilience", file, lineNumAt(text, m.index),
        "External network HTTP call detected inside an active database transaction (pins DB connections & row locks during network I/O).",
        "Commit short state-reservation TX first, call external API outside TX with Idempotency-Key, then finalize in a second short TX (or use Transactional Outbox).");
    }
  }
}

findings.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === "HIGH" ? -1 : 1));
const durationMs = Math.max(1, Math.round(performance.now() - t0));
const high = findings.filter((f) => f.severity === "HIGH").length;
const med = findings.filter((f) => f.severity === "MEDIUM").length;
const grade = high >= 3 ? "F" : high >= 1 ? "D" : med >= 3 ? "C" : med >= 1 ? "B" : "A+";

const RULE_MANUAL = {
  "AUTH-01": "references/04-security-observability-sre.md (RFC 10017 BFF) & Blueprint #12",
  "AUTH-02": "references/04-security-observability-sre.md (Defense-in-Depth) & Blueprint #12",
  "SEC-01":  "references/00-git-cicd-and-engineering-workflow.md (Repo Hygiene & gitleaks) & Blueprint #14",
  "SEC-02":  "references/07-frontend-perf-security-and-testing.md (Safe CORS) & Blueprint #21",
  "SEC-03":  "references/07-frontend-perf-security-and-testing.md (OWASP SQLi Parameterization)",
  "SEC-04":  "references/07-frontend-perf-security-and-testing.md (Argon2id Password Hashing)",
  "SEC-05":  "references/07-frontend-perf-security-and-testing.md (SSRF Guard) & Blueprint #22",
  "GW-01":   "references/02-microservices-and-mesh.md (2026 Gateway API) & Blueprint #7",
  "GW-02":   "references/02-microservices-and-mesh.md (2026 Gateway API) & Blueprint #7",
  "LB-01":   "references/01-foundations-and-scaling.md (LC 500 Black Hole) & Blueprint #1",
  "DB-01":   "references/01-foundations-and-scaling.md (B+ Tree Indexes)",
  "DB-02":   "references/00-git-cicd-and-engineering-workflow.md (Cursor Pagination) & Blueprint #17",
  "RES-01":  "references/02-microservices-and-mesh.md (Timeouts & Circuit Breakers) & Blueprint #6",
  "TX-01":   "references/07-frontend-perf-security-and-testing.md (No HTTP Inside SQL TX) & references/03-async-data-and-consistency.md (Outbox)",
  "CACHE-01":"references/07-frontend-perf-security-and-testing.md (HTTP/CDN Cache-Control) & Blueprint #21",
  "K8S-01":  "references/01-foundations-and-scaling.md (cgroup v2 Limits) & references/02-microservices-and-mesh.md",
  "K8S-02":  "references/02-microservices-and-mesh.md (K8s Readiness) & Blueprint #16",
  "K8S-03":  "references/02-microservices-and-mesh.md (KEDA Cold-Start Guardrail) & Blueprint #20",
  "DOCKER-01":"references/01-foundations-and-scaling.md (JVM cgroup OOMKilled) & Blueprint #3",
  "DOCKER-02":"references/00-git-cicd-and-engineering-workflow.md (Immutable GIT_SHA Images) & Blueprint #14",
  "RPC-01":  "references/02-microservices-and-mesh.md (Protobuf reserved Iron Rule) & Blueprint #4",
  "LOCK-01": "references/03-async-data-and-consistency.md (Fencing Token) & Blueprint #11",
  "LOCK-02": "references/03-async-data-and-consistency.md (Atomic Lua Unlock) & Blueprint #19",
  "MESH-01": "references/02-microservices-and-mesh.md (Ambient Mesh TCP 15008) & Blueprint #10",
  "SHUTDOWN-01":"references/00-git-cicd-and-engineering-workflow.md (SIGTERM Graceful Drain) & Blueprint #16",
  "GIT-01":  "references/00-git-cicd-and-engineering-workflow.md (3-Way Conflicts & .gitignore) & Blueprint #15"
};

if (asJson) {
  console.log(JSON.stringify({ dir: rootDir, scannedFiles: files.length, durationMs, grade, summary: { high, medium: med }, findings }, null, 2));
} else if (aiPrompt) {
  if (!findings.length) {
    console.log("✓ Repo already achieved GRADE A+ (0 HIGH, 0 MEDIUM across 26 rules) — no AI remediation prompt needed.");
  } else {
    console.log(`<!-- Paste this prompt directly into Claude Code, Cursor, Windsurf, or Antigravity -->`);
    console.log(`You are fixing production & OWASP audit violations detected by web-architecture-playbook.`);
    console.log(`Current audit status: GRADE ${grade} (${high} HIGH, ${med} MEDIUM across ${files.length} files).\n`);
    console.log(`Fix EVERY issue below in strict priority order (HIGH first, then MEDIUM). Preserve existing functionality and follow the referenced playbook manuals:\n`);
    findings.forEach((f, idx) => {
      const ref = RULE_MANUAL[f.ruleId] || "SKILL.md";
      console.log(`${idx + 1}. [${f.severity}] ${f.ruleId} — \`${f.file}:${f.line}\``);
      console.log(`   - Problem  : ${f.message}`);
      console.log(`   - Required : ${f.fix}`);
      console.log(`   - Reference: ${ref}`);
    });
    console.log(`\nVerification Contract (MANDATORY after editing):`);
    console.log(`1. Run \`npx github:jimalik0113-coder/web-architecture-playbook audit . --strict\` and verify GRADE A+ (0 HIGH, 0 MEDIUM).`);
    console.log(`2. Run the project's test suite to confirm zero regressions.`);
    console.log(`3. Run \`npx github:jimalik0113-coder/web-architecture-playbook git-check . --msg "fix(security): resolve ${findings.length} production audit findings" --strict\` before committing.`);
  }
} else {
  const gradeBadge = grade === "A+" ? `${C.bgGreen} GRADE ${grade} ${C.reset}` : high > 0 ? `${C.bgRed} GRADE ${grade} ${C.reset}` : `${C.bgYellow} GRADE ${grade} ${C.reset}`;
  console.log(`\n${C.bold}${C.cyan}=== Production Web Repo Audit (26 Rules) ===${C.reset}  ${gradeBadge}`);
  console.log(`${C.dim}Target : ${rootDir}${C.reset}`);
  console.log(`Scanned ${C.bold}${files.length}${C.reset} files in ${C.bold}${durationMs} ms${C.reset} | Findings: ${high > 0 ? C.red : C.green}${high} HIGH${C.reset}, ${med > 0 ? C.yellow : C.green}${med} MEDIUM${C.reset}`);
  if (!findings.length) {
    console.log(`\n${C.green}✓ All 26 OWASP & production readiness checks passed.${C.reset}`);
  } else {
    for (const f of findings) {
      const sev = f.severity === "HIGH" ? `${C.bgRed} HIGH ${C.reset}` : `${C.bgYellow} MED  ${C.reset}`;
      console.log(`\n${sev} ${C.bold}${f.ruleId}${C.reset} ${C.dim}(${f.lesson})${C.reset} — ${C.cyan}${f.file}:${f.line}${C.reset}`);
      console.log(`  ${C.bold}Issue:${C.reset} ${f.message}`);
      console.log(`  ${C.green}Fix  :${C.reset} ${f.fix}`);
    }
  }
  console.log("");
}

if (strict && high > 0) process.exit(1);
