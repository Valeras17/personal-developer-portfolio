# Development Execution Plan — Personal Developer Portfolio

**Project Status:** `IN PROGRESS — PHASE 8 COMPLETE; PHASE 9 NEXT (T9.1 NOT STARTED)`  
**Active Task:** `None — Phase 8 complete (T9.1 not started)`

> **Checkbox Legend:**
>
> - `- [x]` Completed and verified task.
> - `- [ ]` Incomplete or in-progress task (only one task is marked `[IN PROGRESS]` at a time).
>
> **Execution Policy:** Follow `AGENTS.md` (including Section 4 Skills discovery, evaluation, and reporting and Context7 documentation lookups) on every specialized task. Record significant Skills and Context7 outcomes in `docs/AI_PROCESS.md`.

## Table of Contents

- [Phase 0 — Environment & Project Discovery](#phase-0--environment--project-discovery)
- [Phase 1 — Product Specification](#phase-1--product-specification)
- [Phase 2 — Design Research & Visual Specification](#phase-2--design-research--visual-specification)
- [Phase 3 — Architecture & Project Foundation](#phase-3--architecture--project-foundation)
- [Phase 4 — Core Backend & Database](#phase-4--core-backend--database)
- [Phase 5 — Frontend & Public Experience](#phase-5--frontend--public-experience)
- [Phase 6 — Administration Panel & Media UI](#phase-6--administration-panel--media-ui)
- [Phase 7 — Phone Production Environment (Realme GT Neo 3)](#phase-7--phone-production-environment-realme-gt-neo-3)
- [Phase 8 — Comprehensive Testing & QA (5 Mandatory Categories)](#phase-8--comprehensive-testing--qa-5-mandatory-categories)
- [Phase 9 — Deployment Verification & Demonstration](#phase-9--deployment-verification--demonstration)
- [Phase 10 — GitHub Finalization & Course Submission](#phase-10--github-finalization--course-submission)

---

## Phase 0 — Environment & Project Discovery

- [x] **T0.1** — Inspect Windows 10 toolchain, Git/GitHub auth, Docker, ADB, and Antigravity workspace.
- [x] **T0.2** — Audit Antigravity MCP servers (`artemis`, `context7`), Skills, and Hooks support.
- [x] **T0.3** — Inspect connected Realme GT Neo 3 (Android 14), Termux packages, PostgreSQL 18, Nginx, `portfolio.sh`, and Cloudflare Quick Tunnel.
- [x] **T0.4** — Research official Skills repositories and verify dependency compatibility via npm registry and Context7.
- [x] **T0.5** — Back up and clean obsolete Android/Termux apps, harden PostgreSQL (`scram-sha-256`, `portfolio_app`, `portfolio_db`), investigate Phantom Process Killer, and update `portfolio.sh` & Nginx.
- [x] **T0.6** — Back up and clean obsolete tracked files from `Valeras17/personal-developer-portfolio`, preserving Git history and reusable safety hooks.

---

## Phase 1 — Product Specification

- [x] **T1.1** — Author approved MVP product requirements, user workflows, NFRs, and security & SEO criteria in `docs/PROJECT_SPEC.md`.
- [x] **T1.2** — Initialize AI-assisted engineering record (tools, audited Skills, Context7 lookups, conversation link slots) in `docs/AI_PROCESS.md`.

---

## Phase 2 — Design Research & Visual Specification

- [x] **T2.1** — Apply `frontend-design`, `gemini-frontend-design`, and `web-design-guidelines` skills to define the "Architectural Blueprint Light" visual direction, WCAG AA tokens, 3-size typography scale, breakpoints, and layouts in `docs/PROJECT_SPEC.md`.

---

## Phase 3 — Architecture & Project Foundation

- [x] **T3.1** — Author `AGENTS.md`, `README.md`, `docs/ARCHITECTURE.md`, `docs/BUGS.md`, `docs/BACKLOG.md`, `docs/DEPLOYMENT.md`, and `docs/TASKS.md`.
- [x] **T3.2** — Configure npm workspaces monorepo (`packages/shared`, `apps/api`, `apps/web`), TypeScript, ESLint, Prettier, Vitest, `.gitignore`, `.env.example`, and `docker-compose.yml`.
- [x] **T3.3** — Scaffold minimal buildable `packages/shared`, `apps/api` (Express 5 + `/api/health`), `apps/web` (Next.js 16 standalone + design tokens), and `scripts/` templates.
- [x] **T3.4** — Run foundation typecheck, lint, unit tests, and production builds; verify Docker PostgreSQL connectivity; commit and push Phase 1–3 milestone.

---

## Phase 4 — Core Backend & Database

- [x] **T4.1 — PostgreSQL Drizzle schema and initial SQL migration**

  Implement `owner_users`, `owner_recovery_codes`, `sessions`, `site_profile`, `skills`, `projects`, `media_assets`, and `contact_messages`, plus the initial SQL migration verified against Docker PG 18.

  - **Verified (2026-12-30):** `0000_initial_schema.sql` applied cleanly and idempotently to Docker PG 18 on `127.0.0.1:5435`.
  - **Checks:** `15/15` tests passed (including 4 live PG 18 integration tests); lint, typecheck, format, and build OK.

- [x] **T4.2 — Owner bootstrap CLI, Argon2id, TOTP 2FA, and recovery codes**

  Implement the Owner bootstrap CLI script, Argon2id password service, TOTP 2FA (`otplib`), and hashed single-use recovery codes with unit tests.

  - **Verified (2026-12-30):** Implemented `PasswordService`, `SecretCipherService` (AES-256-GCM), `TotpService` (`otplib` v13), `RecoveryCodesService` (atomic consumption), `bootstrapOwner`, and CLI.
  - **Checks:** `32/32` tests passed (including live Docker PG 18 concurrency and rollback tests); format, lint, typecheck, and build OK.

- [x] **T4.3 — PostgreSQL session auth, CSRF protection, rate limiting, and `/api/auth/*`**

  Implement session auth endpoints with Supertest integration tests.

  - **Verified (2026-12-30):** Implemented `SessionService`, `CsrfService`, `PreAuthTokenService`, `AuthService`, auth/CSRF/rate-limit middleware, and `/api/auth/{login,verify-2fa,me,csrf,logout}`.
  - **Checks:** `44/44` tests passed (including live Docker PG 18 and Supertest auth/CSRF/concurrency/rate-limit suites); format, lint, typecheck, and build OK.

- [x] **T4.4 — Content and projects CRUD API modules**

  Implement public and admin `content` (profile, about, skills, SEO settings) and `projects` CRUD API modules with Zod validation and integration tests.

  - **Verified (2026-12-30):** Added `packages/shared` content/projects Zod schemas and `content`/`projects` API modules with draft isolation, batch media metadata projection without N+1, singleton profile upsert, and Owner auth + CSRF.
  - **Checks:** `50/50` tests passed (including live Docker PG 18 Supertest suites); format, lint, typecheck, and build OK.

- [x] **T4.5 — Local media storage and HTTP `Range` delivery**

  Implement local `media` storage (magic-byte validation, safe filenames, upload/delete/order, CV upload) and `/media/:id` delivery with HTTP `Range` support and tests.

  - **Verified (2026-12-30):** Implemented `LocalMediaStorageService`, 64-byte magic-byte validation, `multer` disk streaming, `/api/admin/media/{upload,cv,:id}`, active-CV deletion guard, and `GET`/`HEAD /media/:id` with video HTTP `Range`/`If-Range`/`206`/`416` and disconnect cleanup.
  - **Checks:** `58/58` tests passed (including live Docker PG 18 integration tests); format, lint, typecheck, and build OK.

- [x] **T4.6 — Public contact submission and admin inbox CRUD API**

  Implement rate-limited contact submission and admin inbox management with integration tests.

  - **Verified (2026-12-30):** Added `packages/shared` strict contact Zod schemas, `POST /api/contact` with `RATE_LIMIT_CONTACT_*` limiter + `Origin` guard + silent `website` honeypot, and `/api/admin/contact` paginated inbox with `isRead` filtering, detail view, read/unread toggle, and delete behind Owner auth + CSRF.
  - **Checks:** `61/61` tests passed (including live Docker PG 18 Supertest suites); format, lint, typecheck, and build OK.

- [x] **T4.7 — Isolated MongoDB Atlas `cloud-demo` module**

  Implement status, CRUD, and graceful unavailable fallback with unit and integration tests.

  - **Verified (2026-12-30):** Implemented `MongoConnectionService` (lazy connect, deduped init, 4-state status `disabled|connecting|connected|unavailable`), `CloudDemoRepository`, and `CloudDemoService` on fixed `portfolio_cloud_demo_entries`, Owner auth + CSRF `/api/admin/cloud-demo/{status,entries,:id}`, graceful `503` fallback, and live recovery without restart.
  - **Checks:** `69/69` tests passed (+ 1 optional live-Atlas test skipped without `TEST_MONGODB_URI`); compiled API boot verified without MongoDB credentials; format, lint, typecheck, and build OK.

---

## Phase 5 — Frontend & Public Experience

- [x] **T5.1 — Shared visual design system and layout shell**

  Implement `Space Grotesk` + `IBM Plex Sans`, CSS tokens, responsive layout shell, and accessible navigation header & footer.

  - **Verified (2026-12-30):** Added `tokens.css` (Architectural Blueprint Light tokens), `globals.css` base/responsive/reduced-motion rules, `next/font/google` fonts, reusable `Container`/`SiteHeader`/`SiteFooter`/`SiteShell`, `(public)` App Router route group, accessible mobile menu (`aria-expanded`, Escape focus restoration), and placeholder links for pending Phase 5 routes.
  - **Checks:** `77/77` tests passed (including 11 `@portfolio/web` Vitest + RTL tests); format, lint, typecheck, and build OK. Live Chrome visual check deferred due to host `LIM-002`.

- [x] **T5.2 — SSR Home (`/`), About (`/about`), and Skills (`/skills`) pages**

  Wire pages to the live API.

  - **Verified (2026-12-30):** Implemented `public-api.ts` server-side fetcher (`INTERNAL_API_URL`, `cache: "no-store"`, React `cache()` dedupe, 5s timeout), `force-dynamic` SSR `/`, `/about`, and `/skills` with `loading.tsx`/`error.tsx`, page metadata/canonicals, and activated `/about` & `/skills` navigation.
  - **Checks:** Live standalone Next.js + Express + Docker PG 18 SSR smoke test passed for both live API and API-down fallback; `85/85` tests passed (including 19 `@portfolio/web` tests); format, lint, typecheck, and build OK. Live Chrome visual check deferred due to host `LIM-002`.

- [x] **T5.3 — Projects Gallery (`/projects`) and Project Detail (`/projects/[slug]`)**

  Implement filter control, image gallery, HTML5 video player with `Range` seeking, and document links.

  - **Verified (2026-12-30):** Implemented SSR `/projects` with interactive technology filter (`aria-pressed`, All/reset, query-param validation), SSR `/projects/[slug]` with `not-found.tsx` (true HTTP `404` on unknown/draft slug; `200` unavailable fallback on API outage), keyboard-accessible image gallery lightbox, native HTML5 `<video controls preload="metadata">` targeting `/media/:id` (`Range` `200`/`206`/`416` verified via live PG 18 media integration suite), public document links, and activated `/projects` nav & Home Featured links.
  - **Checks:** `90/90` tests passed (including 24 `@portfolio/web` tests); live standalone SSR verified; format, lint, typecheck, and build OK. Browser visual check deferred due to host `LIM-002`.

- [x] **T5.4 — Contact (`/contact`) form and Resume/CV (`/cv`) page**

  Implement validated contact form and CV download/view page.

  - **Verified (2026-12-30; `/cv` updated 2027-01-01):** Implemented SSR `/contact` with accessible `ContactForm` (`contactSubmissionSchema`, same-origin `POST /api/contact`, duplicate-submit guard, `400` field error mapping, `429` rate-limit handling, network error preservation, off-screen `website` honeypot). Implemented SSR `/cv` using `/api/profile` + `HEAD /media/:id` for real filename/size, updated 2027-01-01 to embed the active PDF directly via responsive `<iframe src="/media/:id#view=FitH">` with inline PDF `object-src 'self'` CSP, preserving empty state & `noindex` when absent. Activated `/contact` & `/cv` nav and updated Home CV CTA to `/cv`.
  - **Historical note:** The initial 2027-01-01 inline-only `/cv` update had no separate download/open links; `BUG-004` subsequently added `Download PDF` and `Open in new tab` controls (see `T8.1`).
  - **Checks:** `156/156` active tests (including 83 `@portfolio/web` and 68 `@portfolio/api` tests); live deployed `/cv` SSR + external HTTPS PDF delivery verified on Realme GT Neo 3; user visual verification of `/cv` PASSED 2027-01-01; format, lint, typecheck, and build OK.

- [x] **T5.5 — Technical SEO and frontend component tests**

  Implement `generateMetadata`, canonical URLs, Open Graph, JSON-LD Schema.org, dynamic `/sitemap.xml`, and `/robots.txt`.

  - **Verified (2026-12-30):** Built central `seo.ts` absolute canonical/OG/Twitter helpers from `PUBLIC_SITE_URL`, XSS-escaped `json-ld.ts` + `JsonLdScript` (`WebSite`, `Person`, `ProfilePage`, `CollectionPage`, `SoftwareSourceCode`/`CreativeWork`, `BreadcrumbList`), dynamic `sitemap.ts` (`/sitemap.xml` with published projects, conditional deliverable `/cv`, and API-down static fallback), and dynamic `robots.ts` (`/robots.txt` allowing `/` & `/media/`, disallowing `/admin` & `/api`). Fixed `Container` ARIA attribute forwarding caught by new component tests.
  - **Checks:** `110/110` tests passed (including 44 `@portfolio/web` tests across 10 files); live standalone XML/JSON-LD/robots/404 smoke verified; format, lint, typecheck, and build OK. Browser visual check deferred due to host `LIM-002`.

---

## Phase 6 — Administration Panel & Media UI

- [x] **T6.1 — `/admin/login` and protected `/admin` workspace layout**

  Implement password -> TOTP / recovery code login flow and CSRF-aware API client.

  - **Verified (2026-12-30):** Implemented reusable `AdminApiClient` (`credentials: "include"`, in-memory CSRF acquisition/caching/single-retry on `403 CSRF_INVALID`, safe JSON/non-JSON/network handling, `401` session-expiration hooks), server-side `getServerAdminSession`/`requireServerAdminSession` forwarding request cookies to `GET /api/auth/me` with fail-closed redirects, two-step `/admin/login` (`identifier`+`password` -> TOTP or recovery code -> `/api/auth/me` confirmation), and protected `/admin/(workspace)` layout with responsive `AdminWorkspaceShell` + CSRF-protected logout.
  - **Checks:** `132/132` active tests passed (66 `@portfolio/web` incl. 22 new T6.1 tests across 4 files; 61 live Docker PG 18 `@portfolio/api` + 1 optional Atlas skipped); 12-check live standalone auth/CSRF/redirect smoke passed; format, lint, typecheck, and build OK. Live browser check deferred due to host `LIM-002`.

- [x] **T6.2 — Profile, About, SEO metadata, Skills, and CV views in `/admin`**

  Implement core portfolio content management views.

  - **Verified (2026-12-31):** Implemented live `/admin` `AdminDashboardView` (summary counts without exposing private message content), `/admin/profile` `AdminProfileSeoView` (`GET`/`PUT /api/admin/profile`, `GET`/`PATCH /api/admin/seo`, read-only `PUBLIC_SITE_URL` canonical base, uploaded-image-only OG selector), `/admin/skills` `AdminSkillsView` (create, edit, reorder via `PUT /api/admin/skills/reorder`, delete with confirmation, `409` duplicate handling), and `/admin/cv` `AdminCvView` (`POST /api/admin/media/cv` `FormData` upload, active assignment via `PATCH /api/admin/profile`, archived CV deletion). All routes guarded server-side via `requireServerAdminSession()` using `AdminApiClient` CSRF + `401` handling.
  - **Checks:** `141/141` active tests passed (75 `@portfolio/web` incl. 9 new T6.2 cases across 3 new files + updated SSR route tests; 61 live Docker PG 18 `@portfolio/api` + 1 optional Atlas skipped); 10-check live standalone persistence & public SSR reflection smoke passed; format, lint, typecheck, and build OK. Live browser check deferred due to host `LIM-002`.

- [x] **T6.3 — Projects CRUD and Media Manager UI**

  Implement image, short video, and PDF uploads, alt text editing, reordering, preview, and deletion.

  - **Verified (2026-12-31):** Implemented `/admin/projects` `AdminProjectsView` (draft/published filtering, create/edit/publish/feature/delete with confirmation, slug generator, `409 DUPLICATE_SLUG` handling, integrated per-project media upload/attach/alt-text edit/reorder via `PUT /api/admin/projects/:id/media`/detach/delete) and `/admin/media` `AdminMediaView` (JPG/PNG/WebP/MP4/WebM/PDF uploads via `POST /api/admin/media/upload`, live image/`<video controls preload="metadata">`/PDF previews, kind & project filters, metadata editing, project-scoped reordering, in-use protection for active CV/OG assets). Activated `/admin/projects` & `/admin/media` nav and dashboard link; all routes server-guarded via `requireServerAdminSession()`.
  - **Checks:** `145/145` active tests passed (79 `@portfolio/web` incl. 4 new T6.3 cases across 2 new files + updated SSR guard tests; 61 live Docker PG 18 `@portfolio/api` + 1 optional Atlas skipped); 9-check live standalone draft-isolation/PNG+MP4+PDF upload/`Range 206`/reorder/publish/SSR/delete smoke passed; format, lint, typecheck, and build OK. Live browser check deferred due to host `LIM-002`.

- [x] **T6.4 — Contact Messages inbox UI and isolated MongoDB Atlas Cloud Demo CRUD UI**

  Complete remaining Phase 6 administrative workspace views.

  - **Verified (2026-12-31):** Implemented `/admin/messages` `AdminMessagesView` (All/Unread/Read filtering, pagination, XSS-safe detail pane, read/unread toggle via `PATCH /api/admin/contact/:id` + CSRF, inline-confirmed delete) and `/admin/cloud-demo` `AdminCloudDemoView` (live 4-state MongoDB Atlas connection badge, graceful `disabled`/`unavailable` fallback with live `Check connection` recovery and zero PostgreSQL writes, full CSRF-protected CRUD + category filter + pagination when connected). Activated `/admin/messages` & `/admin/cloud-demo` nav (all 8 admin workspace routes now live) and Dashboard inbox link; all routes server-guarded via `requireServerAdminSession()`.
  - **Checks:** `149/149` active tests passed (83 `@portfolio/web` incl. 4 new T6.4 cases across 2 new files + updated SSR guard tests; 61 live Docker PG 18 `@portfolio/api` + 1 optional live-Atlas skipped without `TEST_MONGODB_URI`); 8-check live standalone contact inbox & Atlas-disabled isolation smoke passed; format, lint, typecheck, and build OK. Live browser check deferred due to host `LIM-002`. Phase 6 complete.

---

## Phase 7 — Phone Production Environment (Realme GT Neo 3)

- [x] **T7.1 — Windows-to-Termux build & deploy script (`scripts/deployment/deploy-to-phone.ps1`)**

  Preserve native Android ARM64 backend dependencies while stripping Windows binaries.

  - **Verified (2026-12-31):** Implemented PowerShell 5.1+ `scripts/deployment/deploy-to-phone.ps1` with fail-fast ADB device validation, Windows monorepo build, two-stage `manifests/` + `runtime-artifacts/` layout, Windows `sharp`/`@img`/`@next/swc-*` stripping + zero-native-binary/zero-secret staging gate, `--format=gnutar` archive (`3.59 MB`), binary-safe ADB transfer + SHA-256 verification, native Android ARM64 backend `node_modules` preservation/install via `npm ci --omit=dev --workspace=@portfolio/api --workspace=@portfolio/shared`, atomic artifact swap preserving `~/portfolio/config/.env` and `~/portfolio/data/media`, and post-deploy ARM64 `@node-rs/argon2` + module checks.
  - **Checks:** Full `-DryRun` live read-only preflight on Realme GT Neo 3 `RCFU5L7D6LNF6LKB`, real `3.59 MB` archive ADB transfer + SHA-256 + Termux GNU `tar 1.35` zero-warning check, local two-stage `npm ci` + pure-JS Next.js standalone HTTP `200` smoke test without `sharp`/`@img`, and negative guard checks. Phone production `~/portfolio/app` left untouched for `T7.2`.

- [x] **T7.2 — Production deploy, Drizzle SQL migrations, and Owner bootstrap + TOTP 2FA**

  Deploy application to Realme GT Neo 3, apply migrations to `portfolio_db`, and bootstrap Owner account.

  - **Verified (2026-12-31):** Deployed pure-JS build to `~/portfolio/app` via `deploy-to-phone.ps1`, verified native Android ARM64 `npm ci` + `@node-rs/argon2-android-arm64` live Argon2id `hash`/`verify` + repeat-deploy `PRESERVE_NATIVE_ARM64`. Generated CSPRNG `SESSION_SECRET`/`CSRF_SECRET`/`TOTP_ENCRYPTION_KEY` + `TRUST_PROXY_HOPS=2` directly on phone in `~/portfolio/config/.env` (`chmod 600`) and verified compiled `loadConfig()`/`SecretCipherService`. Applied idempotent `0000_initial_schema.sql` on PostgreSQL 18.6 `portfolio_db` (`migration_count=1`, all 8 tables + 2 enums owned by non-superuser `portfolio_app`). Completed interactive Termux TTY Owner bootstrap and atomic in-place 2FA rotation (`owner:reset-2fa:prod`).
  - **Checks:** Read-only `BEGIN TRANSACTION READ ONLY` PostgreSQL 18.6 metadata audit on `127.0.0.1:5432`: accepting connections, exactly 1 Owner (`portfolio_admin`), `totp_enabled=true`, encrypted TOTP secret non-null, 10/10 recovery codes unused matching rotation timestamp `2026-12-31 14:28:55.501+02`, and 0 active sessions. `155/155` active tests passed across 39 files (incl. live Docker PG 18 `auth-bootstrap.integration.test.ts` 7/7 and `owner-two-factor-reset.test.ts` 3/3 + 1 optional Atlas skipped without `TEST_MONGODB_URI`); typecheck, lint, and format OK.

- [x] **T7.3 — Verify `portfolio.sh` lifecycle, ordering, guards, and restart**

  Verify start/stop menu, dependency ordering, readiness checks, duplicate-start guard, and clean restart via ADB/Termux.

  - **Verified (2026-12-31):** Hardened `scripts/deployment/portfolio.sh` and synced to `~/portfolio.sh` (`bash -n` OK, `chmod 755`, SHA-256 matched) to fix live-discovered defects: isolated per-service subshell env so `next-server` and `cloudflared` inherit zero backend secrets (`DATABASE_URL`, `SESSION_SECRET`, `CSRF_SECRET`, `TOTP_ENCRYPTION_KEY`, `MONGODB_URI`), added exclusive `flock` concurrency lock (`~/.portfolio_run/controller.lock`) with daemon FD `9>&-` cleanup, controller-owned PID command verification (`node`/`next-server`/`cloudflared`) + `SIGTERM` drain before `stop_postgres`, fail-fast early-exit & timeout cleanup, Nginx end-to-end proxy readiness (`/api/health` + `/`), `$TUNNEL_TOKEN` env passing for future Named Tunnels, and stopped-tunnel URL clearing.
  - **Checks:** 15 live checks on Realme GT Neo 3 via ADB/Termux: interactive `portfolio menu` (invalid option -> exit `1`, empty Enter -> exit `0`, Option `1` forward-ordered start `PG -> API -> Web -> Nginx -> Tunnel`, Option `2` reverse-ordered stop with zero leftover processes), local HTTP `200` probes (`:4000`, `:3000`, `:8081`), zero secret leaks in `/proc/<pid>/environ`, sequential duplicate-start guard (all 5 `ALREADY RUNNING` with identical PIDs), concurrent `flock` duplicate-start guard (`exit 1`), `portfolio restart` (all 5 fresh PIDs, zero duplicates), idempotent repeat stop, stale PID cleanup, cross-session persistence, `deploy-to-phone.ps1` status-parser compatibility, unchanged `~/portfolio/config/.env` (`chmod 600`), and intact `portfolio_db` Owner/2FA metadata. Format, lint, and typecheck OK.

- [x] **T7.4 — End-to-end public access verification via Cloudflare Tunnel**

  Verify SSR pages, API, admin login + 2FA, image/PDF/video `Range` playback, and MongoDB Atlas live CRUD.

  - **Verified (2027-01-01):** Tested on Realme GT Neo 3 via public Cloudflare Quick Tunnel `https://sold-catalog-rapid-layers.trycloudflare.com`:
    - **Public SSR & SEO:** `/`, `/about`, `/skills`, `/projects`, `/projects/test`, `/contact`, `/cv` returned `200`; unknown slug returned `404`; `/robots.txt` & `/sitemap.xml` returned `200`. _(Note: `PUBLIC_SITE_URL=http://127.0.0.1:8081` emitted loopback canonical/sitemap URLs under Quick Tunnel at that time; subsequently resolved in `BUG-005` / Stage 8C.)_
    - **Public API & Auth Boundary:** `/api/{health,profile,projects,projects/test,skills}` returned `200`; `POST /api/contact` `Origin`/Zod returned `400`; Helmet/HSTS headers verified; unauthenticated `/admin/*` returned `307` and `/api/auth/me` & `/api/admin/*` returned `401`.
    - **Owner Admin & Media:** Live Owner login + TOTP 2FA over HTTPS (Profile & Default SEO saved & verified on `/` and `/about`). CV PDF upload after `BUG-001` fix + public inline PDF delivery (`/media/49885ab3-...`, `65528 B`, `%PDF-1.4`) + user visual verification of embedded `/cv` PASSED. Published project `test` SSR & external HTTPS media delivery PASSED (image `b9d1a33b-...` `200` `image/jpeg` `5,404,302 B`; video `65017308-...` `36,896,327 B` `video/mp4` initial `Range: bytes=0-1023` -> `206`, mid-file seek `Range: bytes=18448160-18450207` -> `206` both SHA-256 bit-exact with phone file, unsatisfiable `Range: bytes=999999999-` -> `416`; unassigned `project_id IS NULL` media isolated with `404`).
    - **MongoDB Atlas Live CRUD:** Configured `MONGODB_URI` in phone `.env` (`chmod 600`); verified end-to-end via `/admin/cloud-demo` with CSRF (`Connected`, `POST 201` Create -> Reload -> Category Filter/Clear -> `PATCH 200` Update -> Reload -> `DELETE 200` temp entry `6b37dd89afa1743e706d2b6c` -> Reload confirmed removed with `0` console errors and existing entry untouched). Public `/api/health` confirmed `mongodbAtlas: "connected"`; PostgreSQL `portfolio_db` row counts & `max_updated` (`2027-01-01 18:57:19.6+02`) confirmed 100% unchanged. Phase 7 complete.

---

## Phase 8 — Comprehensive Testing & QA (5 Mandatory Categories)

- [x] **T8.1 — Full functional test suite (unit, API, DB, Playwright E2E) and `BUG-002..005` fixes**

  Run full regression suites and resolve defects discovered before browser/mobile audits.

  - **Verified (2027-01-01, Stage 8A + 8B):** Fixed `BUG-002` (orphan media cleanup + `MEDIA_IN_USE` on project delete), `BUG-003` (server-side `media.kind` validation in `ContentService`), `BUG-004` (`/cv` Download PDF + Open in new tab controls), and `BUG-005` (runtime `metadataBase` + `PUBLIC_SITE_URL_FILE` propagation without trusting `Host` headers).
  - **Checks:** `165/165` executed tests passed (`@portfolio/shared` `5/5`, `@portfolio/web` `85/85`, `@portfolio/api` `70/70` + 1 optional Atlas skipped on live Docker PG 18 `portfolio_test`, Playwright E2E `5/5` incl. real PNG/MP4/PDF upload, orphan cleanup, HTTP `206` Range, `/cv` download, responsive `1440×900`/`390×844`, and 10 screenshots). Deploy bundle hygiene gate confirmed `0` Playwright/native binaries. Saved `Unit_Test_Cycle_001`, `Unit_Test_Cycle_002`, and `QA_Cycle_001_Functional_And_E2E.xlsx` preserving template SHA-256 and all formulas/DVs/CF. Phone redeploy completed in Stage 8C.

- [x] **T8.2 — Lighthouse / Chrome DevTools audits across 4 mandatory categories**

  Audit **Performance**, **Accessibility**, **Best Practices**, and **SEO**; fix defects and re-verify.

  - **Verified (2027-01-02, Stages 8C–8E):** Completed baseline (Stage 8C live), local compiled post-fix (Stage 8D), and final live Realme GT Neo 3 (Stage 8E) Lighthouse `13.9.1` audits across `/`, `/projects`, `/projects/test`, `/cv`, and `/contact` (`Desktop` & `Mobile`).
  - **Final Live Results (Stage 8E):** **Best Practices `100`** on all `10/10` runs (`BUG-006` fixed), **Accessibility `100`** on all `10/10` runs (`27/27` text & `3/3` border pairs pass `check_contrast.py`), `unsized-images = 1`, `meta-description = 1` (`/cv` live SEO `54 -> 66`, matching `/` & `/contact`; local compiled SEO **`100`** w/o `LIM-003`), `cumulativeLayoutShiftMainFrame = 0.000` (Desktop `/cv` `P 89 -> 96`, Mobile `93 -> 100`), local compiled **`100/100/100/100`** on `7/8` runs. Live `/projects` Mobile LCP (`28.0–28.1 s`) reflects the uncompressed `5.4 MB` test photo over Quick Tunnel (local Mobile LCP `0.9 s`). Raw reports saved under `.local-data/qa-lighthouse/stage-{8c,8d,8e}/`.

- [x] **T8.3 — Agentic Browsing QA and ARTEMIS real-device mobile verification**

  Execute AI browser agent walkthrough over public flows and real-device verification on Realme GT Neo 3.

  - **Verified (2027-01-02):** Agentic Browsing walkthrough completed via Playwright Chromium `ariaSnapshot` across all `7` public routes (`0` console/page/network errors, screenshots & `agentic-report.json` in `.local-data/qa-screenshots/stage-8c-agentic/`; surfaced `/about` CTA inconsistency fixed in `BUG-010`). Real-device Android 14 Chrome verification completed on unlocked **Realme GT Neo 3 (`RCFU5L7D6LNF6LKB`)**: ARTEMIS Pro (`394fdb44-9c43-48f0-aa16-cb3a15aad261`) verified flows 1–4 (`/`, Menu drawer, `/about`, `/skills`, `/projects` filter), and after ARTEMIS Flash (`a6e61f77-98cb-428f-9662-b47e9abc1535`) hit the Gemini API free-tier daily quota (`20 req/day`), ADB/UIAutomator2 completed flows 5–7 (`/projects/test` gallery/lightbox/video playback, `/cv` PDF iframe fallback + Download/Open buttons, `/contact` empty validation + sticky-header clearance). All `12` screenshots visually inspected in `.local-data/qa-screenshots/stage-8e-artemis/`; `0` mobile defects.

- [x] **T8.4 — Produce complete evidence-backed `docs/QA_REPORT.md` and Phase 8 sign-off artifacts**

  - **Verified (2027-01-02):** Executed final regression suite (`169/169` executed automated tests, `0` regressions; `docs/qa/unit-tests/Unit_Test_Cycle_003_Phase8_SignOff.md`), created `docs/qa/reports/QA_Cycle_002_Phase8_Final_SignOff.xlsx` from untouched template (SHA-256 `C1D12FC260223F2FA1E7BEE3955A9AA1228BD26484A72499CB753785AF688715`, `31/31` formulas identical, `100%` valid dropdowns, `CONDITIONAL GO` pending Phases 9–10), and authored official course submission `docs/QA_REPORT.md` covering Functional QA, all 5 mandatory graded categories, and real-device mobile QA with all 10 required fields per category. Phase 8 complete.

---

## Phase 9 — Deployment Verification & Demonstration

- [ ] **T9.1** — Verify live Cloudflare deployment stability and capture annotated desktop + mobile screenshots.
- [ ] **T9.2** — Record / prepare course demonstration video walkthrough covering public site, admin panel, 2FA, local media/video playback, PostgreSQL, MongoDB Atlas demo, and Termux server control.

---

## Phase 10 — GitHub Finalization & Course Submission

- [ ] **T10.1** — Final repository cleanup, complete `README.md` local installation/run guide, and verify fresh-clone local execution.
- [ ] **T10.2** — Complete `docs/AI_PROCESS.md` (insert shareable specification & development conversation links) and verify Product DoD + Assignment DoD.
- [ ] **T10.3** — Push final verified milestone to `Valeras17/personal-developer-portfolio`, set status to `MVP COMPLETE / READY FOR SUBMISSION`, and stop.
