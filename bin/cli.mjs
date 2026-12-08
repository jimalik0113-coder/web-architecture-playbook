#!/usr/bin/env node
/**
 * Unified zero-dependency CLI entrypoint for web-architecture-playbook.
 * Enables instant execution via:
 *   npx github:jimalik0113-coder/web-architecture-playbook audit .
 *   npx web-architecture-playbook audit .
 *
 * Subcommands:
 *   audit [dir]       Scan a web repository against 26 production & OWASP rules
 *   advisor [opts]    Select architecture stage, burst QPS, DB pool, Bloom RAM & SLO budget
 *   scaffold [dir]    Bootstrap .gitignore, .env.example, PR template, CI+gitleaks & Dockerfile
 *   git-check [dir]   Pre-commit & pre-PR Git workflow, Conventional Commits & secret guard
 *   install <target>  Install this Agent Skill into antigravity | claude | cursor | project
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));

const args = process.argv.slice(2);
const cmd = args[0];
const rest = args.slice(1);

function printHelp() {
  console.log(`
Web Architecture Playbook v${pkg.version} — Production Web Engineering CLI & Agent Skill
Zero external dependencies · Node >= 18 · MIT License

Usage:
  web-architecture-playbook <command> [options]
  wap <command> [options]

Commands:
  audit [dir]        Audit any web repo against 26 OWASP & production anti-patterns
  advisor [options]  Stage selector + burst QPS, DB pool, Bloom filter & SLO math
  scaffold [dir]     Scaffold .gitignore, .env.example, PR template, CI & pinned Dockerfile
  git-check [dir]    Pre-commit / pre-PR Git branch, commit, conflict & secret guard
  install <target>   Install Agent Skill to: antigravity | claude | cursor | project

Quick Examples:
  wap audit . --strict
  wap advisor --dau 200000 --burst-pct 10 --burst-sec 10 --retry-mult 3 --replicas 16 --bloom-items 5000000
  wap scaffold ./my-app --stack node --dry-run
  wap git-check . --msg "feat(orders): add Idempotency-Key guard" --strict
  wap install claude

Run \`wap <command> --help\` for full options on any command.
`);
}

if (!cmd || cmd === "--help" || cmd === "-h" || cmd === "help") {
  printHelp();
  process.exit(0);
}

if (cmd === "--version" || cmd === "-v") {
  console.log(pkg.version);
  process.exit(0);
}

const SCRIPT_MAP = {
  audit: { file: "audit-web-repo.mjs", takesDir: true },
  advisor: { file: "arch-advisor.mjs", takesDir: false },
  scaffold: { file: "scaffold-web-baseline.mjs", takesDir: true },
  "git-check": { file: "git-hygiene-check.mjs", takesDir: true }
};

function forwardToScript(entry, subArgs) {
  const forwarded = [...subArgs];
  // Allow ergonomic positional directory: `wap audit ./my-app` -> `--dir ./my-app`
  if (entry.takesDir && forwarded.length > 0 && !forwarded[0].startsWith("-") && !forwarded.includes("--dir")) {
    const dirArg = forwarded.shift();
    forwarded.unshift("--dir", dirArg);
  }
  const scriptPath = path.join(ROOT, "scripts", entry.file);
  const res = spawnSync(process.execPath, [scriptPath, ...forwarded], { stdio: "inherit" });
  process.exit(res.status ?? 1);
}

function copyDirSync(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const ent of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, ent.name);
    const d = path.join(dest, ent.name);
    if (ent.isDirectory()) copyDirSync(s, d);
    else if (ent.isFile()) fs.copyFileSync(s, d);
  }
}

function handleInstall(subArgs) {
  if (!subArgs.length || subArgs.includes("--help") || subArgs.includes("-h")) {
    console.log(`
Install Web Architecture Playbook as an Agent Skill

Usage:
  wap install <antigravity|claude|cursor|project> [--dir <custom-path>] [--dry-run]

Targets:
  antigravity   ~/.gemini/config/skills/web-architecture-playbook  (global)
  claude        ~/.claude/skills/web-architecture-playbook         (global)
  cursor        .cursor/skills/web-architecture-playbook           (current project)
  project       .agents/skills/web-architecture-playbook           (current project, cross-agent)
`);
    process.exit(0);
  }

  const target = String(subArgs[0]).toLowerCase();
  const dryRun = subArgs.includes("--dry-run");
  const customIdx = subArgs.indexOf("--dir");
  const customDir = customIdx >= 0 && subArgs[customIdx + 1] ? path.resolve(subArgs[customIdx + 1]) : null;

  const home = os.homedir();
  const cwd = process.cwd();
  const TARGETS = {
    antigravity: path.join(home, ".gemini", "config", "skills", "web-architecture-playbook"),
    claude: path.join(home, ".claude", "skills", "web-architecture-playbook"),
    cursor: path.join(cwd, ".cursor", "skills", "web-architecture-playbook"),
    project: path.join(cwd, ".agents", "skills", "web-architecture-playbook")
  };

  const dest = customDir || TARGETS[target];
  if (!dest) {
    console.error(`Unknown install target "${target}". Use: antigravity | claude | cursor | project`);
    process.exit(1);
  }

  if (path.resolve(dest) === path.resolve(ROOT)) {
    console.log(`Already installed at ${dest}`);
    process.exit(0);
  }

  const ITEMS = ["SKILL.md", "README.md", "README.zh-CN.md", "LICENSE", "CHANGELOG.md", "package.json", "references", "scripts", "bin"];
  console.log(`\nInstalling web-architecture-playbook v${pkg.version} -> ${dest}${dryRun ? " (DRY-RUN)" : ""}`);
  for (const item of ITEMS) {
    const src = path.join(ROOT, item);
    if (!fs.existsSync(src)) continue;
    const dst = path.join(dest, item);
    if (dryRun) {
      console.log(`  [PLAN] ${item}`);
      continue;
    }
    const st = fs.statSync(src);
    if (st.isDirectory()) copyDirSync(src, dst);
    else {
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.copyFileSync(src, dst);
    }
    console.log(`  [COPY] ${item}`);
  }
  console.log(`\n✓ Skill ready at ${dest}\n`);
  process.exit(0);
}

if (cmd === "install") {
  handleInstall(rest);
} else if (SCRIPT_MAP[cmd]) {
  forwardToScript(SCRIPT_MAP[cmd], rest);
} else {
  console.error(`Unknown command: "${cmd}". Run \`web-architecture-playbook --help\` to see available commands.`);
  process.exit(1);
}
