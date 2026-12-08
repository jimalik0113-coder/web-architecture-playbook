#!/usr/bin/env node
/**
 * Self-contained automated verification suite for web-architecture-playbook.
 * Runs with bare Node v18+ (zero external dependencies).
 *
 * Usage:
 *   npm test
 *   node test/run-tests.mjs
 */
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const CLI = path.join(ROOT, "bin", "cli.mjs");
const ADVISOR = path.join(ROOT, "scripts", "arch-advisor.mjs");
const SCAFFOLD = path.join(ROOT, "scripts", "scaffold-web-baseline.mjs");
const AUDITOR = path.join(ROOT, "scripts", "audit-web-repo.mjs");
const GITGUARD = path.join(ROOT, "scripts", "git-hygiene-check.mjs");

let passed = 0;
function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
  passed++;
  console.log(`  ✓ ${msg}`);
}

function runNode(script, args) {
  try {
    const stdout = execFileSync(process.execPath, [script, ...args], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"]
    });
    return { code: 0, stdout, stderr: "" };
  } catch (err) {
    return {
      code: err.status ?? 1,
      stdout: String(err.stdout || ""),
      stderr: String(err.stderr || "")
    };
  }
}

function runGit(cwd, args) {
  execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), "web-arch-playbook-test-"));

try {
  // ===== 1. Portability, Frontmatter & Markdown Link Integrity =====
  console.log("\n[1] Checking SKILL.md frontmatter, portability & internal links ...");
  const skillMd = fs.readFileSync(path.join(ROOT, "SKILL.md"), "utf8");
  assert(/^---\r?\nname:\s*web-architecture-playbook\r?\ndescription:/m.test(skillMd), "SKILL.md has valid YAML frontmatter");

  const docFiles = [
    path.join(ROOT, "SKILL.md"),
    path.join(ROOT, "README.md"),
    path.join(ROOT, "README.zh-CN.md"),
    path.join(ROOT, "CONTRIBUTING.md"),
    path.join(ROOT, "bin", "cli.mjs"),
    ...fs.readdirSync(path.join(ROOT, "references")).map((f) => path.join(ROOT, "references", f)),
    ...fs.readdirSync(path.join(ROOT, "scripts")).map((f) => path.join(ROOT, "scripts", f))
  ];
  const BAD_LOCAL_PATH = /(?:C:\\Users\\|\/Users\/[A-Za-z0-9._-]+\/|\/home\/[A-Za-z0-9._-]+\/)/;
  for (const f of docFiles) {
    const txt = fs.readFileSync(f, "utf8");
    assert(!BAD_LOCAL_PATH.test(txt), `No hardcoded local user path in ${path.relative(ROOT, f)}`);
    if (f.endsWith(".md")) {
      for (const m of txt.matchAll(/(?:\[[^\]]+\]\(|(?:src|srcset)=")(\.\.?\/[^)#"\s]+)/g)) {
        const target = path.resolve(path.dirname(f), m[1]);
        assert(fs.existsSync(target), `Link/Asset ${m[1]} in ${path.relative(ROOT, f)} exists`);
      }
    }
  }

  // ===== 1b. Unified bin/cli.mjs Tests =====
  console.log("\n[1b] Testing unified bin/cli.mjs (npx entrypoint & skill installer) ...");
  const cliHelp = runNode(CLI, ["--help"]);
  assert(cliHelp.code === 0 && /Commands:/i.test(cliHelp.stdout), "bin/cli.mjs --help prints Commands");
  const cliVer = runNode(CLI, ["--version"]);
  assert(cliVer.code === 0 && /^3\.\d+\.\d+/.test(cliVer.stdout.trim()), `bin/cli.mjs --version prints semver (${cliVer.stdout.trim()})`);
  const cliUnknown = runNode(CLI, ["not-a-command"]);
  assert(cliUnknown.code === 1, "bin/cli.mjs exits 1 on unknown command");
  const instTarget = path.join(tmpBase, "installed-skill");
  const cliInstDry = runNode(CLI, ["install", "project", "--dir", instTarget, "--dry-run"]);
  assert(cliInstDry.code === 0 && !fs.existsSync(instTarget), "cli install --dry-run creates no directory");
  const cliInstReal = runNode(CLI, ["install", "project", "--dir", instTarget]);
  assert(cliInstReal.code === 0 && fs.existsSync(path.join(instTarget, "SKILL.md")) && fs.existsSync(path.join(instTarget, "bin", "cli.mjs")), "cli install copies SKILL.md, references, scripts, and bin");

  // ===== 2. --help Support Across All 4 CLI Tools =====
  console.log("\n[2] Checking --help across all 4 CLI scripts ...");
  for (const [label, script] of [["arch-advisor", ADVISOR], ["scaffold-web-baseline", SCAFFOLD], ["audit-web-repo", AUDITOR], ["git-hygiene-check", GITGUARD]]) {
    const r = runNode(script, ["--help"]);
    assert(r.code === 0 && /Usage:/i.test(r.stdout), `${label}.mjs --help exits 0 and prints Usage`);
  }

  // ===== 3. arch-advisor.mjs (MVP + High-Scale + DB Pool Sizing) =====
  console.log("\n[3] Testing arch-advisor.mjs ...");
  const adv1 = runNode(ADVISOR, ["--dau", "800", "--team", "2", "--json"]);
  assert(adv1.code === 0, "MVP advisor exits 0");
  const j1 = JSON.parse(adv1.stdout);
  assert(j1.recommendedStage === 1 && j1.contextAlerts.length === 0, "800 DAU picks Stage 1 with 0 spurious alerts");

  const adv4 = runNode(ADVISOR, [
    "--dau", "1950000", "--burst-pct", "10", "--burst-sec", "10", "--retry-mult", "3",
    "--team", "30", "--replicas", "20", "--db-max-conns", "200",
    "--bloom-items", "5000000", "--slo", "99.95", "--htap", "--strict-tx", "--untrusted-code", "--json"
  ]);
  assert(adv4.code === 0, "1.95M DAU advisor exits 0");
  const j4 = JSON.parse(adv4.stdout);
  assert(j4.recommendedStage === 4, `1.95M DAU picks Stage 4`);
  assert(j4.capacity.burstPeakWithRetriesQps === 58500, `Peak QPS = 58,500`);
  assert(j4.bloomFilter.memoryMB === 5.71 && j4.bloomFilter.optimalHashes === 7, `Bloom = 5.71 MB (k=7)`);
  assert(j4.sloBudget.allowedDowntimeMinPerMonth === 21.6, `SLO 99.95% budget = 21.6 min/mo`);
  assert(j4.dbPool.recommendedPoolPerReplica === 7 && j4.dbPool.recommendPgBouncerOrProxySQL === true, `DB pool math (20 replicas / 200 max_conns → 7/replica + PgBouncer alert)`);

  // Presets & override tests
  const pStart = JSON.parse(runNode(CLI, ["advisor", "--preset", "startup", "--json"]).stdout);
  assert(pStart.preset === "startup" && pStart.recommendedStage === 2 && pStart.inputs.dau === 10000, "advisor --preset startup resolves Stage 2 @ 10K DAU");
  const pGrowth = JSON.parse(runNode(CLI, ["advisor", "--preset", "growth", "--json"]).stdout);
  assert(pGrowth.preset === "growth" && pGrowth.recommendedStage === 3 && pGrowth.dbPool.recommendPgBouncerOrProxySQL === true, "advisor --preset growth resolves Stage 3 + PgBouncer");
  const pScale = JSON.parse(runNode(CLI, ["advisor", "--preset", "scale", "--dau", "2500000", "--json"]).stdout);
  assert(pScale.preset === "scale" && pScale.recommendedStage === 4 && pScale.inputs.dau === 2500000, "advisor --preset scale supports flag override");

  // ===== 4. scaffold-web-baseline.mjs (Dry-Run + All 4 Stacks + Zero Audit Violations) =====
  console.log("\n[4] Testing scaffold-web-baseline.mjs ...");
  const dryDir = path.join(tmpBase, "scaf-dry");
  fs.mkdirSync(dryDir, { recursive: true });
  const rDry = runNode(SCAFFOLD, ["--dir", dryDir, "--stack", "node", "--dry-run"]);
  assert(rDry.code === 0 && fs.readdirSync(dryDir).length === 0, "--dry-run writes 0 files");

  for (const st of ["node", "python", "go", "java"]) {
    const stDir = path.join(tmpBase, `scaf-${st}`);
    fs.mkdirSync(stDir, { recursive: true });
    const r = runNode(SCAFFOLD, ["--dir", stDir, "--stack", st]);
    assert(r.code === 0, `Scaffolded ${st} baseline successfully`);
    assert(fs.existsSync(path.join(stDir, ".gitignore")) && fs.existsSync(path.join(stDir, "Dockerfile")), `${st} generated .gitignore and Dockerfile`);
    // Ensure skipping existing files works safely
    const rSkip = runNode(SCAFFOLD, ["--dir", stDir, "--stack", st]);
    assert(rSkip.code === 0 && /0 written, 5 skipped/.test(rSkip.stdout), `${st} skips existing files without --force`);
    // Ensure generated baseline itself passes audit-web-repo.mjs cleanly!
    const rAud = runNode(AUDITOR, ["--dir", stDir, "--json", "--strict"]);
    const audJson = JSON.parse(rAud.stdout);
    assert(rAud.code === 0 && audJson.findings.length === 0, `Scaffolded ${st} baseline passes audit-web-repo with 0 findings`);
  }

  // ===== 5. audit-web-repo.mjs (All 26 Rules + 0 False Positives) =====
  console.log("\n[5] Testing audit-web-repo.mjs (all 26 rules) ...");
  const badDir = path.join(tmpBase, "bad-web");
  fs.mkdirSync(badDir, { recursive: true });
  fs.writeFileSync(path.join(badDir, ".env"), "DB_PASS=supersecret\n");
  fs.writeFileSync(path.join(badDir, "server.js"), [
    'localStorage.setItem("access_token", tok);',
    'res.cookie("sid", val, { secure: true });',
    'const key = "AKIA1234567890ABCDEF";',
    'app.use(cors({ origin: "*", credentials: true }));',
    'await db.query(`SELECT * FROM books WHERE title LIKE \'%algo%\' AND id = ${req.params.id} LIMIT 20 OFFSET 5000`);',
    'const h = crypto.createHash("md5").update(userPassword).digest("hex");',
    'const ext = await fetch(req.query.webhookUrl);',
    'app.get("/api/me", (req, res) => { res.setHeader("Cache-Control", "public, max-age=600"); res.json(req.user); });',
    'await prisma.$transaction(async (tx) => { await fetch("https://stripe.example/charge", { signal: AbortSignal.timeout(3000) }); });',
    'await redis.set("lock:seat:1", owner, "NX", "PX", 5000);',
    'await redis.del("lock:seat:1");',
    'app.listen(8080);',
    '<<<<<<< HEAD',
    'const x = 1;',
    '=======',
    'const x = 2;',
    '>>>>>>> feat/conflict'
  ].join("\n"));
  fs.writeFileSync(path.join(badDir, "nginx.conf"), "upstream app { least_conn; server 10.0.0.1:8080; }\n");
  fs.writeFileSync(path.join(badDir, "Dockerfile"), "FROM eclipse-temurin:latest\nENTRYPOINT [\"java\", \"-jar\", \"app.jar\"]\n");
  fs.writeFileSync(path.join(badDir, "deploy.yaml"), [
    "apiVersion: apps/v1",
    "kind: Deployment",
    "metadata: { name: web }",
    "spec:",
    "  template:",
    "    spec:",
    "      containers:",
    "        - name: web",
    "          image: ghcr.io/org/web:latest"
  ].join("\n"));
  fs.writeFileSync(path.join(badDir, "ingress.yaml"), [
    "apiVersion: networking.k8s.io/v1",
    "kind: Ingress",
    "metadata:",
    "  annotations:",
    '    nginx.ingress.kubernetes.io/configuration-snippet: "more_set_headers X-A: 1;"',
    "spec:",
    "  ingressClassName: nginx"
  ].join("\n"));
  fs.writeFileSync(path.join(badDir, "netpol.yaml"), "kind: NetworkPolicy\n# istio ambient ztunnel\nspec: { ingress: [] }\n");
  fs.writeFileSync(path.join(badDir, "keda.yaml"), [
    "apiVersion: keda.sh/v1alpha1",
    "kind: ScaledObject",
    "metadata: { name: orders-api-scaler }",
    "spec:",
    "  scaleTargetRef: { name: orders-api }",
    "  minReplicaCount: 0"
  ].join("\n"));
  fs.writeFileSync(path.join(badDir, "order.proto"), "syntax = \"proto3\";\nmessage Order { string id = 1; string sku = 3; }\n");

  const audBad = runNode(CLI, ["audit", badDir, "--json", "--strict"]);
  assert(audBad.code === 1, "Buggy repo exits 1 in --strict mode via unified CLI positional dir");
  const badRes = JSON.parse(audBad.stdout);
  assert(badRes.grade === "F" && typeof badRes.durationMs === "number", `Buggy repo reports Grade F and durationMs (${badRes.durationMs}ms)`);
  assert(badRes.findings[0].severity === "HIGH", "Findings are sorted HIGH severity first");
  const hitRules = new Set(badRes.findings.map((f) => f.ruleId));
  const expected26 = [
    "AUTH-01", "AUTH-02", "SEC-01", "SEC-02", "SEC-03", "SEC-04", "SEC-05",
    "GW-01", "GW-02", "LB-01", "DB-01", "DB-02", "RES-01",
    "K8S-01", "K8S-02", "K8S-03", "DOCKER-01", "DOCKER-02",
    "RPC-01", "LOCK-01", "LOCK-02", "MESH-01", "SHUTDOWN-01", "GIT-01", "CACHE-01", "TX-01"
  ];
  for (const r of expected26) {
    assert(hitRules.has(r), `audit-web-repo detected rule ${r}`);
  }

  // Clean repo — 0 false positives
  const cleanDir = path.join(tmpBase, "clean-web");
  fs.mkdirSync(cleanDir, { recursive: true });
  fs.writeFileSync(path.join(cleanDir, ".gitignore"), ".env\n.env.*\n!.env.example\nnode_modules/\n");
  fs.writeFileSync(path.join(cleanDir, ".env"), "DB_PASS=localdev\n");
  fs.writeFileSync(path.join(cleanDir, "server.js"), [
    'const ALLOWED_ORIGINS = new Set(["https://app.example.com"]);',
    'res.cookie("bff_sid", sid, { httpOnly: true, secure: true, sameSite: "lax" });',
    'const resp = await fetch("https://api.internal/v1/items", { signal: AbortSignal.timeout(2000) });',
    'const rows = await db.query("SELECT id, title FROM books WHERE id < $1 ORDER BY id DESC LIMIT 20", [cursor]);',
    'app.get("/api/me", (req, res) => { res.setHeader("Cache-Control", "private, no-store"); res.json(req.user); });',
    'const unlockLua = "if redis.call(\'get\',KEYS[1])==ARGV[1] then return redis.call(\'del\',KEYS[1]) else return 0 end";',
    'await redis.set("lock:cache:1", owner, "NX", "PX", 5000); // last_token fencing verified in DB',
    'await redis.eval(unlockLua, 1, "lock:cache:1", owner);',
    'const server = app.listen(8080);',
    'process.on("SIGTERM", () => server.close(() => process.exit(0)));'
  ].join("\n"));
  fs.writeFileSync(path.join(cleanDir, "nginx.conf"), "upstream app { least_conn; server 10.0.0.1:8080 max_fails=3 fail_timeout=15s; }\n");
  fs.writeFileSync(path.join(cleanDir, "Dockerfile"), "FROM eclipse-temurin:21.0.6_7-jre-alpine\nENTRYPOINT [\"java\", \"-XX:MaxRAMPercentage=75.0\", \"-jar\", \"app.jar\"]\n");
  fs.writeFileSync(path.join(cleanDir, "deploy.yaml"), [
    "kind: Deployment",
    "spec:",
    "  template:",
    "    spec:",
    "      containers:",
    "        - name: web",
    "          image: ghcr.io/org/web:sha-9f3c2a1",
    "          resources: { limits: { memory: 512Mi, cpu: 500m } }",
    "          readinessProbe: { httpGet: { path: /healthz/ready, port: 8080 } }"
  ].join("\n"));
  fs.writeFileSync(path.join(cleanDir, "keda-worker.yaml"), "kind: ScaledObject\nmetadata: { name: notify-worker }\nspec: { scaleTargetRef: { name: notify-worker }, minReplicaCount: 0 }\n");
  fs.writeFileSync(path.join(cleanDir, "netpol.yaml"), "kind: NetworkPolicy\n# istio ambient ztunnel\nspec:\n  ingress:\n    - ports: [{ protocol: TCP, port: 15008 }]\n");
  fs.writeFileSync(path.join(cleanDir, "order.proto"), "syntax = \"proto3\";\nmessage Order { reserved 2; string id = 1; string sku = 3; }\n");

  const audClean = runNode(AUDITOR, ["--dir", cleanDir, "--json", "--strict"]);
  const cleanRes = JSON.parse(audClean.stdout);
  assert(audClean.code === 0 && cleanRes.findings.length === 0, `Clean production repo has 0 false positives (got ${cleanRes.findings.length})`);

  // ===== 6. git-hygiene-check.mjs (Real Git Repo: Dirty -> Fixed Clean) =====
  console.log("\n[6] Testing git-hygiene-check.mjs against real git repository ...");
  const gitDir = path.join(tmpBase, "git-repo");
  fs.mkdirSync(gitDir, { recursive: true });
  runGit(gitDir, ["init", "-b", "main"]);
  runGit(gitDir, ["config", "user.email", "ci@example.com"]);
  runGit(gitDir, ["config", "user.name", "CI Runner"]);

  fs.writeFileSync(path.join(gitDir, "app.js"), "export const ok = true;\n");
  runGit(gitDir, ["add", "app.js"]);
  runGit(gitDir, ["commit", "-m", "wip stuff"]);
  fs.writeFileSync(path.join(gitDir, ".env"), "SECRET=123\n");
  fs.writeFileSync(path.join(gitDir, "leak.js"), 'const aws = "AKIA1234567890ABCDEF";\n');
  fs.writeFileSync(path.join(gitDir, "conflict.js"), "<<<<<<< HEAD\na\n=======\nb\n>>>>>>> main\n");
  runGit(gitDir, ["add", ".env", "leak.js"]);

  const ghBad = runNode(GITGUARD, ["--dir", gitDir, "--msg", "fixed bug", "--json", "--strict"]);
  assert(ghBad.code === 1, "Dirty git repo exits 1 in --strict mode");
  const ghRules = new Set(JSON.parse(ghBad.stdout).findings.map((f) => f.ruleId));
  for (const r of ["GIT-BRANCH", "GIT-COMMIT", "GIT-CONFLICT", "GIT-STAGED", "GIT-SECRET", "GIT-IGNORE"]) {
    assert(ghRules.has(r), `git-hygiene-check caught ${r}`);
  }

  runGit(gitDir, ["reset", "HEAD", ".env", "leak.js"]);
  fs.unlinkSync(path.join(gitDir, "leak.js"));
  fs.unlinkSync(path.join(gitDir, "conflict.js"));
  fs.writeFileSync(path.join(gitDir, ".gitignore"), ".env\n.env.*\n!.env.example\nnode_modules/\n");
  fs.writeFileSync(path.join(gitDir, ".env.example"), "PORT=8080\n");
  runGit(gitDir, ["checkout", "-b", "feat/clean-api"]);
  runGit(gitDir, ["add", ".gitignore", ".env.example"]);
  runGit(gitDir, ["commit", "-m", "chore(repo): add .gitignore and .env.example"]);

  const ghClean = runNode(GITGUARD, ["--dir", gitDir, "--msg", "feat(orders): add Idempotency-Key guard", "--commits", "1", "--json", "--strict"]);
  const ghCleanRes = JSON.parse(ghClean.stdout);
  assert(ghClean.code === 0 && ghCleanRes.findings.length === 0, `Clean git branch passes with 0 findings`);

  // ===== 7. Reproducible Examples, --ai-prompt, Composite Action & GitHub Pages Site =====
  console.log("\n[7] Verifying reproducible examples/, --ai-prompt, action.yml & docs/index.html ...");
  const exVuln = runNode(CLI, ["audit", path.join(ROOT, "examples", "vulnerable-starter"), "--json", "--strict"]);
  assert(exVuln.code === 1, "examples/vulnerable-starter exits 1 under --strict");
  const exVulnJson = JSON.parse(exVuln.stdout);
  assert(exVulnJson.grade === "F" && exVulnJson.summary.high === 4 && exVulnJson.summary.medium === 6,
    `examples/vulnerable-starter reproduces exact GRADE F (4 HIGH, 6 MEDIUM — got ${exVulnJson.grade}: ${exVulnJson.summary.high}H/${exVulnJson.summary.medium}M)`);

  const exPrompt = runNode(CLI, ["audit", path.join(ROOT, "examples", "vulnerable-starter"), "--ai-prompt"]);
  assert(exPrompt.code === 0 && /Verification Contract/.test(exPrompt.stdout) && /references\/0/.test(exPrompt.stdout),
    "--ai-prompt generates structured remediation prompt with reference citations");

  const exProd = runNode(CLI, ["audit", path.join(ROOT, "examples", "production-ready"), "--json", "--strict"]);
  const exProdJson = JSON.parse(exProd.stdout);
  assert(exProd.code === 0 && exProdJson.grade === "A+" && exProdJson.findings.length === 0,
    `examples/production-ready reproduces exact GRADE A+ (0 findings)`);

  const actionYml = fs.readFileSync(path.join(ROOT, "action.yml"), "utf8");
  assert(/using:\s*"composite"/.test(actionYml) && /GITHUB_STEP_SUMMARY/.test(actionYml), "action.yml is a valid composite GitHub Action with Job Summary");

  const pagesHtml = fs.readFileSync(path.join(ROOT, "docs", "index.html"), "utf8");
  assert(!/<script[^>]+src=["']https?:/i.test(pagesHtml) && !BAD_LOCAL_PATH.test(pagesHtml) && /Interactive Architecture/.test(pagesHtml),
    "docs/index.html is zero-CDN, portable, and contains Interactive Architecture Calculator");

  console.log(`\n✅ ALL ${passed} VERIFICATION ASSERTIONS PASSED!\n`);
} finally {
  fs.rmSync(tmpBase, { recursive: true, force: true });
}
