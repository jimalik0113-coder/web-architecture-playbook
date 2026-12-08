# Changelog

All notable changes to `web-architecture-playbook` are documented in this file.

## [3.2.0] - 2026-12-08
### Added
- **Audit `--ai-prompt` Remediation Loop**: `scripts/audit-web-repo.mjs` now outputs a structured, prioritized fix prompt referencing exact `references/0x-*.md` manuals and blueprints to paste directly into Claude Code, Cursor, Windsurf, or Antigravity.
- **Advisor Presets & Zero-Dep Interactive Wizard**: `scripts/arch-advisor.mjs` now supports `--preset startup|growth|scale` (with flag overrides) and `--interactive` (`-i`, powered by built-in `node:readline/promises`).
- **Reproducible Benchmark Fixtures (`examples/`)**: Added `examples/vulnerable-starter` (reproducible `GRADE F`: `4 HIGH, 6 MEDIUM` in `<5 ms`) and `examples/production-ready` (`GRADE A+`, 0 findings), continuously verified by CI.
- **Reusable GitHub Composite Action (`action.yml`) + Grade A+ Badge**: Drop-in 10-line PR audit gate publishing a Markdown Grade summary directly to `$GITHUB_STEP_SUMMARY`.
- **Zero-Backend Interactive GitHub Pages Site (`docs/index.html`)**: Mobile-friendly live capacity & DB pool calculator, 1-click install hub, and filterable 26-rule OWASP explorer with Dark/Light theme toggle.
- **Dual Light & Dark Theme README Visuals**: Native `<picture>` switching between `banner-dark.svg`/`banner-light.svg` and `architecture-benchmark-dark.svg`/`architecture-benchmark-light.svg`.

### Fixed
- `SHUTDOWN-01` now ignores comment-only mentions of `SIGTERM` when detecting missing graceful shutdown handlers.
- `CACHE-01` now scopes route context to the local handler block so adjacent authenticated routes do not trigger false positives on public catalog handlers.

## [3.1.0] - 2026-12-08
### Added
- **Unified Zero-Friction CLI (`bin/cli.mjs` / `wap` / `npx`)**: Exposed `web-architecture-playbook` and `wap` binaries in `package.json` with positional directory support (`npx github:jimalik0113-coder/web-architecture-playbook audit .`) and a built-in `install <antigravity|claude|cursor|project>` skill installer command.
- **High-Contrast Visual Assets (`assets/`)**: Added vector hero banner (`assets/banner.svg`), 1280×640 GitHub Social Preview (`assets/social-preview.png`), real CLI terminal screenshot (`assets/audit-demo.png`), animated terminal demo GIF (`assets/demo.gif`), and Charm VHS script (`assets/demo.tape`).
- **High-Conversion Bilingual Docs**: Rewrote `README.md` with a 5-second visual hero, Before/After comparison table, Mermaid workflow diagram, and collapsible rule catalog; added full Chinese `README.zh-CN.md` and `CONTRIBUTING.md`.
- **Upgraded Audit CLI UX**: Added HIGH-first severity sorting, millisecond timing, letter grades (`A+` through `F`), and `NO_COLOR`-compliant ANSI terminal highlighting in `scripts/audit-web-repo.mjs`.

## [3.0.0] - 2026-12-08
### Added
- **Cross-Platform Open-Source Portability**: Removed all machine-specific absolute paths from `SKILL.md`; added multi-agent installation guide (`README.md`), MIT `LICENSE`, `package.json`, `.gitignore`, `.github/workflows/ci.yml`, and built-in automated test suite (`test/run-tests.mjs`).
- **New Reference `07-frontend-perf-security-and-testing.md`**: HTTP/CDN `Cache-Control` matrix, Core Web Vitals (`LCP/INP/CLS`), OWASP practical hardening (SQLi, IDOR/BOLA, SSRF, CORS, Argon2id, file uploads, security headers), DB connection pool math, No-HTTP-in-TX rule, PITR backup restore drills, RFC 9457 Problem Details, and Production Testing Pyramid.
- **New CLI `scripts/scaffold-web-baseline.mjs`**: Generates `.gitignore`, `.env.example`, PR checklist template, CI + `gitleaks` workflow, and pinned non-root `Dockerfile` for `node`, `python`, `go`, and `java` stacks (`--dry-run`, `--force`, `--help`).
- **5 New Production Blueprints (20 → 25)** in `06-production-configs.md`: Security Headers/CORS/Cache-Control, SSRF-Safe URL Fetcher, PgBouncer transaction pooling, `k6` burst-spike test, and RFC 9457 Problem Details envelope.
- **6 New Audit Rules (20 → 26)** in `scripts/audit-web-repo.mjs`: `SEC-02` (CORS wildcard/reflection + credentials), `SEC-03` (SQLi string interpolation), `SEC-04` (weak MD5/SHA1/SHA256 password hashing), `SEC-05` (raw user-URL SSRF), `CACHE-01` (public CDN cache on authenticated routes), and `TX-01` (external HTTP inside SQL transactions).
- **DB Connection Pool Sizing** in `scripts/arch-advisor.mjs` (`--replicas`, `--db-max-conns`, PgBouncer/ProxySQL recommendation) plus `--help` flags across all 4 scripts.

## [2.0.0] - 2026-12-08
### Added
- New `references/00-git-cicd-and-engineering-workflow.md` covering Git DAG, Conventional Commits, `merge` vs `rebase`, 3-way conflict resolution, PR/CR checklists, GitHub Actions CI/CD, immutable `GIT_SHA` images, Expand-and-Contract DB migrations, cursor pagination, `Idempotency-Key`, and `SIGTERM` graceful shutdown.
- New `scripts/git-hygiene-check.mjs` pre-commit and pre-PR guard.
- Deep-mined lab formulas and benchmarks (PEWMA, CBF ghost-delete hazard, Linux 8 Namespaces, Protobuf wire math, Circuit Breaker state machine, 1,000-Pod Mesh benchmarks, PostgreSQL RLS, SPIFFE/SPIRE, Linux 100ms CFS Throttling, `~28 ms` sync latency budget) and expanded `audit-web-repo.mjs` to 20 rules.

## [1.0.0] - 2026-12-08
### Added
- Initial release distilled from the 17-lesson 2026 backend engineering curriculum (`SKILL.md`, `references/01`–`06`, `scripts/arch-advisor.mjs`, `scripts/audit-web-repo.mjs`).
