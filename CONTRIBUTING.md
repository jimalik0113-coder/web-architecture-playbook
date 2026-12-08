# Contributing to Web Architecture Playbook

Thank you for helping make AI-assisted web engineering safer for production! PRs for new audit rules (#27+), production blueprints, incident runbooks, and stack templates are warmly welcomed.

## Design Principles

1. **Zero External Runtime Dependencies**: Every script in `bin/`, `scripts/`, and `test/` must run on bare **Node.js >= 18** with zero `npm install`.
2. **High Precision, Zero False Positives**: Every rule added to `scripts/audit-web-repo.mjs` must include BOTH a positive detection test case AND verify `0` findings on the clean production fixture in `test/run-tests.mjs`.
3. **Progressive Disclosure**: Keep `SKILL.md` concise; place deep rationale, formulas, and configs in `references/*.md`.
4. **2026 Calibrated & Portable**: Never hardcode OS/machine-specific absolute home paths — always use relative paths or `os.homedir()`.

## How to Contribute a New Audit Rule

1. Branch off `main` using a descriptive branch name:
   ```bash
   git checkout -b feat/rule-your-check
   ```
2. Add your rule to `scripts/audit-web-repo.mjs` with a clear `ruleId`, `severity` (`HIGH` or `MEDIUM`), concise `message`, and actionable `fix`.
3. Document the rule in `README.md` (and `references/` if introducing a new pattern).
4. Add test coverage in `test/run-tests.mjs` (both buggy detection and clean zero-false-positive check).
5. Run the full verification suite and Git hygiene guard before opening a PR:
   ```bash
   npm test
   node scripts/git-hygiene-check.mjs --dir . --msg "feat(audit): add RULE-ID check" --strict
   ```
6. Use **Conventional Commits** (`feat:`, `fix:`, `docs:`, `test:`, `refactor:`) and open a Pull Request against `main`.
