# Project Tasks & Progress Tracker (`TASKS.md`)

> **Last Updated:** 2026-12-27  
> **Active Branch:** `main` (renamed from `master`; `origin` configured to `https://github.com/Valeras17/personal-developer-portfolio.git`, no unapproved pushes)  
> **Canonical Sources of Truth:** [PROJECT_SPEC.md](./PROJECT_SPEC.md) · [GLOSSARY.md](./GLOSSARY.md) · [ADR 0001](./docs/adr/0001-realme-gt-neo-3-termux-primary-server.md) · [ADR 0002](./docs/adr/0002-view-only-media-and-native-browser-pdf.md) · [docs/DATABASE_MIGRATIONS.md](./docs/DATABASE_MIGRATIONS.md) · [docs/SECURITY.md](./docs/SECURITY.md)

This file tracks completed, in-progress, planned, and blocked work across the repository. Technical specifications and domain definitions remain in the canonical documents linked above rather than being duplicated here.

---

## Status Summary

| Task / Stage | Title | Status | Commit(s) |
| :--- | :--- | :--- | :--- |
| **Prep A (Stages 1–7)** | Discovery (`Q1–Q17`), Domain Modeling (`D1–D6`), Core Docs & ADRs | Completed | `2989ca4` |
| **Prep B (Stages 8–15)** | Phone Inventory (Read-Only), Technical Selections (`S1–S5`), Skills & Safety Hook | Completed | `5ad9693` |
| **Task 1** | Application Foundation — Fastify 5 + Astro 7 SSR + React 19 Modular Monolith | Completed | `fd423c2` |
| **Task 2** | Database Foundation — PostgreSQL + Drizzle ORM Layer & Initial Domain Schema | Completed | `a38cf1e` |
| **Task 3** | Project Management Docs, Database Migration Guide & Safe GitHub Integration | Completed | `2fce0af` |
| **Task 4** | Owner Authentication, Sessions & Core Security Hardening | Completed | *(Task 4 checkpoint — see `git log`)* |
| **Task 5** | Local Private Media Storage, Validation, Streaming & Viewing Policy | Planned | — |
| **Task 6** | Admin CMS API, React 19 Structured CMS UI & Contact Inbox | Planned | — |
| **Task 7** | Public SSR Portfolio Pages, Space-Inspired Design System & GSAP 3 Choreography | Planned | — |
| **Task 8** | Public SEO, Search Visibility, Accessibility & Core Web Vitals Audit | Planned | — |
| **Task 9** | Lightweight Cookie-Free Built-In CMS Analytics | Planned | — |
| **Task 10** | Autonomous Production Deployment & On-Device Verification (Realme GT Neo 3) | Blocked | — |

---

## Completed Work

### Prep A — Discovery, Domain Modeling & Core Documentation (`2989ca4`)
- **Status:** Completed (`2026-12-27`)
- **Assigned Work:** Execute `V.A.L.E.R.A. Forge` discovery (`grill-me` `Q1–Q17`), refine domain terminology (`grill-with-docs` / `domain-modeling` `D1–D6`), audit legacy reference exclusions, and establish canonical project documentation.
- **Implementation Results & Key Findings:**
  - Confirmed v1 product scope, audience priority (`HR/Recruiters` -> `Technical Specialists/Employers` -> `Potential Clients`), 6 public sections (`Home`, `Projects` + Details, `About` with Skills & Experience, `Education`, `CV`, `Contact`), view-only media policy with per-presentation `allowDownload`, single `Owner` account, single `Primary CV`, local `Contact Message` inbox, lightweight cookie-free analytics, and autonomous non-root Realme GT Neo 3 hosting.
  - Created [AGENTS.md](./AGENTS.md), [README.md](./README.md), [PROJECT_SPEC.md](./PROJECT_SPEC.md), [GLOSSARY.md](./GLOSSARY.md), [ADR 0001](./docs/adr/0001-realme-gt-neo-3-termux-primary-server.md), and [ADR 0002](./docs/adr/0002-view-only-media-and-native-browser-pdf.md).
  - Installed initial discovery/modeling skills (`grill-me`, `grilling`, `grill-with-docs`, `domain-modeling`) tracked in [skills-lock.json](./skills-lock.json).
- **Verification:** Owner-confirmed all decisions `Q1–Q17` and `D1–D6`; documentation cross-checked with zero legacy Toolkit scope leakage.
- **Related Commit:** `2989ca4` (`docs: record discovery specs, glossary, ADRs, and approved skills`).

### Prep B — Phone Inventory, Technical Selections (`S1–S5`), Skills & Safety Hook (`5ad9693`)
- **Status:** Completed (`2026-12-27`)
- **Assigned Work:** Complete read-only ADB inventory of the Realme GT Neo 3, finalize technology stack (`S1`), presentation format (`S2`), development-time Agent Skills (`S3`), lifecycle hook (`S4`), and MCP/plugin setup (`S5`).
- **Implementation Results & Key Findings:**
  - Recorded verified non-root Termux inventory in [PROJECT_SPEC.md](./PROJECT_SPEC.md) Section 2.2 (Node.js `24.22.3`, PostgreSQL `18.6-1`, Nginx `1.31.8`, Cloudflared `2026.11.0`, 175 GB free on `/data`, ~11.2 GiB RAM) without modifying the phone.
  - Confirmed **S1** (Node 24 + TS + Fastify 5 + Astro 7 `@astrojs/node` middleware + React 19 + PostgreSQL 18 + Drizzle ORM + Modern CSS/CSS Modules + GSAP 3), **S2** (PDF-only presentations in v1), **S3** (8 additional upstream dev-only skills: 5 `gsap-*`, `web-quality-audit`, `tdd`, `code-review`; 12 total), **S4** (`PreToolUse` `git-secret-guard.mjs` on `run_command`), and **S5** (Context7 MCP + native subagents; no extra third-party plugins).
- **Verification:** Safety hook test suite passed (`49/49`); upstream skill files verified unmodified with zero naming conflicts; phone left completely unmodified.
- **Related Commit & Docs:** `5ad9693` (`chore(prep): complete V.A.L.E.R.A. Forge prep (S1-S5, phone inventory, skills, hook)`), [.agents/hooks/README.md](./.agents/hooks/README.md).

### Task 1 — Application Foundation (Modular Monolith Tracer Bullet) (`fd423c2`)
- **Status:** Completed (`2026-12-27`)
- **Assigned Work:** Scaffold the pinned TypeScript single-process modular monolith combining Fastify 5, Zod environment validation, Pino + `pino-roll` rotating logging with secret redaction, `GET /api/health`, graceful shutdown, and Astro 7 SSR + React 19 island via official `@astrojs/node` middleware.
- **Implementation Results & Key Findings:**
  - Created `.gitignore`, `.env.example`, pinned `package.json`, `tsconfig.json`, `tsconfig.server.json`, `astro.config.mjs` (`output: "server"`, `@astrojs/node({ mode: "middleware" })`, `passthroughImageService()`, `vite.ssr.noExternal` isolating pure-JS bundle), and `vitest.config.ts`.
  - Implemented `src/server/` (`main.ts`, `app.ts`, `config/env.ts`, `logging/logger.ts`, `modules/health/routes.ts`) and `src/web/` (`BaseLayout.astro`, `tokens.css`, `global.css`, `ThemeToggle.tsx`, `index.astro`).
  - Verified clean separation of build-time `devDependencies` vs. pure-JS production `dependencies` (zero `sharp` or native ARM64 binaries required at runtime).
- **Tests & Verification:** `npm run typecheck`, `npm run build`, `npm test` (`tests/env.test.ts`, `tests/logger.test.ts`, `tests/app.test.ts`), and isolated `npm ci --omit=dev` production smoke test (`0` native `.node`/`.gyp` files, `0` prod vulnerabilities).
- **Related Commit & Docs:** `fd423c2` (`feat(core): scaffold Fastify 5 + Astro 7 SSR + React 19 modular monolith tracer bullet`), [README.md](./README.md).

### Task 2 — Database Foundation (PostgreSQL + Drizzle ORM & Initial Schema) (`a38cf1e`)
- **Status:** Completed (`2026-12-27`)
- **Assigned Work:** Implement the pure-JS PostgreSQL + Drizzle ORM database layer, define the initial canonical v1 domain schema and SQL migration, integrate connection pool lifecycle and health checks into Fastify, and verify constraints against the isolated local test database.
- **Implementation Results & Key Findings:**
  - Pinned production DB packages (`drizzle-orm@0.45.4`, `pg@8.23.1`) and dev-only migration tooling (`drizzle-kit@0.31.11`, `@types/pg@8.23.1`).
  - Added `DATABASE_URL` and pool settings to `src/server/config/env.ts` (required outside `NODE_ENV=test`), DB credential redaction to `src/server/logging/logger.ts`, and `database` status reporting to `GET /api/health`.
  - Implemented `src/server/db/` (`schema.ts`, `client.ts`, `migrate.ts`, `run-migrate.ts`, `index.ts`) and `drizzle.config.ts`; generated `drizzle/0000_initial_domain_schema.sql` (+ `drizzle/meta/`) containing all 4 canonical enums and 12 initial content/inbox domain tables with 6 foreign keys, 13 `CHECK` constraints, and 20 indexes.
  - Applied migration to `personal_portfolio_dev` without touching the legacy `portfolio_dev` database in the local `portfolio-dev-postgres` container.
- **Tests & Verification:** `npm run typecheck` (0 errors/warnings/hints), `npm run build`, `npm test` (`4/4` test files, `13/13` tests passing including `tests/db.integration.test.ts` against `personal_portfolio_test` verifying migration idempotency, constraints, cascades/`SET NULL`, singletons, and pool shutdown), and isolated `npm ci --omit=dev` + `npm run db:migrate:prod` + `node dist/server/main.js` (`98` prod packages, `0` vulnerabilities, `0` native `.node`/`.gyp` binaries).
- **Related Commit & Docs:** `a38cf1e` (`feat(db): add PostgreSQL + Drizzle ORM layer, initial domain schema, and integration tests`), [docs/DATABASE_MIGRATIONS.md](./docs/DATABASE_MIGRATIONS.md).

### Task 3 — Project Management Documentation, Database Documentation & Safe GitHub Integration
- **Status:** Completed (`2026-12-27`)
- **Objectives:**
  1. Establish living project trackers (`TASKS.md`, `FEATURES.md`, `BUGS.md`) and document ongoing maintenance rules in `AGENTS.md`.
  2. Author verified SQL migration documentation (`docs/DATABASE_MIGRATIONS.md`) and cross-check schema/migration/glossary/specification consistency.
  3. Inspect target GitHub repository (`https://github.com/Valeras17/personal-developer-portfolio.git`) read-only and configure `origin` safely without overwriting history or executing `git push`.
  4. Add capability-assessment workflow rules to `AGENTS.md`, record SEO & Search Visibility explicitly in project planning, and synchronize `README.md`, `PROJECT_SPEC.md`, `AGENTS.md`, and `docs/HANDOFF.md`.
- **Assigned Work:** Documentation authoring, schema consistency review, read-only remote inspection, safe `origin` configuration, link/build/test verification, and local checkpoint commit (strictly no `git push`, no phone modifications, no new application features).
- **Implementation Results & Findings:**
  - Read-only GitHub inspection (`git ls-remote --symref` + GitHub REST API) confirmed `Valeras17/personal-developer-portfolio` is a public, completely empty repository (`size: 0`, zero refs/commits/branches, empty-repo metadata `default_branch: "main"`). Configured `origin` safely without pushing or renaming local `master`.
  - Schema consistency review (`src/server/db/schema.ts`, `drizzle/0000_initial_domain_schema.sql`, `drizzle/meta/`, `GLOSSARY.md`, `PROJECT_SPEC.md`, `npx drizzle-kit check`) confirmed zero SQL/snapshot/domain mismatches; updated stale preparation-phase status wording in `PROJECT_SPEC.md` and documented non-blocking implementation reminders (explicit `updatedAt` maintenance, deferred auth/analytics tables, application-level MIME/cover enforcement).
  - Created [TASKS.md](./TASKS.md), [FEATURES.md](./FEATURES.md) (including dedicated Public SEO & Search Visibility section `F-SEO-01`–`F-SEO-08`), [BUGS.md](./BUGS.md), and [docs/DATABASE_MIGRATIONS.md](./docs/DATABASE_MIGRATIONS.md); synchronized [AGENTS.md](./AGENTS.md), [README.md](./README.md), [PROJECT_SPEC.md](./PROJECT_SPEC.md), and [docs/HANDOFF.md](./docs/HANDOFF.md).
- **Tests & Verification:**
  - Markdown relative link validation: `12` docs checked, `132/132` relative links valid (`0` broken).
  - Documentation secret scan: `0` credential/key matches.
  - `npx drizzle-kit check`: passed (`Everything's fine`).
  - `npm run typecheck`: passed (`tsc` + `astro check`: `5 files`, `0 errors`, `0 warnings`, `0 hints`).
  - `npm run build`: passed (`astro build` + `tsc -p tsconfig.server.json`).
  - `npm test`: passed (`4/4` test files, `13/13` tests).
  - `git ls-remote origin`: passed (exit `0`, empty remote confirmed).
- **Related Commit & Docs:** `2fce0af` (`docs(workflow): add project trackers, DB migration guide, and configure GitHub origin`; local branch subsequently renamed from `master` to `main`); [docs/DATABASE_MIGRATIONS.md](./docs/DATABASE_MIGRATIONS.md), [FEATURES.md](./FEATURES.md), [BUGS.md](./BUGS.md), [docs/HANDOFF.md](./docs/HANDOFF.md).
- **Next Steps:** Local branch renamed to `main` (ready for owner's manual first push when desired); proceed with **Task 4**.

### Task 4 — Owner Authentication, Sessions & Core Security Hardening
- **Status:** Completed (`2026-12-27`, independently reviewed & hardened)
- **Objectives:**
  1. Implement 4-role database model (`users`, `roles`, `user_roles`, `refresh_token_sessions`) with concurrency-safe single-`OWNER` enforcement via forward-only Drizzle migration `0001`.
  2. Implement Argon2id password hashing without native npm binaries, 15-minute strict HS256 access JWTs, 7-day opaque cookie-only refresh tokens with rotation, token-family tracking, concurrency-safe locking, and reuse-triggered family revocation.
  3. Expose `POST /api/auth/login`, `POST /api/auth/refresh`, `POST /api/auth/logout`, and `GET /api/auth/me` with explicit CSRF origin/Fetch Metadata validation, collision-safe bounded in-memory login rate limiting, `@fastify/helmet`, and `@fastify/cookie`.
  4. Implement deliberate `--bootstrap-owner` CLI with hidden TTY password input and zero automatic `OWNER` creation on startup, HTTP, or migrations.
  5. Complete independent security & standards review, fix all High/Medium/Low findings, verify end-to-end, and publish to `origin/main`.
- **Implementation Results & Security Review Fixes:**
  - Verified Node.js `>= 24.7.0` (`24.22.1` locally, OpenSSL `3.5.9`) built-in async `node:crypto.argon2` against RFC 9106 Section 5.3 + fixed KAT PHC vector (`0` native npm addons, `0` WASM); added startup `assertArgon2idSupported()` self-check and precomputed synthetic dummy hash; tightened `package.json` `engines.node` to `>=24.7.0 <25.0.0`.
  - Generated and applied migration [drizzle/0001_add_auth_and_sessions.sql](./drizzle/0001_add_auth_and_sessions.sql) to `personal_portfolio_dev` and `personal_portfolio_test`, adding partial unique indexes `user_roles_single_owner_uidx` and `refresh_token_sessions_one_active_per_family_uidx` plus static 4-role catalog rows (zero user accounts/passwords).
  - Hardened [src/server/db/migrate.ts](./src/server/db/migrate.ts) with PostgreSQL session advisory locking (`pg_advisory_lock`) and error-preserving `release(unlockErr)` cleanup.
  - Hardened `TRUST_PROXY` in [src/server/config/env.ts](./src/server/config/env.ts) (rejecting wildcard `"true"`, defaulting to `false`, recommending `"loopback"` behind local Nginx/`cloudflared`), upgraded [src/server/modules/auth/rate-limiter.ts](./src/server/modules/auth/rate-limiter.ts) to atomic TOCTOU-free `acquireAttempt()` + two-tier probe/protected bounded stores + global Argon2id concurrency cap + non-wiping IP count on `commitSuccess()`, hardened CSRF `rawHeaders` duplicate checks & `Sec-Fetch-Mode` allowlist, fixed `BUG-001` (URL query/fragment/userinfo redaction + `DrizzleQueryError` parameter stripping in [src/server/logging/logger.ts](./src/server/logging/logger.ts)), and prevented false `refresh_token_reuse_detected` alerts on logged-out/expired retries.
- **Tests & Verification:**
  - `npx drizzle-kit check`: passed (`Everything's fine`).
  - `npm run typecheck` (`tsc` + `astro check`): passed (`5 files: 0 errors, 0 warnings, 0 hints`).
  - `npm run build` (`astro build` + `tsc -p tsconfig.server.json`): passed.
  - `npm test` (`vitest run`): passed (`6/6` test files, `33/33` tests, including [tests/auth.unit.test.ts](./tests/auth.unit.test.ts) and real PostgreSQL [tests/auth.integration.test.ts](./tests/auth.integration.test.ts) + migration `0001` constraint rejections in [tests/db.integration.test.ts](./tests/db.integration.test.ts)).
  - Isolated production smoke test (`npm ci --omit=dev`): `0` native `.node`/`.gyp`/`.so`/`.dll`/`.dylib` files, `0` prod vulnerabilities, `npm run db:migrate:prod` passed, `node dist/server/main.js` (`NODE_ENV=production`, `TRUST_PROXY=loopback`) served `/api/health` (`200`), `/` (`200`), and `/api/auth/me` (`401`).
- **Related Docs:** [docs/SECURITY.md](./docs/SECURITY.md), [docs/DATABASE_MIGRATIONS.md](./docs/DATABASE_MIGRATIONS.md), [BUGS.md](./BUGS.md) (`BUG-001`).

---

## Current / In-Progress Task

*Transitioning to Task 5 Phase B–E (workflow enforcement, documentation refactoring, visitor activity backlog, and Git governance).*

---

## Planned Tasks (v1 Roadmap)

### Task 5 — Local Private Media Storage, Validation, Streaming & Viewing Policy
- **Status:** Planned
- **Objectives:** Implement local filesystem storage outside public static roots, magic-byte MIME validation (`file-type`), per-file and aggregate storage quotas, HTTP Range streaming for short `MP4`/`WebM` videos, inline PDF delivery (`Content-Disposition: inline`), and server-enforced `Publication Status` + per-presentation `allowDownload` controls (ADR 0002).
- **Requirements & Features:** `Q6`, `Q7`, `Q8`, `Q16`, `D2`, `D3`, `S2`, `ADR 0002`; `F-MED-01`–`F-MED-05`.
- **Dependencies:** Task 4 complete.

### Task 6 — Admin CMS API, React 19 Structured CMS UI & Contact Inbox
- **Status:** Planned
- **Objectives:** Build protected Admin CMS REST endpoints and structured React 19 Admin UI managing all 6 v1 sections (`Projects`, `Project Categories`, `Skills`, `Project Assets`, `Project Presentations`, `Experience Entries`, `Education Entries`, `Supporting Documents`, `Primary CV`, `Site Profile`), `Draft`/`Published` lifecycle, and the local `Contact Message` inbox (`New`/`Read`/`Replied`/`Archived`) + public contact form submission endpoint with honeypot and rate-limit anti-spam.
- **Requirements & Features:** `Q9`, `Q11`, `D1`–`D5`; `F-CMS-01`–`F-CMS-06`, `F-CNT-01`–`F-CNT-03`.
- **Dependencies:** Tasks 4 and 5 complete.

### Task 7 — Public SSR Portfolio Pages, Space-Inspired Design System & GSAP 3 Choreography
- **Status:** Planned
- **Objectives:** Implement all 6 public Astro 7 SSR sections (`Home`, `Projects` + `Project Details`, `About` w/ Skills & Experience, `Education` w/ Supporting PDFs, `CV` w/ native browser PDF & empty state, `Contact`) using externalized English UI copy dictionaries (non-blocking i18n readiness), cohesive space-inspired Light/Dark CSS-token theme, Mobile-First responsive layout, and selective GSAP 3 scroll/orbital/parallax choreography with full `prefers-reduced-motion` support.
- **Requirements & Features:** `Q4`, `Q5`, `Q7`, `Q8`, `Q13`, `Q14`; `F-PUB-01`–`F-PUB-06`, `F-VIS-01`–`F-VIS-04`.
- **Dependencies:** Tasks 5 and 6 complete (or read models ready).

### Task 8 — Public SEO, Search Visibility, Accessibility & Core Web Vitals Audit
- **Status:** Planned
- **Objectives:** Implement complete public SEO and search visibility layer (`sitemap.xml` excluding `Draft`/admin routes, `robots.txt`, canonical URLs from `PUBLIC_SITE_URL`, per-page titles/descriptions, Open Graph metadata, Schema.org JSON-LD structured data, `noindex` on admin/technical routes) and execute accessibility, SEO, and Core Web Vitals verification using the `web-quality-audit` skill.
- **Requirements & Features:** `Q8`, `Q13`, `Q14`; `F-SEO-01`–`F-SEO-08`.
- **Dependencies:** Task 7 complete.

### Task 9 — Lightweight Cookie-Free Built-In CMS Analytics
- **Status:** Planned
- **Objectives:** Add Drizzle migration and local analytics module tracking page views, project popularity, approximate unique visitors (cookie-free daily rotating salted hashes, zero raw IP storage), `Referer` traffic sources, and time-series trends with basic bot filtering, bounded daily rollup retention, and Admin CMS dashboard visualization.
- **Requirements & Features:** `Q12`; `F-ANL-01`–`F-ANL-03`.
- **Dependencies:** Tasks 6 and 7 complete.

---

## Blocked Tasks

### Task 10 — Autonomous Production Deployment & On-Device Verification (Realme GT Neo 3)
- **Status:** Blocked
- **Objectives:** Package deployment footprint (`dist/`, `drizzle/`, `package.json`, `package-lock.json`), prepare PC-independent Termux native startup/recovery scripts (`Node 24` + `PostgreSQL 18.6` + `Nginx` + existing `cloudflared` tunnel) and Linux portability docs, run `npm ci --omit=dev` and `npm run db:migrate:prod` on the Realme GT Neo 3, and verify end-to-end autonomous operation without incompatible native ARM64 binaries (`S1 #4`, `ADR 0001`).
- **Blockers:**
  1. Dependent on completion of v1 functional tasks (**Tasks 4–9**).
  2. Requires explicit separate owner approval before installing, configuring, starting, or modifying anything on the Realme GT Neo 3 ([PROJECT_SPEC.md](./PROJECT_SPEC.md) Section 2.2).
- **Requirements & Features:** `Q2.1–Q2.4`, `S1 #4 & #9`, `ADR 0001`; `F-OPS-01`–`F-OPS-04`.
