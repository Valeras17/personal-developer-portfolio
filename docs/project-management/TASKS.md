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
- [x] **Task 5 — Security Review, V.A.L.E.R.A. Forge Workflow Enforcement & Documentation Refactoring** (`6e49f23`, `4a4b0a9`, pushed to `origin/main`)
  - [x] Phase A: Independent Task 4 security & standards review, Argon2id verification, defect fixes, commit (`6e49f23`), and push to `origin/main`
  - [x] Phase B: Mandatory 6-step capability-first workflow & platform taxonomy in `AGENTS.md`
  - [x] Phase C: Documentation tree restructuring (`docs/{database,security,operations,project-management}/`), deduplication, and visual checkbox tracker
  - [x] Phase D: Future Visitor Activity & Security Logging backlog entry in `FEATURES.md`
  - [x] Phase E: Updated Git commit-and-push governance policy & safety hook alignment
  - [x] Phase F: Full verification (`156/156` links, `AGENTS.md` `15.7 KB < 24 KB`, `drizzle-kit check`, `typecheck`, `build`, `33/33` tests), commit (`4a4b0a9`), and push to `origin/main`
- [x] **Task 6 — Local Private Media Storage, Validation, Streaming & Viewing Policy** (`ac650a7`, pushed to `origin/main`)
  - [x] Capability-first discovery & pinned pure-JS media dependencies (`@fastify/multipart@10.1.10`, `file-type@22.4.0`, `range-parser@2.0.0`, `content-disposition@3.1.0`)
  - [x] Private local storage outside public roots (`MEDIA_STORAGE_DIR`), strict UUID `storageKey`, symlink protection, streaming `.part` cleanup, upload concurrency cap, and advisory-locked aggregate storage quotas
  - [x] Multi-layer magic-byte & anti-spoofing validation, SVG/active-PDF blocking, and lossless pure-JS JPEG/PNG/WebP EXIF/metadata stripping
  - [x] Public view-only/Range streaming routes (`/api/media/*`) enforcing parent `Publication Status` & `Project Presentation` `allowDownload`, plus admin upload/delete/draft-preview routes (`/api/admin/media/*`)
  - [x] Comprehensive unit + real PostgreSQL integration tests (`47/47` passing), isolated `npm ci --omit=dev` smoke test (`0` native binaries, `0` prod vulnerabilities), and canonical doc updates
- [x] **Task 7 — Admin CMS Backend API, React 19 Structured UI & Contact Inbox** (`ccfaf61` + RBAC alignment correction — see `git log`)
  - [x] Authoritative v1 4-role permission matrix (`OWNER`, `ADMIN`, `EDITOR`, `VIEWER`) in `src/server/modules/auth/permissions.ts` aligned across CMS, Media, and Contact Inbox (including `OWNER`/`ADMIN`-only `profile:write` for `Site Profile` and `cv:write` for `Primary CV`)
  - [x] Complete Admin CMS backend API (`/api/admin/*`) covering Projects, Categories, Skills, Experience, Education, Site Profile, Primary CV metadata, and Overview (`0` new migrations needed)
  - [x] Advisory-locked cascading post-commit media file cleanup on `Project` and `Education Entry` deletion
  - [x] Public anti-spam `POST /api/contact` (Zod validation, silent honeypot, bounded non-evicting `ContactRateLimiter`) and protected Admin Contact Inbox (`/api/admin/messages*`)
  - [x] React 19 structured Admin CMS workspace (`/admin`, `noindex, nofollow`, `private, no-store`, in-memory JWT refresh, authenticated Blob URL media previews, Light/Dark space tokens)
  - [x] Full verification (`drizzle-kit check`, `typecheck` `0` errors/warnings/hints, `build`, `10/10` Vitest suites / `56/56` tests, isolated `npm ci --omit=dev` smoke test with `0` native binaries & `0` vulnerabilities)
- [ ] **Task 8 — Public SSR Portfolio Pages, Space-Inspired Design System & GSAP 3 Choreography** *(Next Planned Functional Task)*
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

### Task 5 — Security Review, V.A.L.E.R.A. Forge Workflow Enforcement & Documentation Refactoring (`6e49f23`, `4a4b0a9`)
- **Completed & Published:** `2026-12-28` (Task 4 commit `6e49f23` + Phase B–E commit `4a4b0a9` pushed to `origin/main`)
- **Summary:** Completed independent two-axis security & standards review of Task 4 (fixing 3 High, 5 Medium, and 6 Low findings and publishing `6e49f23`), enforced the persistent 6-step Capability-First Discovery Workflow & customization taxonomy in [AGENTS.md](../../AGENTS.md) (`15.7 KB` < 24 KB Antigravity rule cap), reorganized supporting docs cleanly into `docs/{database,security,operations,project-management}/` with zero duplication or empty directories, redesigned `TASKS.md` with visual checkboxes, added the future Visitor Activity & Security Logging backlog (`F-OBS-01`–`F-OBS-03`) in [FEATURES.md](./FEATURES.md), and updated Git commit-and-push governance across `AGENTS.md` and `.agents/hooks/git-secret-guard.mjs`.
- **Verification:** `156/156` relative Markdown links valid (`0` broken), `0` secrets, `0` empty docs dirs, `12` discoverable skills, safety hook verified (`4` allowed / `14` destructive denied), `drizzle-kit check`, `typecheck` (`0` errors/warnings/hints), `build`, `6/6` suites (`33/33` tests).

### Task 6 — Local Private Media Storage, Validation, Streaming & Viewing Policy (`ac650a7`)
- **Completed & Published:** `2026-12-28` (pushed to `origin/main` as `ac650a7df0ae853da30a28691e711aa25673df14`)
- **Summary:** Executed mandatory 6-step capability-first discovery, pinned 4 pure-JS dependencies (`@fastify/multipart@10.1.10`, `file-type@22.4.0`, `range-parser@2.0.0`, `content-disposition@3.1.0`), and implemented [src/server/modules/media/](../../src/server/modules/media/) without requiring new DB migrations (reusing `drizzle/0000` media tables). Enforced private filesystem storage outside web/Astro roots (`MEDIA_STORAGE_DIR`), strict UUID `storageKey` containment, `lstat`/`realpath` symlink rejection, streaming byte-limited `.part` staging with guaranteed partial-file cleanup, per-process upload concurrency cap, advisory-locked aggregate storage quotas, multi-layer magic-byte/extension/MIME anti-spoofing validation, SVG/HTML/active-PDF (`/JavaScript`, `/JS`, `/Launch`, `#XX`-escaped) rejection, lossless pure-JS JPEG/PNG/WebP EXIF/XMP/IPTC/comment/trailing-byte stripping, transactional DB/FS upload/replace/delete consistency, RFC 9110 HTTP `Range` (`206`/`416`/`HEAD`) video streaming, strict `ADR 0002` view-only & `allowDownload` enforcement, `Draft` `404` isolation, admin media endpoints, and storage-path log redaction.
- **Verification:** `drizzle-kit check` (`Everything's fine`), `typecheck` (`0` errors/warnings/hints), `build`, `8/8` Vitest suites (`47/47` tests), isolated `npm ci --omit=dev` production smoke test (`116` packages, `0` native binaries, `0` vulnerabilities), Markdown link check, and secret scan. Live Android/Termux on-device verification remains deferred to Task 11.

### Task 7 — Admin CMS Backend API, React 19 Structured UI & Contact Inbox (`ccfaf61`)
- **Completed & Published:** `2026-12-28` (`ccfaf61` + RBAC alignment follow-up commit pushed to `origin/main`)
- **Summary:** Executed mandatory capability-first discovery (reusing existing PostgreSQL/Drizzle schema, Fastify 5 auth/media modules, Astro 7 + React 19 islands; `0` new production npm packages added). Implemented authoritative v1 4-role RBAC ([permissions.ts](../../src/server/modules/auth/permissions.ts): `OWNER`/`ADMIN` full access, `EDITOR` create/edit collection content & manage project/education media without publish/unpublish, delete, `Site Profile` edits, or `Primary CV` changes, `VIEWER` read-only) across `/api/admin/*` CMS, media, and inbox routes; structured CMS API ([src/server/modules/cms/](../../src/server/modules/cms/)) with strict URL/date/slug validation and advisory-locked post-commit media cleanup on `Project` and `Education Entry` deletion; public anti-spam `POST /api/contact` (Zod validation, silent `website` honeypot, bounded non-evicting `ContactRateLimiter`) and Admin Contact Inbox ([src/server/modules/contact/](../../src/server/modules/contact/)); and structured React 19 Admin CMS workspace at `/admin` ([admin.astro](../../src/web/pages/admin.astro), [src/web/components/admin/](../../src/web/components/admin/)) with `noindex, nofollow`, `private, no-store`, in-memory JWT + cookie refresh, and authenticated Blob URL media previews. No user-management UI added (deferred to v2+).
- **Verification:** `drizzle-kit check` (`Everything's fine`), `typecheck` (`0` errors, `0` warnings, `0` hints across 14 files), `build`, `10/10` Vitest suites (`56/56` tests including 4-role RBAC, cascading disk media cleanup, honeypot, rate limiting, and `/admin` SSR headers), isolated `npm ci --omit=dev` production smoke test (`116` pure-JS packages, `0` native binaries, `0` vulnerabilities, live `/admin` `200`/`noindex`, `/api/admin/overview` `401`, `/api/contact` honeypot `202`), Markdown link check, and secret scan. Live Android/Termux verification remains deferred to Task 11.

---

## Active Task

*No task currently in progress — ready to start **Task 8 — Public SSR Portfolio Pages, Space-Inspired Design System & GSAP 3 Choreography** once instructed by the owner.*

---

## Planned & Blocked Roadmap

- **Task 8 — Public SSR Portfolio Pages, Space-Inspired Design System & GSAP 3 Choreography** (`F-PUB-01`–`F-PUB-06`, `F-VIS-01`–`F-VIS-04`): All 6 public English SSR sections, externalized UI copy dictionaries (v2+ i18n readiness), Light/Dark CSS tokens, Mobile-First layout, selective GSAP 3 plugins, and `prefers-reduced-motion`.
- **Task 9 — Public SEO, Search Visibility, Accessibility & Core Web Vitals Audit** (`F-SEO-01`–`F-SEO-08`): Dynamic `sitemap.xml`, `robots.txt`, canonical URLs, per-page metadata, Schema.org JSON-LD, Open Graph, strict nonce CSP, and `web-quality-audit` verification.
- **Task 10 — Built-In Cookie-Free Analytics, Structured Activity & Security Audit Logging** (`F-ANL-01`–`F-ANL-03`, `F-OBS-01`–`F-OBS-03`): Separate HTTP access logging, security/admin audit logging, and privacy-safe cookie-free visitor analytics with retention bounds and privacy review.
- **Task 11 — Autonomous Production Deployment & On-Device Verification (Realme GT Neo 3)** *(Blocked)* (`F-OPS-01`–`F-OPS-03`, `ADR 0001`): Blocked on completion of Tasks 6–10 and explicit separate owner approval before touching the phone; includes mandatory live on-device verification of Termux Node `24.22.3` (`node:crypto.argon2`/OpenSSL) + PostgreSQL `18.6` + PC-independent restart recovery.
