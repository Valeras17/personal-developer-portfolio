# Development Execution Plan — Personal Developer Portfolio

**Project Status:** `IN PROGRESS — PHASE 6 (ADMINISTRATION PANEL & MEDIA UI)`  
**Active Task:** `T6.4 — Implement Contact Messages inbox UI and isolated MongoDB Atlas Cloud Demo CRUD UI`

> Legend: `- [x] ~~Completed task~~` · `- [ ]` Pending task · Only one task is marked `[IN PROGRESS]` at a time.

---

## Phase 0 — Environment & Project Discovery

- [x] ~~T0.1 — Inspect Windows 10 toolchain, Git/GitHub auth, Docker, ADB, and Antigravity workspace~~
- [x] ~~T0.2 — Audit Antigravity MCP servers (`artemis`, `context7`), Skills, and Hooks support~~
- [x] ~~T0.3 — Inspect connected Realme GT Neo 3 (Android 14), Termux packages, PostgreSQL 18, Nginx, `portfolio.sh`, and Cloudflare Quick Tunnel~~
- [x] ~~T0.4 — Research official Skills repositories and verify dependency compatibility via npm registry and Context7~~
- [x] ~~T0.5 — Back up and clean obsolete Android/Termux apps, Harden PostgreSQL (`scram-sha-256`, `portfolio_app`, `portfolio_db`), investigate Phantom Process Killer, update `portfolio.sh` & Nginx~~
- [x] ~~T0.6 — Back up and clean obsolete tracked files from `Valeras17/personal-developer-portfolio` preserving Git history and reusable safety hooks~~

## Phase 1 — Product Specification

- [x] ~~T1.1 — Author approved MVP product requirements, user workflows, NFRs, security & SEO criteria in `docs/PROJECT_SPEC.md`~~
- [x] ~~T1.2 — Initialize AI-assisted engineering record (tools, audited Skills, Context7 lookups, conversation link slots) in `docs/AI_PROCESS.md`~~

## Phase 2 — Design Research & Visual Specification

- [x] ~~T2.1 — Apply `frontend-design`, `gemini-frontend-design`, and `web-design-guidelines` skills to define "Architectural Blueprint Light" visual direction, WCAG AA tokens, 3-size typography scale, breakpoints, and layouts in `docs/PROJECT_SPEC.md`~~

## Phase 3 — Architecture & Project Foundation

- [x] ~~T3.1 — Author `AGENTS.md`, `README.md`, `docs/ARCHITECTURE.md`, `docs/BUGS.md`, `docs/BACKLOG.md`, `docs/DEPLOYMENT.md`, and `docs/TASKS.md`~~
- [x] ~~T3.2 — Configure npm workspaces monorepo (`packages/shared`, `apps/api`, `apps/web`), TypeScript, ESLint, Prettier, Vitest, `.gitignore`, `.env.example`, and `docker-compose.yml`~~
- [x] ~~T3.3 — Scaffold minimal buildable `packages/shared`, `apps/api` (Express 5 + `/api/health`), `apps/web` (Next.js 16 standalone + design tokens), and `scripts/` templates~~
- [x] ~~T3.4 — Run foundation typecheck, lint, unit tests, and production builds; verify Docker PostgreSQL connectivity; commit and push Phase 1–3 milestone~~

## Phase 4 — Core Backend & Database

- [x] ~~T4.1 — Implement PostgreSQL Drizzle schema (`owner_users`, `owner_recovery_codes`, `sessions`, `site_profile`, `skills`, `projects`, `media_assets`, `contact_messages`) and initial SQL migration (verify against Docker PG 18)~~ _(Verified 2026-12-30: `0000_initial_schema.sql` applied cleanly & idempotently to Docker PG 18 on `127.0.0.1:5435`, 15/15 tests including 4 live PG 18 integration tests passed, lint/typecheck/format/build OK)_
- [x] ~~T4.2 — Implement Owner bootstrap CLI script, Argon2id password service, TOTP 2FA (`otplib`), and hashed single-use recovery codes with unit tests~~ _(Verified 2026-12-30: `PasswordService`, `SecretCipherService` AES-256-GCM, `TotpService` `otplib` v13, `RecoveryCodesService` atomic consumption, `bootstrapOwner` + CLI; 32/32 tests including live Docker PG 18 concurrency & rollback tests, format/lint/typecheck/build OK)_
- [x] ~~T4.3 — Implement PostgreSQL session auth, CSRF protection, rate limiting, and `/api/auth/*` endpoints with Supertest integration tests~~ _(Verified 2026-12-30: `SessionService`, `CsrfService`, `PreAuthTokenService`, `AuthService`, auth/CSRF/rate-limit middleware, `/api/auth/{login,verify-2fa,me,csrf,logout}`; 44/44 tests including live Docker PG 18 & Supertest auth/CSRF/concurrency/rate-limit suites, format/lint/typecheck/build OK)_
- [x] ~~T4.4 — Implement public & admin `content` (profile, about, skills, SEO settings) and `projects` CRUD API modules with Zod validation and integration tests~~ _(Verified 2026-12-30: `packages/shared` content/projects Zod schemas, `content` & `projects` API modules with draft isolation, batch media metadata projection without N+1, singleton profile upsert, Owner auth+CSRF; 50/50 tests including live Docker PG 18 Supertest suites, format/lint/typecheck/build OK)_
- [x] ~~T4.5 — Implement local `media` storage (magic-byte validation, safe filenames, upload/delete/order, CV upload) and `/media/:id` delivery with HTTP `Range` support + tests~~ _(Verified 2026-12-30: `LocalMediaStorageService`, 64-byte magic-byte validation, `multer` disk streaming, `/api/admin/media/{upload,cv,:id}`, active-CV deletion guard, `GET`/`HEAD /media/:id` with video HTTP `Range`/`If-Range`/`206`/`416` & disconnect cleanup; 58/58 tests including live Docker PG 18 integration tests, format/lint/typecheck/build OK)_
- [x] ~~T4.6 — Implement public `contact` submission and admin inbox CRUD API with rate limiting and integration tests~~ _(Verified 2026-12-30: `packages/shared` strict contact Zod schemas, `POST /api/contact` with `RATE_LIMIT_CONTACT_*` limiter + `Origin` guard + silent `website` honeypot, `/api/admin/contact` paginated inbox with `isRead` filtering, detail, read/unread toggle, delete behind Owner auth+CSRF; 61/61 tests including live Docker PG 18 Supertest suites, format/lint/typecheck/build OK)_
- [x] ~~T4.7 — Implement isolated MongoDB Atlas `cloud-demo` module (status + CRUD + graceful unavailable fallback) with unit/integration tests~~ _(Verified 2026-12-30: `MongoConnectionService` with lazy connect, deduped init, 4-state status `disabled|connecting|connected|unavailable`, `CloudDemoRepository`/`CloudDemoService` on fixed `portfolio_cloud_demo_entries`, Owner auth+CSRF `/api/admin/cloud-demo/{status,entries,:id}`, graceful `503` fallback & live recovery without restart; 69/69 tests passing + 1 optional live-Atlas test skipped without `TEST_MONGODB_URI`, compiled API boot verified without MongoDB creds, format/lint/typecheck/build OK)_

## Phase 5 — Frontend & Public Experience

- [x] ~~T5.1 — Implement shared visual design system (`Space Grotesk` + `IBM Plex Sans`, CSS tokens, responsive layout shell, accessible navigation header & footer)~~ _(Verified 2026-12-30: `tokens.css` Architectural Blueprint Light tokens, `globals.css` base/responsive/reduced-motion rules, `next/font/google` `Space Grotesk` + `IBM Plex Sans`, reusable `Container`/`SiteHeader`/`SiteFooter`/`SiteShell`, `(public)` App Router route group, accessible mobile menu with `aria-expanded` & Escape focus restoration, placeholder links for unimplemented Phase 5 routes; 77/77 tests including 11 `@portfolio/web` Vitest+RTL tests, format/lint/typecheck/build OK; live Chrome visual check deferred because host Chrome remote debugging was unavailable)_
- [x] ~~T5.2 — Implement SSR Home (`/`), About (`/about`), and Skills (`/skills`) pages wired to live API~~ _(Verified 2026-12-30: `public-api.ts` server-side fetcher with `INTERNAL_API_URL`, `cache: "no-store"`, React `cache()` dedupe & 5s timeout; `force-dynamic` SSR `/`, `/about`, `/skills` + `loading.tsx`/`error.tsx` + page metadata/canonicals; activated `/about` & `/skills` nav; live standalone Next.js + Express + Docker PG 18 SSR smoke test passed for both live API and API-down fallback; 85/85 tests including 19 `@portfolio/web` tests, format/lint/typecheck/build OK; live Chrome visual check deferred due to host `LIM-002`)_
- [x] ~~T5.3 — Implement Projects Gallery (`/projects`) with filter control and Project Detail (`/projects/[slug]`) with image gallery, HTML5 video player (Range seeking), and document links~~ _(Verified 2026-12-30: SSR `/projects` + interactive technology filter (`aria-pressed`, All/reset, query-param validation), SSR `/projects/[slug]` + `not-found.tsx` (true HTTP `404` on unknown/draft slug, `200` unavailable fallback on API outage), keyboard-accessible image gallery lightbox, native HTML5 `<video controls preload="metadata">` targeting `/media/:id` (Range `200`/`206`/`416` verified via live PG 18 media integration suite), public document links, `/projects` nav & Home Featured links activated; 90/90 tests including 24 `@portfolio/web` tests, live standalone SSR verified, format/lint/typecheck/build OK; browser visual check deferred due to host `LIM-002`)_
- [x] ~~T5.4 — Implement Contact (`/contact`) validated form and Resume/CV download page/link~~ _(Verified 2026-12-30: SSR `/contact` + accessible `ContactForm` using shared `contactSubmissionSchema`, same-origin `POST /api/contact` with duplicate-submit guard, `400` field error mapping, `429` rate-limit handling, network error preservation & accessible off-screen `website` honeypot; SSR `/cv` using `/api/profile` + `HEAD /media/:id` for real filename/size, `/media/:id?download=1` download & `noindex` when absent; activated `/contact` & `/cv` nav and updated Home CV CTA to `/cv`; 99/99 tests including 33 `@portfolio/web` tests, live standalone SSR & API smoke test passed, format/lint/typecheck/build OK; live browser check deferred due to host `LIM-002`)_
- [x] ~~T5.5 — Implement Technical SEO (`generateMetadata`, canonical URLs, Open Graph, JSON-LD Schema.org, dynamic `/sitemap.xml`, `/robots.txt`) and frontend component tests~~ _(Verified 2026-12-30: central `seo.ts` absolute canonical/OG/Twitter helpers from `PUBLIC_SITE_URL`, XSS-escaped `json-ld.ts` + `JsonLdScript` (`WebSite`, `Person`, `ProfilePage`, `CollectionPage`, `SoftwareSourceCode`/`CreativeWork`, `BreadcrumbList`), dynamic `sitemap.ts` (`/sitemap.xml` with published projects + conditional deliverable `/cv` + API-down static fallback), dynamic `robots.ts` (`/robots.txt` allowing `/` & `/media/`, disallowing `/admin` & `/api`), fixed `Container` ARIA attribute forwarding caught by new component tests; 110/110 tests including 44 `@portfolio/web` tests across 10 files, live standalone XML/JSON-LD/robots/404 smoke verified, format/lint/typecheck/build OK; browser visual check deferred due to host `LIM-002`)_

## Phase 6 — Administration Panel & Media UI

- [x] ~~T6.1 — Implement `/admin/login` (password -> TOTP / recovery code flow) and protected `/admin` workspace layout with CSRF-aware API client~~ _(Verified 2026-12-30: reusable `AdminApiClient` with `credentials: "include"`, in-memory CSRF acquisition/caching/single-retry on `403 CSRF_INVALID`, safe JSON/non-JSON/network handling & `401` session-expiration hooks; server-side `getServerAdminSession`/`requireServerAdminSession` forwarding request cookies to `GET /api/auth/me` with fail-closed redirects; two-step `/admin/login` supporting `identifier`+`password` -> TOTP or recovery code -> `/api/auth/me` confirmation; protected `/admin/(workspace)` layout + responsive `AdminWorkspaceShell` + CSRF-protected logout; 132/132 active tests passing including 66 `@portfolio/web` tests (22 new T6.1 tests across 4 files) and 61 live Docker PG 18 `@portfolio/api` tests + 1 optional Atlas skipped; 12-check live standalone Next.js + Express + PG 18 auth/CSRF/redirect smoke passed; format/lint/typecheck/build OK; live browser check deferred due to host `LIM-002`)_
- [x] ~~T6.2 — Implement Profile, About, SEO metadata, Skills, and CV management views in `/admin`~~ _(Verified 2026-12-31: live `/admin` `AdminDashboardView` powered by existing profile/projects/skills/contact summary APIs without exposing private message content; `/admin/profile` `AdminProfileSeoView` wired to `GET`/`PUT /api/admin/profile` (`upsertProfileSchema`), `GET`/`PATCH /api/admin/seo` (`updateSeoSchema`, read-only `PUBLIC_SITE_URL` canonical base, uploaded-image-only OG selector); `/admin/skills` `AdminSkillsView` (create, edit, reorder via `PUT /api/admin/skills/reorder`, delete with confirmation, `409` duplicate handling); `/admin/cv` `AdminCvView` (`POST /api/admin/media/cv` `FormData` upload, active assignment via `PATCH /api/admin/profile`, archived CV deletion); all routes guarded server-side via `requireServerAdminSession()` and using `AdminApiClient` CSRF + `401` handling; 141/141 active tests passing including 75 `@portfolio/web` tests (9 new T6.2 test cases across 3 new files + updated SSR route tests) and 61 live Docker PG 18 `@portfolio/api` tests + 1 optional Atlas skipped; 10-check live standalone Next.js + Express + PG 18 persistence & public SSR reflection smoke passed; format/lint/typecheck/build OK; live browser check deferred due to host `LIM-002`)_
- [x] ~~T6.3 — Implement Projects CRUD and Media Manager UI (image, short video, PDF uploads, alt text, reordering, preview, deletion)~~ _(Verified 2026-12-31: `/admin/projects` `AdminProjectsView` supporting draft/published filtering, create/edit/publish/feature/delete with confirmation, slug generator, `409 DUPLICATE_SLUG` handling, and integrated per-project media upload/attach/alt-text edit/reorder via `PUT /api/admin/projects/:id/media`/detach/delete; `/admin/media` `AdminMediaView` supporting JPG/PNG/WebP/MP4/WebM/PDF uploads via `POST /api/admin/media/upload` (`FormData` + CSRF), live image/`<video controls preload="metadata">`/PDF previews, kind & project filters, metadata editing, project-scoped reordering, and in-use protection for active CV/OG assets; activated `/admin/projects` & `/admin/media` nav and dashboard link; all routes server-guarded via `requireServerAdminSession()`; 145/145 active tests passing including 79 `@portfolio/web` tests (4 new T6.3 test cases across 2 new files + updated SSR guard tests) and 61 live Docker PG 18 `@portfolio/api` tests + 1 optional Atlas skipped; 9-check live standalone Next.js + Express + PG 18 draft-isolation/PNG+MP4+PDF upload/Range `206`/reorder/publish/SSR/delete smoke passed; format/lint/typecheck/build OK; live browser check deferred due to host `LIM-002`)_
- [ ] **[IN PROGRESS]** T6.4 — Implement Contact Messages inbox UI and isolated MongoDB Atlas Cloud Demo CRUD UI

## Phase 7 — Phone Production Environment (Realme GT Neo 3)

- [ ] T7.1 — Finalize Windows -> Termux build & deploy script (`scripts/deployment/deploy-to-phone.ps1`) preserving native Android ARM64 backend dependencies
- [ ] T7.2 — Deploy application to Realme GT Neo 3, apply Drizzle SQL migrations to `portfolio_db`, bootstrap Owner account + TOTP 2FA
- [ ] T7.3 — Verify `portfolio.sh` start/stop menu, dependency ordering, readiness checks, duplicate-start guard, and clean restart via ADB/Termux
- [ ] T7.4 — Verify end-to-end public access via Cloudflare Tunnel (SSR pages, API, admin login + 2FA, image/PDF/video Range playback, MongoDB Atlas live CRUD)

## Phase 8 — Comprehensive Testing & QA (5 Mandatory Categories)

- [ ] T8.1 — Run full functional test suite (unit, API integration, DB integration, Playwright E2E) and resolve any issues in `docs/BUGS.md`
- [ ] T8.2 — Execute Lighthouse / Chrome DevTools audits across **Performance**, **Accessibility**, **Best Practices**, and **SEO**; fix defects and re-verify
- [ ] T8.3 — Execute **Agentic Browsing** QA (AI browser agent navigating public flows) and **ARTEMIS** real-device mobile verification on Realme GT Neo 3
- [ ] T8.4 — Produce complete evidence-backed `docs/QA_REPORT.md`

## Phase 9 — Deployment Verification & Demonstration

- [ ] T9.1 — Verify live Cloudflare deployment stability and capture annotated desktop + mobile screenshots
- [ ] T9.2 — Record / prepare course demonstration video walkthrough covering public site, admin panel, 2FA, local media/video playback, PostgreSQL, MongoDB Atlas demo, and Termux server control

## Phase 10 — GitHub Finalization & Course Submission

- [ ] T10.1 — Final repository cleanup, complete `README.md` local installation/run guide, verify fresh-clone local execution
- [ ] T10.2 — Complete `docs/AI_PROCESS.md` (insert shareable specification & development conversation links) and verify Product DoD + Assignment DoD
- [ ] T10.3 — Push final verified milestone to `Valeras17/personal-developer-portfolio`, set status to `MVP COMPLETE / READY FOR SUBMISSION`, and stop
