#!/usr/bin/env node
/**
 * Git Collaboration, Conventional Commits & Pre-PR Hygiene Guard.
 * Distilled from Ch01 (Git DAG / merge vs rebase), Ch04 (CI/CD immutable release), and Ch15 (secret scanning).
 * Run BEFORE `git commit` or opening a Pull Request on any web project.
 *
 * Usage:
 *   node git-hygiene-check.mjs --dir "<repo-path>" [--msg "feat(api): add cursor pagination"] [--commits 5] [--json] [--strict]
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

if (process.argv.includes("--help") || process.argv.includes("-h")) {
  console.log(`
Git Collaboration & Pre-PR Hygiene Guard

Usage:
  node scripts/git-hygiene-check.mjs --dir <repo-path> [options]

Options:
  --dir <path>     Repository directory to inspect (default: current directory)
  --msg <text>     Validate a proposed commit message against Conventional Commits before committing
  --commits <n>    Number of recent commits in git log to audit (default: 5)
  --json           Output machine-readable JSON report
  --strict         Exit with code 1 if any HIGH severity finding is detected
  --help, -h       Show this help message
`);
  process.exit(0);
}

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] !== undefined ? process.argv[i + 1] : fallback;
}
const rootDir = path.resolve(arg("--dir", process.cwd()));
const proposedMsg = arg("--msg", "");
const commitLimit = Math.max(1, Number(arg("--commits", "5")) || 5);
const asJson = process.argv.includes("--json");
const strict = process.argv.includes("--strict");

if (!fs.existsSync(rootDir)) {
  console.error(`Directory not found: ${rootDir}`);
  process.exit(1);
}

function runGit(args) {
  try {
    return {
      ok: true,
      stdout: execFileSync("git", args, {
        cwd: rootDir,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"]
      }).trim()
    };
  } catch (err) {
    return {
      ok: false,
      stdout: String(err.stdout || "").trim(),
      stderr: String(err.stderr || "").trim()
    };
  }
}

const findings = [];
const advisories = [];
function add(severity, ruleId, lesson, target, message, fix) {
  findings.push({ severity, ruleId, lesson, target, message, fix });
}

const CONV_RE = /^(feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert)(\([a-z0-9._/-]+\))?!?: .{3,}/;
const PROTECTED_BRANCHES = new Set(["main", "master", "prod", "production"]);
const SECRET_PATTERNS = [
  { name: "AWS Access Key", re: /AKIA[0-9A-Z]{16}/ },
  { name: "Private Key Block", re: /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/ },
  { name: "OpenAI / API Secret Key", re: /\bsk-[A-Za-z0-9]{24,}\b/ },
  { name: "GitHub PAT", re: /\bgh[pousr]_[A-Za-z0-9]{36}\b/ },
  { name: "Slack Token", re: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/ }
];
const SKIP_DIRS = new Set(["node_modules", ".git", "dist", "build", ".next", "vendor", "target", "__pycache__", ".venv"]);
const TEXT_EXTS = new Set([".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx", ".vue", ".svelte", ".py", ".go", ".java", ".sql", ".yaml", ".yml", ".json", ".conf", ".nginx", ".proto", ".html", ".css", ".env", ".txt", ".sh", ".ps1"]);

// 1. Check .gitignore & .env exposure (works even before git init)
const gitignorePath = path.join(rootDir, ".gitignore");
const envPath = path.join(rootDir, ".env");
const hasGitignore = fs.existsSync(gitignorePath);
const hasEnvFile = fs.existsSync(envPath);

if (!hasGitignore) {
  add(
    hasEnvFile ? "HIGH" : "MEDIUM",
    "GIT-IGNORE",
    "Ch01/Ch15",
    ".gitignore",
    hasEnvFile ? ".gitignore is missing while a .env file exists in repo root." : "No .gitignore file found in repository root.",
    "Create .gitignore excluding .env, .env.*, !.env.example, *.pem, *.key, node_modules/, dist/, build/."
  );
} else {
  const giText = fs.readFileSync(gitignorePath, "utf8");
  if (!/(?:^|\r?\n)\s*(?:\.env|\*\.env)(?:\s|$|\r?\n)/m.test(giText)) {
    add(
      "HIGH",
      "GIT-IGNORE",
      "Ch01/Ch15",
      ".gitignore",
      ".gitignore does not explicitly ignore `.env` files (high risk of leaking secrets into Git history).",
      "Add `.env` and `.env.*` (with `!.env.example`) to .gitignore."
    );
  }
}

// 2. Validate proposed commit message (works even outside git repo)
if (proposedMsg) {
  const firstLine = proposedMsg.split(/\r?\n/)[0].trim();
  if (!CONV_RE.test(firstLine)) {
    add(
      "HIGH",
      "GIT-COMMIT",
      "Ch01",
      "--msg",
      `Proposed commit message "${firstLine}" violates Conventional Commits format.`,
      'Use "<type>(<scope>): <imperative summary>", e.g. "feat(orders): add Idempotency-Key support".'
    );
  } else if (firstLine.length > 100) {
    add(
      "MEDIUM",
      "GIT-COMMIT",
      "Ch01",
      "--msg",
      `Proposed commit subject is ${firstLine.length} chars (recommended <= 72 chars).`,
      "Keep the subject concise and move extra context into the commit body."
    );
  }
}

// 3. Scan working tree for unresolved merge conflict markers
function scanConflicts(dir) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.isDirectory()) {
      if (!SKIP_DIRS.has(ent.name)) scanConflicts(path.join(dir, ent.name));
    } else if (ent.isFile()) {
      const ext = path.extname(ent.name).toLowerCase();
      if (!TEXT_EXTS.has(ext) && ent.name !== "Dockerfile" && !ent.name.startsWith("Dockerfile.")) continue;
      const full = path.join(dir, ent.name);
      if (fs.statSync(full).size > 1.5 * 1024 * 1024) continue;
      const text = fs.readFileSync(full, "utf8");
      if (/^<{7}\s/m.test(text) && /^={7}\s*$/m.test(text) && /^>{7}\s/m.test(text)) {
        add(
          "HIGH",
          "GIT-CONFLICT",
          "Ch01",
          path.relative(rootDir, full),
          "Unresolved Git merge conflict markers (`<<<<<<<` / `=======` / `>>>>>>>`) detected.",
          "Inspect 3-way diff, reconcile both intents without blind overwrite, delete all markers, and re-run tests."
        );
      }
    }
  }
}
scanConflicts(rootDir);

// 4. Git-repo specific checks
const insideGit = runGit(["rev-parse", "--is-inside-work-tree"]);
let gitMeta = { isGitRepo: false, branch: null, upstream: null, stagedCount: 0 };

if (!insideGit.ok || insideGit.stdout !== "true") {
  advisories.push("Directory is not a Git repository yet — initialize with `git init -b main`, add `.gitignore`, and branch off `feat/<scope>` before coding.");
} else {
  gitMeta.isGitRepo = true;

  // 4a. Current branch check
  const sym = runGit(["symbolic-ref", "--short", "HEAD"]);
  const branch = sym.ok ? sym.stdout : (runGit(["rev-parse", "--abbrev-ref", "HEAD"]).stdout || "DETACHED");
  gitMeta.branch = branch;

  if (PROTECTED_BRANCHES.has(branch)) {
    add(
      "HIGH",
      "GIT-BRANCH",
      "Ch01",
      `branch:${branch}`,
      `Currently working directly on protected branch "${branch}".`,
      "Create a feature/fix branch before committing: `git checkout -b feat/<scope>` and merge via PR + CI."
    );
  }

  // 4b. Upstream tracking & shared-branch rebase guardrail
  const upstream = runGit(["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"]);
  if (upstream.ok && upstream.stdout) {
    gitMeta.upstream = upstream.stdout;
    const ahead = runGit(["rev-list", "--count", "@{u}..HEAD"]);
    const aheadNum = ahead.ok ? Number(ahead.stdout) : 0;
    advisories.push(
      `Branch tracks "${upstream.stdout}" (${aheadNum} local unpushed commit(s)). NEVER \`git rebase\` commits already pushed to a shared branch — use \`git merge\`; if force-pushing a solo PR branch, use \`--force-with-lease\` only.`
    );
  }

  // 4c. Recent commit history format check (if repo has commits)
  const logRes = runGit(["log", `-n${commitLimit}`, "--pretty=format:%h%x09%s"]);
  if (logRes.ok && logRes.stdout) {
    for (const line of logRes.stdout.split(/\r?\n/)) {
      const [sha, subject = ""] = line.split("\t");
      if (!subject || /^(Merge |Revert )/i.test(subject)) continue;
      if (!CONV_RE.test(subject)) {
        add(
          "MEDIUM",
          "GIT-COMMIT",
          "Ch01",
          `commit:${sha}`,
          `Commit ${sha} subject "${subject}" does not follow Conventional Commits.`,
          "Use `<type>(<scope>): <summary>` on future commits (do NOT rewrite history if already pushed to a shared branch)."
        );
      }
    }
  }

  // 4d. Staged files check (.env, private keys, large binaries, secrets in diff)
  const stagedRes = runGit(["diff", "--cached", "--name-only", "--diff-filter=ACMR"]);
  const stagedFiles = stagedRes.ok && stagedRes.stdout ? stagedRes.stdout.split(/\r?\n/).filter(Boolean) : [];
  gitMeta.stagedCount = stagedFiles.length;

  for (const rel of stagedFiles) {
    const base = path.basename(rel);
    const isExampleEnv = /^\.env\.(?:example|sample|template)$/i.test(base);
    if ((base === ".env" || base.startsWith(".env.")) && !isExampleEnv) {
      add(
        "HIGH",
        "GIT-STAGED",
        "Ch01/Ch15",
        rel,
        `Environment secret file "${rel}" is staged for commit!`,
        `Run \`git reset HEAD "${rel}"\`, keep it in .gitignore, and document keys in .env.example instead.`
      );
    }
    if (/\.(?:pem|key|p12|pfx)$/i.test(base) || /^id_(?:rsa|ed25519|ecdsa)$/i.test(base)) {
      add(
        "HIGH",
        "GIT-STAGED",
        "Ch15",
        rel,
        `Private key file "${rel}" is staged for commit!`,
        `Unstage immediately (\`git reset HEAD "${rel}"\`) and load credentials from a secret manager.`
      );
    }
    const abs = path.join(rootDir, rel);
    if (fs.existsSync(abs)) {
      const sizeBytes = fs.statSync(abs).size;
      if (sizeBytes > 2 * 1024 * 1024) {
        add(
          "MEDIUM",
          "GIT-STAGED",
          "Ch01",
          rel,
          `Staged file "${rel}" is ${(sizeBytes / (1024 * 1024)).toFixed(2)} MB (> 2 MB limit for Git history).`,
          "Avoid committing large binaries/build artifacts/DB dumps to Git; use object storage or Git LFS."
        );
      }
    }
  }

  if (stagedFiles.length > 0) {
    const diffRes = runGit(["diff", "--cached", "-U0", "--no-color"]);
    if (diffRes.ok && diffRes.stdout) {
      let curFile = "<staged>";
      for (const line of diffRes.stdout.split(/\r?\n/)) {
        if (line.startsWith("+++ b/")) {
          curFile = line.slice(6);
          continue;
        }
        if (!line.startsWith("+") || line.startsWith("+++")) continue;
        const added = line.slice(1);
        for (const sp of SECRET_PATTERNS) {
          if (sp.re.test(added)) {
            add(
              "HIGH",
              "GIT-SECRET",
              "Ch15",
              curFile,
              `Potential hardcoded ${sp.name} detected in staged diff!`,
              "Remove secret before committing, rotate the exposed credential, and load from env / secret manager."
            );
          }
        }
      }
    }
  }

  // 4e. Check if .env on disk is actually ignored by Git
  if (hasEnvFile) {
    const ig = runGit(["check-ignore", "-q", ".env"]);
    if (!ig.ok) {
      add(
        "HIGH",
        "GIT-IGNORE",
        "Ch01/Ch15",
        ".env",
        "`.env` exists on disk and is NOT ignored by Git!",
        "Add `.env` to `.gitignore` and run `git rm --cached .env` if already tracked."
      );
    }
  }
}

const high = findings.filter((f) => f.severity === "HIGH").length;
const med = findings.filter((f) => f.severity === "MEDIUM").length;

if (asJson) {
  console.log(JSON.stringify({ dir: rootDir, git: gitMeta, summary: { high, medium: med }, findings, advisories }, null, 2));
} else {
  console.log(`\n=== Git Collaboration & Pre-PR Hygiene Guard: ${rootDir} ===`);
  console.log(`Git Repo: ${gitMeta.isGitRepo ? `yes (branch: ${gitMeta.branch}, staged: ${gitMeta.stagedCount})` : "no"} | Findings: ${high} HIGH, ${med} MEDIUM`);
  if (!findings.length) {
    console.log("✓ Git hygiene checks passed (branch, commits, conflicts, secrets, .gitignore).");
  } else {
    for (const f of findings) {
      console.log(`\n[${f.severity}] ${f.ruleId} (${f.lesson}) — ${f.target}`);
      console.log(`  Issue: ${f.message}`);
      console.log(`  Fix  : ${f.fix}`);
    }
  }
  if (advisories.length) {
    console.log("\n[Workflow Advisories]");
    for (const a of advisories) console.log(`  ℹ ${a}`);
  }
  console.log("");
}

if (strict && high > 0) process.exit(1);
