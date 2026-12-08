# 07 · Frontend Performance, OWASP Web Security, Connection Pools & Verification

A production website fails just as often at the browser, HTTP edge, OWASP boundary, or DB connection pool as it does in distributed microservices. Apply these universal defaults across every web application.

---

## 1. HTTP Caching & CDN Strategy (Zero Private-Data Leaks!)

Choose caching headers strictly by **asset mutability and audience** — misconfigured `Cache-Control` either destroys TTFB or leaks one user's private JSON to another user through a shared CDN!

| Resource Type | Recommended Header | Why |
| :--- | :--- | :--- |
| **Content-hashed JS/CSS/fonts/images** (`app.8f3a1c.js`) | `Cache-Control: public, max-age=31536000, immutable` | Cached at CDN + browser for 1 year; filename hash changes on every build. |
| **HTML document shell** (`index.html`, SSR pages) | `Cache-Control: no-cache` + strong `ETag` (or CDN `s-maxage=60, stale-while-revalidate=300` for public pages) | Ensures browsers immediately pick up new hashed bundles without stale white screens. |
| **Public catalog / read-only API** | `Cache-Control: public, max-age=30, stale-while-revalidate=120` + `Vary: Accept-Encoding` | Offloads read bursts to CDN edge while refreshing silently in background. |
| **Authenticated / user-specific API** (`/api/me`, `/api/orders`) | `Cache-Control: private, no-store` | **MANDATORY**: Prevents CDNs and corporate proxies from caching User A's response and serving it to User B! |

- **Compression**: Enable **Brotli (`br`)** / **Zstd** (fallback `gzip`) at CDN/Nginx for text assets (`html/css/js/json/svg`); skip compressing already-compressed binary formats (`webp/avif/woff2/mp4`).

## 2. Core Web Vitals & Rendering Architecture (2026 Calibrated)

Pick the simplest rendering mode that fits the page:
- **Content / Marketing / Docs / SEO pages**: **SSG** or **SSR** + minimal islands JS — NEVER ship a 1 MB client-side SPA bundle just to display text!
- **Interactive Dashboards / Workspace Apps**: SPA or hybrid SSR with route-level code splitting.

Target the 3 Core Web Vitals at **P75 real user monitoring (RUM)**:
1. **LCP (Largest Contentful Paint) `<= 2.5 s`**:
   - Preload the hero image (`<link rel="preload" as="image" ...>`) and add `fetchpriority="high"`; NEVER put `loading="lazy"` on the above-the-fold LCP image!
   - Serve responsive modern formats (`AVIF` → `WebP` → fallback) with `srcset`/`sizes`.
   - Eliminate render-blocking CSS/JS chains and multi-hop client fetch waterfalls.
2. **INP (Interaction to Next Paint — replaced FID) `<= 200 ms`**:
   - Break up main-thread JS tasks `> 50 ms` (yield with `scheduler.yield()` or micro-chunks), avoid heavy synchronous hydration or giant unvirtualized DOM tables (`> 1,000` rows → virtualize!).
3. **CLS (Cumulative Layout Shift) `<= 0.1`**:
   - Always reserve explicit `width`/`height` or CSS `aspect-ratio` on images, videos, banners, and skeleton loaders; use `font-display: swap` + metric-matched fallback fonts.
- **Accessibility & SEO Baseline**: Semantic landmarks (`<header>`, `<main>`, `<nav>`), unique `<title>` + `<meta name="description">`, keyboard-focusable controls, `4.5:1` text contrast, valid `robots.txt` + `sitemap.xml`.

## 3. OWASP Practical Web Hardening (Beyond Auth)

Auth (`RFC 10017 BFF` + `HttpOnly` Cookie) is only half the story. Enforce these 7 non-negotiable security controls on every website:

1. **SQL Injection (Zero Exception)**: ALWAYS use **parameterized queries / prepared statements** (`$1`, `?`). NEVER interpolate request variables into SQL strings (even inside `ORDER BY` — validate sort column names against a strict allowlist!).
2. **BOLA / IDOR (OWASP API #1)**: NEVER trust `user_id` or `tenant_id` sent in JSON body/query params to determine ownership. Derive `actorId` and `tenantId` strictly from the verified server session/JWT, and enforce ownership/tenant predicates on **every** `SELECT`/`UPDATE`/`DELETE` (backed by PostgreSQL **RLS**).
3. **SSRF (Server-Side Request Forgery)**: Whenever your server fetches a user-supplied URL (webhooks, avatar import, OpenGraph previews, PDF rendering):
   - Allow ONLY `https://` (or explicit domain allowlist).
   - Resolve DNS first and **block** loopback (`127.0.0.0/8`, `::1`), RFC 1918 private networks (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`), and cloud metadata IPs (**`169.254.169.254`**, `fd00:ec2::254`)!
   - Re-validate on HTTP redirects (`redirect: "manual"`) and enforce strict connect/read timeouts + max response bytes.
4. **Safe CORS Configuration**:
   - **NEVER** pair `Access-Control-Allow-Origin: *` with `Access-Control-Allow-Credentials: true`, and **NEVER** blindly echo back `req.headers.origin`!
   - Match `Origin` against an explicit static allowlist (`https://app.example.com`) and include `Vary: Origin`.
5. **Password Storage & Brute-Force Protection**:
   - Hash passwords ONLY with **`Argon2id`** (recommended: `memory >= 64 MiB`, `iterations >= 3`, `parallelism = 1`) or `bcrypt` (`cost >= 12`) / `scrypt`. **NEVER use `MD5`, `SHA-1`, or raw `SHA-256`** for passwords!
   - Rate-limit `/login`, `/register`, `/reset-password`, and OTP endpoints by IP + account identifier (`429` + exponential backoff).
6. **File Upload Hardening**:
   - Check file **magic bytes** (not just `.jpg` extension or client `Content-Type`), enforce strict max file size, rename to random UUID keys (blocks `../../` path traversal), strip EXIF metadata if public, and serve user uploads from an **isolated sandbox domain** (`uploads.exampleusercontent.com`) with `Content-Security-Policy: sandbox` so uploaded HTML/SVG can never execute scripts on your main origin!
7. **HTTP Security Headers Baseline**:
   - `Strict-Transport-Security: max-age=31536000; includeSubDomains` (HSTS)
   - `X-Content-Type-Options: nosniff`
   - `Referrer-Policy: strict-origin-when-cross-origin`
   - `Permissions-Policy: camera=(), microphone=(), geolocation=()`
   - `Content-Security-Policy` (restrict `default-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`).

## 4. Database Connection Pooling, Short Transactions & Backup/DR

### Connection Pool Sizing Math (Preventing `ERROR 1040` / Postgres Thrash)
Opening `poolSize = 100` on `20` app pods creates `2,000` concurrent DB connections — causing severe context switching and memory exhaustion (`~5–10 MB` RAM per Postgres backend process!).
- **Safe Formula**:
  $$\text{poolPerReplica} = \max\!\left(2,\;\left\lfloor \frac{\text{dbMaxConnections} \times 0.70}{\text{maxAppReplicas}} \right\rfloor\right)$$
- Leave `30%` headroom for migrations, admin sessions, monitoring, and burst rolling-update surge pods!
- When `maxAppReplicas × 10 > dbMaxConnections × 0.70` (common in serverless or >20-pod K8s clusters), place **PgBouncer** (transaction pooling mode) or **ProxySQL** in front of the database!

### Iron Rule: NEVER Hold a DB Transaction Across External Network Calls
- Calling Stripe, WeChat, email APIs, or slow downstream HTTP inside `BEGIN ... COMMIT` pins both a DB connection and row locks for `500 ms–10 s`, collapsing the entire pool under moderate load.
- **Correct Pattern**: Short TX #1 (mark order `PENDING` + reserve stock) → Commit & release DB connection → Call external API outside TX with `Idempotency-Key` + timeout → Short TX #2 (mark `CONFIRMED` or `FAILED`), OR write to `outbox_events` in TX #1 and process asynchronously!

### Backups, `RPO`/`RTO` & Restore Drills
- Define explicit **RPO** (max tolerable data loss, e.g., `<= 5 min`) and **RTO** (max tolerable recovery time, e.g., `<= 30 min`).
- Run automated encrypted daily full snapshots + continuous WAL/binlog archiving (**Point-in-Time Recovery / PITR**) stored in a **separate cloud account/region** (protects against ransomware or accidental account wipe).
- **Mandatory Rule**: Run an automated **monthly restore drill** into an isolated staging DB and verify row counts + integrity — an untested backup is NOT a backup!

## 5. Production Verification Pyramid & API Error Standard

1. **Unit Tests (Fast, Pure)**: Domain invariants, pricing/quota math, state transitions, parsers — zero network or DB.
2. **Integration Tests (Real Engines)**: Run SQL migrations, `UNIQUE` constraints, PostgreSQL RLS, `FOR UPDATE SKIP LOCKED`, and Redis Lua scripts against **real ephemeral Postgres/MySQL/Redis** (Testcontainers / Docker Compose) — NEVER mock SQL transactions!
3. **Contract Tests**: Verify OpenAPI and Protobuf backward compatibility in CI (e.g., `buf breaking`) before merging.
4. **Critical-Path E2E Smoke**: Automated headless browser test (Playwright) covering login → core write flow → logout on Staging before 10% Canary.
5. **Load & Spike Testing (`k6`)**: Model **burst pulse + `3×` retry amplification** (NOT flat daily mean QPS!) and assert `http_req_failed < 0.5%` and `p(99) < 300ms`.
6. **RFC 9457 Problem Details (`application/problem+json`)**: Return uniform machine-readable API errors (`type`, `title`, `status`, `detail`, `instance`, `trace_id`) — NEVER leak raw stack traces or SQL errors to clients!
