# Project Tasks & Progress Tracker (`TASKS.md`)

> **Last Updated:** 2026-12-28  
> **Active Branch:** `main` · **Remote:** `origin` (`https://github.com/Valeras17/personal-developer-portfolio.git`)  
> **Canonical Specs & Guides:** [AGENTS.md](../../AGENTS.md) · [PROJECT_SPEC.md](../../PROJECT_SPEC.md) · [GLOSSARY.md](../../GLOSSARY.md) · [MIGRATIONS.md](../database/MIGRATIONS.md) · [AUTH_AND_SECURITY.md](../security/AUTH_AND_SECURITY.md)

This tracker records work status, verified outcomes, commits, and blockers. Requirements and technical specifications remain in their canonical documents rather than being duplicated here.

---

## Visual Progress Overview

- [x] **Preparation (V.A.L.E.R.A. Forge)** (`2989ca4`, `5ad9693`)
  - [x] Requirements discovery (`Q1–Q17`) & domain modeling (`D1–D6`, `GLOSSARY.md`, `ADR 0001–0002`)
  - [x] Read-only Realme GT Neo 3 Termux inventory (`PROJECT_SPEC.md` Section 2.2)
  - [x] Technical selections (`S1–S5`), 12 upstream dev-only Skills, and `PreToolUse` safety hook
- [x] **Task 1 — Application Foundation** (`fd423c2`) — Fastify 5 + Astro 7 SSR + React 19 single-process modular monolith
- [x] **Task 2 — Database Foundation** (`a38cf1e`) — PostgreSQL + Drizzle ORM layer & initial 12-table migration `0000`
- [x] **Task 3 — Documentation Infrastructure & GitHub Remote** (`2fce0af`) — Living trackers, migration guide, and safe `origin` setup
- [x] **Task 4 — Owner Authentication, Sessions & Core Security Hardening** (`6e49f23`, pushed to `origin/main`) — Argon2id, HS256 JWT, cookie-only refresh families, CSRF, TOCTOU-safe login rate limiting, `--bootstrap-owner` CLI, and independent security review hardening
- [x] **Task 5 — Security Review, V.A.L.E.R.A. Forge Workflow Enforcement & Documentation Refactoring** (`6e49f23` + Phase B–E commit — see `git log`)
  - [x] Phase A: Independent Task 4 security & standards review, Argon2id verification, defect fixes, commit (`6e49f23`), and push to `origin/main`
  - [x] Phase B: Mandatory 6-step capability-first workflow & platform taxonomy in `AGENTS.md`
  - [x] Phase C: Documentation tree restructuring (`docs/{database,security,operations,project-management}/`), deduplication, and visual checkbox tracker
  - [x] Phase D: Future Visitor Activity & Security Logging backlog entry in `FEATURES.md`
  - [x] Phase E: Updated Git commit-and-push governance policy & safety hook alignment
  - [x] Phase F: Full verification (`156/156` links, `AGENTS.md` `15.7 KB < 24 KB`, `drizzle-kit check`, `typecheck`, `build`, `33/33` tests), commit, and push to `origin/main`
- [ ] **Task 6 — Local Private Media Storage, Validation, Streaming & Viewing Policy** *(Next Planned Functional Task)*
- [ ] **Task 7 — Admin CMS Backend API, React 19 Structured UI & Contact Inbox** *(Planned — requires owner decision on non-`OWNER` role permissions first)*
- [ ] **Task 8 — Public SSR Portfolio Pages, Space-Inspired Design System & GSAP 3 Choreography** *(Planned)*
- [ ] **Task 9 — Public SEO, Search Visibility, Accessibility & Core Web Vitals Audit** *(Planned)*
- [ ] **Task 10 — Built-In Cookie-Free Analytics, Structured Activity & Security Audit Logging** *(Planned)*
- [ ] **Task 11 — Autonomous Production Deployment & On-Device Verification (Realme GT Neo 3)** *(Blocked: awaiting completion of Tasks 6–10 and explicit separate owner approval before touching the phone)*
- [ ] **v2+ Roadmap Extensions** *(Deferred — not approved for v1; see [FEATURES.md](./FEATURES.md) Section 2)*

---

## Completed Tasks Ledger

### Preparation — V.A.L.E.R.A. Forge (`2989ca4`, `5ad9693`)
- **Completed:** `2026-12-27`
- **Summary:** Completed full `grill-me` (`Q1–Q17`), `grill-with-docs` / `domain-modeling` (`D1–D6`), read-only ADB inventory of Realme GT Neo 3 (`Node 24.22.3`, `PostgreSQL 18.6-1`, `Nginx 1.31.8`, `Cloudflared 2026.11.0`, 175 GB free on `/data`), technical selections (`S1–S5`), 12 upstream dev-only Skills, and `.agents/hooks/git-secret-guard.mjs` (`49/49` initial hook checks).

### Task 1 — Application Foundation (`fd423c2`)
- **Completed:** `2026-12-27`
- **Summary:** Scaffolded single-process Fastify 5 + `@astrojs/node` SSR middleware + React 19 island (`ThemeToggle`) + Zod env validation + Pino/`pino-roll` rotating local logging + `GET /api/health` + graceful shutdown.
- **Verification:** `typecheck`, `build`, Vitest, and isolated `npm ci --omit=dev` smoke test (`0` native binaries, `0` prod vulnerabilities).

### Task 2 — Database Foundation (`a38cf1e`)
- **Completed:** `2026-12-27`
- **Summary:** Added pure-JS `drizzle-orm@0.45.4` + `pg@8.23.1` (`drizzle-kit` dev-only), initial 12-table / 4-enum schema (`drizzle/0000_initial_domain_schema.sql`), Fastify DB lifecycle + `/api/health` DB status, and integration tests against isolated `personal_portfolio_test` without touching legacy `portfolio_dev`.
- **Verification:** `typecheck`, `build`, `4/4` suites (`13/13` tests), `npm ci --omit=dev` + `db:migrate:prod` (`0` native binaries, `0` prod vulnerabilities).

### Task 3 — Documentation Infrastructure & GitHub Remote (`2fce0af`)
- **Completed:** `2026-12-27` *(branch subsequently renamed cleanly from `master` to `main`)*
- **Summary:** Created living trackers, SQL migration guide, verified schema/migration/glossary consistency (`drizzle-kit check`), inspected empty GitHub repo `Valeras17/personal-developer-portfolio`, and configured `origin`.
- **Verification:** `144/144` Markdown links valid, `0` secret matches, `drizzle-kit check`, `typecheck`, `build`, `13/13` tests.

### Task 4 — Owner Authentication, Sessions & Core Security Hardening (`6e49f23`)
- **Completed & Published:** `2026-12-27` (pushed to `origin/main` as `6e49f237851497651c2b98dfa058c698b6608587`)
- **Summary:** Implemented 4-role DB schema & migration `0001` (`users`, `roles`, `user_roles`, `refresh_token_sessions`, partial unique indexes for single-`OWNER` and single-active-token-per-family, static 4-role catalog with zero default accounts), Node `>= 24.7.0` built-in Argon2id + startup self-check, strict 15-min HS256 JWT (`jose@6.3.1`), 7-day cookie-only opaque refresh rotation/reuse revocation under PostgreSQL advisory locking, `@fastify/cookie@11.1.6` + `@fastify/helmet@13.2.1`, CSRF origin/`rawHeaders`/`Sec-Fetch-Mode` allowlist checks, anti-spoofing `TRUST_PROXY`, TOCTOU-safe two-tier bounded login rate limiter, `--bootstrap-owner` CLI, and [AUTH_AND_SECURITY.md](../security/AUTH_AND_SECURITY.md). Resolved all 3 High, 5 Medium, and 6 Low findings from independent two-axis security review (including [BUG-001](./BUGS.md)).
- **Verification:** `drizzle-kit check`, `typecheck` (`0` errors/warnings/hints), `build`, `6/6` Vitest suites (`33/33` tests including real PostgreSQL concurrency/spoofing/flood/constraint tests), isolated `npm ci --omit=dev` smoke test (`0` native binaries, `0` prod vulnerabilities).

### Task 5 — Security Review, V.A.L.E.R.A. Forge Workflow Enforcement & Documentation Refactoring
- **Completed & Published:** `2026-12-28` (Task 4 commit `6e49f23` + separate Phase B–E commit pushed to `origin/main`)
- **Summary:** Completed independent two-axis security & standards review of Task 4 (fixing 3 High, 5 Medium, and 6 Low findings and publishing `6e49f23`), enforced the persistent 6-step Capability-First Discovery Workflow & customization taxonomy in [AGENTS.md](../../AGENTS.md) (`15.7 KB` < 24 KB Antigravity rule cap), reorganized supporting docs cleanly into `docs/{database,security,operations,project-management}/` with zero duplication or empty directories, redesigned `TASKS.md` with visual checkboxes, added the future Visitor Activity & Security Logging backlog (`F-OBS-01`–`F-OBS-03`) in [FEATURES.md](./FEATURES.md), and updated Git commit-and-push governance across `AGENTS.md` and `.agents/hooks/git-secret-guard.mjs`.
- **Verification:** `156/156` relative Markdown links valid (`0` broken), `0` secrets, `0` empty docs dirs, `12` discoverable skills, safety hook verified (`4` allowed / `14` destructive denied), `drizzle-kit check`, `typecheck` (`0` errors/warnings/hints), `build`, `6/6` suites (`33/33` tests).

---

## Active Task

*No task currently in progress — ready to start **Task 6 — Local Private Media Storage, Validation, Streaming & Viewing Policy** once instructed by the owner.*

---

## Planned & Blocked Roadmap

- **Task 6 — Local Private Media Storage, Validation, Streaming & Viewing Policy** (`F-MED-01`–`F-MED-05`, `ADR 0002`): Private local filesystem storage, quotas, magic-byte MIME validation (`file-type`), HTTP `Range` video streaming, inline PDF viewing, server-enforced `Publication Status` & `Project Presentation` `allowDownload`.
- **Task 7 — Admin CMS Backend API, React 19 Structured UI & Contact Inbox** (`F-CMS-01`–`F-CMS-06`, `F-CNT-01`–`F-CNT-03`): Protected CMS endpoints & structured React 19 UI across all 6 v1 sections + `Contact Message` inbox & anti-spam form. *Open decision before starting:* confirm granular CMS permissions for `ADMIN`, `EDITOR`, and `VIEWER`.
- **Task 8 — Public SSR Portfolio Pages, Space-Inspired Design System & GSAP 3 Choreography** (`F-PUB-01`–`F-PUB-06`, `F-VIS-01`–`F-VIS-04`): All 6 public English SSR sections, externalized UI copy dictionaries (v2+ i18n readiness), Light/Dark CSS tokens, Mobile-First layout, selective GSAP 3 plugins, and `prefers-reduced-motion`.
- **Task 9 — Public SEO, Search Visibility, Accessibility & Core Web Vitals Audit** (`F-SEO-01`–`F-SEO-08`): Dynamic `sitemap.xml`, `robots.txt`, canonical URLs, per-page metadata, Schema.org JSON-LD, Open Graph, strict nonce CSP, and `web-quality-audit` verification.
- **Task 10 — Built-In Cookie-Free Analytics, Structured Activity & Security Audit Logging** (`F-ANL-01`–`F-ANL-03`, `F-OBS-01`–`F-OBS-03`): Separate HTTP access logging, security/admin audit logging, and privacy-safe cookie-free visitor analytics with retention bounds and privacy review.
- **Task 11 — Autonomous Production Deployment & On-Device Verification (Realme GT Neo 3)** *(Blocked)* (`F-OPS-01`–`F-OPS-03`, `ADR 0001`): Blocked on completion of Tasks 6–10 and explicit separate owner approval before touching the phone; includes mandatory live on-device verification of Termux Node `24.22.3` (`node:crypto.argon2`/OpenSSL) + PostgreSQL `18.6` + PC-independent restart recovery.
