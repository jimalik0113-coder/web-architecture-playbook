#!/usr/bin/env node
/**
 * Production Web Repository Baseline Scaffolder.
 * Safely generates a production-ready hygiene baseline for new or existing web repositories:
 *   - .gitignore (excludes .env, private keys, deps, build outputs)
 *   - .env.example (safe documented placeholders)
 *   - .github/pull_request_template.md (index/auth/timeout/Expand-Contract checklist)
 *   - .github/workflows/ci.yml (lint + test + gitleaks secret scan + immutable GIT_SHA Docker build)
 *   - Dockerfile (pinned non-root multi-stage container — zero :latest!)
 *
 * Usage:
 *   node scripts/scaffold-web-baseline.mjs --dir "<project-path>" [--stack node|python|go|java] [--dry-run] [--force] [--help]
 */
import fs from "node:fs";
import path from "node:path";

if (process.argv.includes("--help") || process.argv.includes("-h")) {
  console.log(`
Production Web Repository Baseline Scaffolder

Usage:
  node scripts/scaffold-web-baseline.mjs --dir <path> [options]

Options:
  --dir <path>         Target repository directory (default: current directory)
  --stack <type>       Runtime stack: node | python | go | java (default: node)
  --dry-run            Preview planned files without writing to disk
  --force              Overwrite existing files (default: skips existing files safely)
  --help, -h           Show this help message
`);
  process.exit(0);
}

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] !== undefined ? process.argv[i + 1] : fallback;
}

const targetDir = path.resolve(arg("--dir", process.cwd()));
const stack = String(arg("--stack", "node")).toLowerCase();
const dryRun = process.argv.includes("--dry-run");
const force = process.argv.includes("--force");

const VALID_STACKS = new Set(["node", "python", "go", "java"]);
if (!VALID_STACKS.has(stack)) {
  console.error(`Unsupported --stack "${stack}". Choose one of: node, python, go, java.`);
  process.exit(1);
}

const GITIGNORE = `# Environment secrets & keys (NEVER commit to Git!)
.env
.env.*
!.env.example
*.pem
*.key
*.p12
id_rsa*
id_ed25519*

# Dependencies & caches
node_modules/
.venv/
__pycache__/
*.pyc
vendor/

# Build & coverage artifacts
dist/
build/
.next/
.nuxt/
target/
coverage/

# OS & editor clutter
.DS_Store
Thumbs.db
*.log
`;

const ENV_EXAMPLE = `# Copy to .env for local development ONLY. Validate required vars at boot!
NODE_ENV=development
PORT=8080
DATABASE_URL=postgres://app_user:replace_me@localhost:5432/app_db
REDIS_URL=redis://localhost:6379
SESSION_SECRET=replace-with-32-byte-cryptographic-random-hex
ALLOWED_ORIGINS=http://localhost:3000
OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4317
`;

const PR_TEMPLATE = `## Problem & Root Cause
<!-- Link issue / incident and explain why this change is needed -->

## Solution & Scope
<!-- Summarize key architecture, API, or database changes -->

## Production Readiness Checklist
- [ ] **Git Hygiene**: Atomic Conventional Commits on a feature branch (no direct \`main\` commits, no rebased shared history)
- [ ] **Database & Queries**: High-frequency queries indexed; no \`SELECT *\`, no \`LIKE '%...'\`, no deep \`OFFSET\`; migrations follow Expand-and-Contract
- [ ] **Security (OWASP & RFC 10017)**: Parameterized SQL; actor/tenant checked server-side; no \`localStorage\` tokens; cookies \`HttpOnly; Secure; SameSite\`; zero committed secrets
- [ ] **Resilience & Ops**: Explicit timeouts on outbound calls; \`Idempotency-Key\` on state-changing POSTs; \`SIGTERM\` graceful shutdown verified
- [ ] **Observability & Caching**: Private APIs send \`Cache-Control: private, no-store\`; logs carry \`trace_id\`

## Risk & Rollback Plan
- DB migration compatible with running \`v1\` replicas?: Yes / N/A
- Rollback action: Revert to previous immutable \`sha-<prev>\` container image

## Verification Evidence
<!-- Paste exact test, audit-web-repo.mjs, and git-hygiene-check.mjs results -->
`;

const CI_STEPS = {
  node: `      - uses: actions/setup-node@v4
        with: { node-version: "22", cache: "npm" }
      - name: Install, Lint & Test
        run: npm ci && npm run lint --if-present && npm test`,
  python: `      - uses: actions/setup-python@v5
        with: { python-version: "3.12" }
      - name: Install, Lint & Test
        run: pip install -r requirements.txt && pytest`,
  go: `      - uses: actions/setup-go@v5
        with: { go-version: "1.23" }
      - name: Vet & Test
        run: go vet ./... && go test -race ./...`,
  java: `      - uses: actions/setup-java@v4
        with: { distribution: "temurin", java-version: "21" }
      - name: Verify & Test
        run: ./mvnw verify`
};

const CI_YAML = `name: ci-cd-production-gate
on:
  pull_request:
    branches: [main]
  push:
    branches: [main]

permissions:
  contents: read
  packages: write

jobs:
  verify:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with: { fetch-depth: 0 }
      - name: Secret Scan (Block leaked keys & tokens)
        uses: gitleaks/gitleaks-action@v2
${CI_STEPS[stack]}

  build-immutable-image:
    needs: verify
    if: github.ref == 'refs/heads/main'
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Build Immutable Image Tagged by GIT_SHA (NEVER :latest!)
        run: |
          IMAGE="ghcr.io/\${{ github.repository }}:sha-\${GITHUB_SHA::12}"
          docker build -t "$IMAGE" .
          echo "Built immutable artifact: $IMAGE"
          # Push -> Staging smoke -> 10% Canary (auto-rollback if 5xx > 1.5%) -> 100%
`;

const DOCKERFILES = {
  node: `# Pinned base tag (NEVER :latest!) + non-root runtime user
FROM node:22.14-alpine AS deps
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev

FROM node:22.14-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN chown -R node:node /app
USER node
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=3s --start-period=10s --retries=3 \\
  CMD wget -qO- http://127.0.0.1:8080/healthz/ready || exit 1
CMD ["node", "src/server.js"]
`,
  python: `# Pinned base tag (NEVER :latest!) + non-root runtime user
FROM python:3.12.9-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
RUN useradd -r -u 10001 appuser && chown -R appuser:appuser /app
USER appuser
EXPOSE 8080
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8080"]
`,
  go: `# Multi-stage static Go build with pinned versions + distroless non-root runtime
FROM golang:1.23.6-alpine AS builder
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/server ./cmd/server

FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=builder /out/server /server
EXPOSE 8080
USER nonroot:nonroot
ENTRYPOINT ["/server"]
`,
  java: `# Pinned JRE image + cgroup v2 memory headroom (-XX:MaxRAMPercentage=75.0) + non-root user
FROM eclipse-temurin:21.0.6_7-jre-alpine
WORKDIR /app
RUN addgroup -S app && adduser -S app -G app
COPY target/app.jar /app/app.jar
RUN chown -R app:app /app
USER app
EXPOSE 8080
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=75.0", "-jar", "/app/app.jar"]
`
};

const FILES = [
  { rel: ".gitignore", content: GITIGNORE },
  { rel: ".env.example", content: ENV_EXAMPLE },
  { rel: ".github/pull_request_template.md", content: PR_TEMPLATE },
  { rel: ".github/workflows/ci.yml", content: CI_YAML },
  { rel: "Dockerfile", content: DOCKERFILES[stack] }
];

console.log(`\n=== Production Web Baseline Scaffolder (stack: ${stack}${dryRun ? ", DRY-RUN" : ""}) ===`);
console.log(`Target: ${targetDir}`);

let created = 0;
let skipped = 0;

for (const f of FILES) {
  const abs = path.join(targetDir, f.rel);
  const exists = fs.existsSync(abs);
  if (exists && !force) {
    console.log(`  [SKIP]   ${f.rel} (already exists; pass --force to overwrite)`);
    skipped++;
    continue;
  }
  if (dryRun) {
    console.log(`  [PLAN]   ${exists ? "OVERWRITE" : "CREATE"} ${f.rel}`);
    created++;
    continue;
  }
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, f.content, "utf8");
  console.log(`  [WRITE]  ${f.rel}`);
  created++;
}

console.log(`\nDone: ${created} ${dryRun ? "planned" : "written"}, ${skipped} skipped.\n`);
