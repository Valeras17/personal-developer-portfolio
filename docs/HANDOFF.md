# Session Handoff — Personal Developer Portfolio (V.A.L.E.R.A. Forge)

> **Updated:** 2026-12-27 (Post-Task 3 Baseline)  
> **Purpose:** Condensed cross-session context transfer summary without losing architectural decisions, local Git history, environment facts, or task boundaries.  
> **Note:** Always verify live files, [TASKS.md](../TASKS.md), and `git status` at the start of any new session.

---

## 1. Project Location & Purpose

- **Workspace Path (Windows Dev Machine):** `C:\dev\personal-developer-portfolio`
- **Project Purpose:** A visually immersive, space-inspired personal Full Stack Developer Portfolio with a self-contained Admin Dashboard / CMS, governed by [V.A.L.E.R.A. Forge.md](../V.A.L.E.R.A.%20Forge.md).
- **Target Audience Priorities (Q4 — Confirmed):**
  1. **Priority A — HR & Recruiters:** Fast evaluation of skills, education, projects, and CV.
  2. **Priority B — Technical Specialists & Employers:** Project architecture, code quality, technical decisions, and working demonstrations.
  3. **Secondary C — Potential Clients:** Capabilities overview and easy contact.
- **Legacy Reference Boundary:** [Developer Portfolio- promt (2).md](../Developer%20Portfolio-%20promt%20%282%29.md) is non-binding historical reference material only. All legacy instructions regarding the old Universal AI Development Toolkit are permanently excluded.

---

## 2. Current Git State & Repository History

- **Active Local Branch:** `master`
- **Remote Configured:** `origin` -> `https://github.com/Valeras17/personal-developer-portfolio.git` (read-only inspection during Task 3 confirmed the remote GitHub repository is public and completely empty: `size: 0`, zero commits/refs/branches; empty-repo GitHub metadata lists `default_branch: "main"`).
- **Push Policy:** **Never execute `git push` without explicit user authorization.** Before the owner's first manual push, the owner may either push `master` directly (`git push -u origin master`) or rename locally to `main` (`git branch -M main` then `git push -u origin main`).
- **Local Commit History (through Task 2, plus Task 3 checkpoint):**
  1. *(Task 3 checkpoint — check `git log --oneline -5`)* — Project management trackers (`TASKS.md`, `FEATURES.md`, `BUGS.md`), `docs/DATABASE_MIGRATIONS.md`, synchronized canonical docs, and safe `origin` configuration.
  2. `a38cf1e` (`2026-12-27`) — `feat(db): add PostgreSQL + Drizzle ORM layer, initial domain schema, and integration tests` *(Task 2)*
  3. `fd423c2` (`2026-12-27`) — `feat(core): scaffold Fastify 5 + Astro 7 SSR + React 19 modular monolith tracer bullet` *(Task 1)*
  4. `5ad9693` (`2026-12-27`) — `chore(prep): complete V.A.L.E.R.A. Forge prep (S1-S5, phone inventory, skills, hook)` *(Prep Stage 8–15)*
  5. `2989ca4` (`2026-12-27`) — `docs: record discovery specs, glossary, ADRs, and approved skills` *(Prep Stages 1–7)*
- **Untracked / Gitignored Files Policy:**
  - Pre-existing untracked user files (intentionally never staged): `Developer Portfolio- promt (2).md`, `V.A.L.E.R.A. Forge.md`.
  - Local gitignored runtime/build files present on disk: `.env`, `node_modules/`, `dist/`, `.astro/`.

---

## 3. Completed Work vs. Pending Work

### COMPLETED & VERIFIED

1. **V.A.L.E.R.A. Forge Preparation (`2989ca4`, `5ad9693`):**
   - Full `grill-me` discovery (**Q1–Q17**) and `grill-with-docs` / `domain-modeling` refinement (**D1–D6**).
   - Core documentation created and synchronized: `AGENTS.md`, `README.md`, `PROJECT_SPEC.md`, `GLOSSARY.md`, `docs/adr/0001-realme-gt-neo-3-termux-primary-server.md`, `docs/adr/0002-view-only-media-and-native-browser-pdf.md`.
   - Read-only ADB inventory of the Realme GT Neo 3 recorded in `PROJECT_SPEC.md` Section 2.2 (phone has not been modified since).
   - Technical selections **S1–S5** approved; 12 local Agent Skills installed; `PreToolUse` Git/secret safety hook implemented and tested (49/49 passing).
2. **Task 1 — Modular Monolith Tracer Bullet (`fd423c2`):**
   - Strict `.gitignore` (preserving `.env.example`), `.env.example`, pinned `package.json`, `tsconfig.json`, `tsconfig.server.json`, `astro.config.mjs`, `vitest.config.ts`.
   - Single-process Fastify 5 server (`src/server/`) with Zod env validation (`env.ts`), Pino + `pino-roll` local rotating logging with secret redaction (`logger.ts`), `GET /api/health`, graceful `SIGINT`/`SIGTERM` shutdown, and official `@astrojs/node` middleware mounting compiled Astro 7 SSR + React 19 island (`ThemeToggle`) + CSS Modules + Light/Dark CSS tokens (`src/web/`).
   - Verified `typecheck`, `build`, Vitest, and isolated `npm ci --omit=dev` production smoke test (`0` native `.node`/`.gyp` files, `0` prod vulnerabilities).
3. **Task 2 — Database Layer & Initial Domain Schema (`a38cf1e`):**
   - Pinned pure-JS production DB deps (`drizzle-orm@0.45.4`, `pg@8.23.1`) and dev-only migration tooling (`drizzle-kit@0.31.11`, `@types/pg@8.23.1`).
   - Added `DATABASE_URL` & pool validation to `src/server/config/env.ts` (required outside `NODE_ENV=test`) and DB URL secret redaction in `src/server/logging/logger.ts`.
   - Implemented `src/server/db/` (`schema.ts`, `client.ts`, `migrate.ts`, `run-migrate.ts`, `index.ts`) and `drizzle.config.ts`, integrated into Fastify's `onClose` lifecycle (`app.db`, `app.dbClient`) and `/api/health` (`database: "connected" | "disabled" | "error"`).
   - Defined all **4 canonical enums** (`publication_status`, `project_asset_kind`, `education_entry_type`, `message_status`) and **12 domain tables** (`project_categories`, `skills`, `projects`, `project_skills`, `project_assets`, `project_presentations`, `experience_entries`, `education_entries`, `supporting_documents`, `primary_cv`, `site_profile`, `contact_messages`) with Drizzle relations, FKs, cascade/`SET NULL` rules, indexes, and SQL `CHECK` constraints.
   - Generated initial version-controlled SQL migration: `drizzle/0000_initial_domain_schema.sql` (+ `drizzle/meta/`).
   - Applied migration to `personal_portfolio_dev` (idempotent across repeat runs) and verified all constraints/lifecycle against `personal_portfolio_test` (`4/4` test files, `13/13` tests passing; `npm run typecheck` 0 errors/warnings/hints; `npm run build` passing; isolated `npm ci --omit=dev` + `npm run db:migrate:prod` + `node dist/server/main.js` passing with `98` prod packages, `0` vulnerabilities, `0` native `.node`/`.gyp` binaries).

4. **Task 3 — Project Management Docs, Database Migration Guide & Safe GitHub Integration:**
   - Created living trackers [TASKS.md](../TASKS.md), [FEATURES.md](../FEATURES.md) (including dedicated Public SEO & Search Visibility requirements `F-SEO-01`–`F-SEO-08`), and [BUGS.md](../BUGS.md).
   - Created [docs/DATABASE_MIGRATIONS.md](./DATABASE_MIGRATIONS.md) documenting Drizzle ORM vs. Drizzle Kit separation, migration generation/review/dev/prod commands, `drizzle.__drizzle_migrations` inspection, local `pg_dump`/`pg_restore` backups, and safe schema evolution.
   - Completed full schema consistency audit (`src/server/db/schema.ts` ↔ `drizzle/0000_initial_domain_schema.sql` ↔ `drizzle/meta/` ↔ `GLOSSARY.md` ↔ `PROJECT_SPEC.md`, verified with `npx drizzle-kit check`).
   - Verified remote GitHub repo `Valeras17/personal-developer-portfolio` is empty and safely configured `origin` without pushing.
   - Synchronized [AGENTS.md](../AGENTS.md) (tracker maintenance + 6-category capability assessment + SEO discipline), [README.md](../README.md), [PROJECT_SPEC.md](../PROJECT_SPEC.md), and `docs/HANDOFF.md`.

### PENDING (NOT YET STARTED — SEE `TASKS.md` FOR FULL ROADMAP)

- **Task 4 (Immediate Next Task):** Owner authentication & session management (`Owner` single account, `node:crypto` `scrypt`, HTTP-only cookies, CSRF, brute-force rate limiting, security headers, Drizzle migration `0001_...`).
- **Tasks 5–10:** Local private media storage & streaming (`Task 5`), Admin CMS API & React 19 UI + Contact Inbox (`Task 6`), Public SSR pages & space-inspired GSAP 3 choreography (`Task 7`), Public SEO/accessibility/Core Web Vitals audit (`Task 8`), lightweight cookie-free built-in analytics (`Task 9`), and autonomous on-device production deployment & verification on Realme GT Neo 3 (`Task 10`, blocked until Tasks 4–9 complete and owner approves touching the phone).

---

## 4. Architecture, Tech Stack & Key Approved Decisions

Do **not** reopen or re-debate these confirmed decisions unless a concrete technical incompatibility is proven:

- **Core Architecture (Q15, S1):** Single-process TypeScript modular monolith on Node.js `24` LTS (`>=24.0.0 <25.0.0`), ESM, strict TypeScript (`6.0.3`). No microservices; no unnecessary repository abstraction layer.
- **Pinned Production `dependencies` (`0` native binaries, `0` prod vulnerabilities):**
  - `fastify@5.12.10`, `@fastify/middie@9.4.1`, `@fastify/static@11.0.0`
  - `drizzle-orm@0.45.4`, `pg@8.23.1`
  - `pino@10.4.0`, `pino-roll@4.0.0`
  - `zod@4.6.7`
  - `react@19.3.1`, `react-dom@19.3.1`
- **Pinned Build/Dev `devDependencies` (Windows PC Only):**
  - `astro@7.5.3`, `@astrojs/node@11.2.2` (`mode: "middleware"`), `@astrojs/react@7.1.11`, `@astrojs/check@0.9.12`
  - `drizzle-kit@0.31.11`, `@types/pg@8.23.1`
  - `typescript@6.0.3`, `@types/node@24.19.5`, `@types/react@19.3.4`, `@types/react-dom@19.3.0`, `vitest@5.1.2`, `tsx@4.23.16`
- **Astro Build Configuration (`astro.config.mjs`):** Uses `output: "server"`, official `@astrojs/node({ mode: "middleware" })`, `passthroughImageService()` (no native `sharp` binary on Termux), and `vite.ssr.noExternal: /^(?!react(?:-dom)?(?:\/|$))/` so `dist/web/server/` imports only `react`, `react-dom`, and `node:*` built-ins under `npm ci --omit=dev`.
- **Styling & Visual Direction (Q13, S1):** Modern CSS, CSS Modules, and CSS-variable design tokens (no mandatory Tailwind CSS v4). One cohesive, space-inspired interactive identity (`Light`/`Dark`, Mobile-First, GSAP 3 selected plugins only under Webflow free license, strict `prefers-reduced-motion` and Core Web Vitals guardrails).
- **v1 Functional Scope Summary (Q5–Q16, D1–D6, S2):**
  - Exactly **6 public sections**: `Home`, `Projects` (+ `Project Details`), `About` (with `Skills` & `Experience`), `Education`, `CV`, `Contact`. (`Publications / Blog` excluded from v1.)
  - **English only** publicly in v1 with non-blocking i18n extensibility (Q14).
  - **Single `Owner` account** in v1 (no `Editor`/RBAC UI in v1; Q10).
  - **Single `Primary CV` PDF** in v1 (no multi-CV catalog; clean empty state if none uploaded; Q7, Q8, D2).
  - **PDF-only `Project Presentation` in v1** (S2): no `Reveal.js`, Markdown/HTML presentations, iframe interactive rendering, custom PDF viewer, or server-side conversion.
  - **View-Only Media & Server-Enforced `allowDownload` (Q6, Q8, Q16, D3, ADR 0002):** Standard browser PDF viewing; no download UI for `Primary CV`, `Supporting Documents`, or `Project Assets`; `Project Presentation` (`0..N` per `Project`) has individual `allowDownload` (default `false`) enforced on both client and server controlling download of the original PDF.
  - **Domain Rules (D1–D5):** Universal `Education Entry` (`degree` | `course` | `certification` | `award`) with `0..N` `Supporting Documents`; `Publication Status` (`draft` | `published`) strictly on `Project`, `Education Entry`, `Experience Entry` (nested materials inherit parent status; `Draft` hidden from catalogs/sitemap and returns `404`; singletons update directly); `Project` has `0..1` `Project Category` (`SET NULL`) and `0..N` `Skills` (M:N); `Contact Message` uses local CMS inbox (`new` | `read` | `replied` | `archived`, manual `replied`, built-in anti-spam, no external SMTP/CAPTCHA); lightweight cookie-free built-in analytics in v1 (Q12); local rotating logs without secrets and no external backup/monitoring services in v1 (Q2.4).

---

## 5. Existing Documentation & Repository Structure

### Canonical Documentation & Living Trackers
- [TASKS.md](../TASKS.md) — Master living project task and progress tracker.
- [FEATURES.md](../FEATURES.md) — Living feature backlog (confirmed v1 features including SEO & Search Visibility, deferred v2+ items, and unapproved proposals).
- [BUGS.md](../BUGS.md) — Living defect and regression tracker.
- [AGENTS.md](../AGENTS.md) — AI agent operating rules, tracker maintenance rules, capability assessment rules, Git/hook rules, and modular boundaries.
- [README.md](../README.md) — Project overview, pinned stack, dev/migration/test commands, production deployment footprint, and documentation directory.
- [PROJECT_SPEC.md](../PROJECT_SPEC.md) — Single source of truth for confirmed decisions **Q1–Q17**, **D1–D6**, **S1–S5**, read-only Realme GT Neo 3 inventory (Section 2.2), legacy disposition, and confirmed v1 success criteria.
- [GLOSSARY.md](../GLOSSARY.md) — Canonical domain vocabulary (`Owner`, `Publication Status`, `Project`, `Project Category`, `Skill`, `Project Asset`, `Project Presentation`, `Experience Entry`, `Education Entry`, `Education Entry Type`, `Supporting Document`, `Primary CV`, `Contact Message`, `Message Status`).
- [docs/DATABASE_MIGRATIONS.md](./DATABASE_MIGRATIONS.md) — Complete PostgreSQL + Drizzle ORM migration, review, backup/recovery, and schema evolution guide.
- [docs/adr/0001-realme-gt-neo-3-termux-primary-server.md](./adr/0001-realme-gt-neo-3-termux-primary-server.md) — Autonomous non-root Realme GT Neo 3 primary server + Cloudflare Tunnel + Linux portability.
- [docs/adr/0002-view-only-media-and-native-browser-pdf.md](./adr/0002-view-only-media-and-native-browser-pdf.md) — View-only media, standard browser PDF display, and server-enforced `allowDownload`.
- [.agents/hooks/README.md](../.agents/hooks/README.md) — Documentation for the development-time `git-secret-guard` hook.

### Current Codebase Tree
```text
.agents/
├── hooks.json                          # PreToolUse safety hook config (run_command only)
├── hooks/                              # git-secret-guard.mjs + README.md
└── skills/                             # 12 original upstream Agent Skills (dev-only)
docs/
├── DATABASE_MIGRATIONS.md              # PostgreSQL + Drizzle ORM migration & recovery guide
├── HANDOFF.md                          # Cross-session handoff summary
└── adr/                                # ADR 0001 and ADR 0002
drizzle/
├── 0000_initial_domain_schema.sql      # Initial 12-table, 4-enum PostgreSQL migration
└── meta/                               # Drizzle snapshot & migration journal
src/
├── server/
│   ├── main.ts                         # Single-process entrypoint + graceful shutdown
│   ├── app.ts                          # Fastify 5 + DB pool lifecycle + Astro SSR middleware
│   ├── config/env.ts                   # Zod-validated runtime env config
│   ├── db/                             # schema.ts, client.ts, migrate.ts, run-migrate.ts, index.ts
│   ├── logging/logger.ts               # Pino + pino-roll local rotation + secret redaction
│   └── modules/health/routes.ts        # GET /api/health
└── web/
    ├── layouts/BaseLayout.astro        # Semantic HTML5 shell + SEO/Open Graph meta
    ├── styles/                         # tokens.css (Light/Dark), global.css (reduced-motion)
    ├── components/                     # ThemeToggle.tsx + ThemeToggle.module.css
    └── pages/index.astro               # Minimal SSR public page
tests/
├── env.test.ts                         # 4 tests
├── logger.test.ts                      # 2 tests (redaction + pino-roll rotation)
├── app.test.ts                         # 2 tests (health + Astro 7 SSR + React 19 island)
└── db.integration.test.ts              # 5 tests (migrations, schema constraints, Fastify DB lifecycle)
```

---

## 6. Installed Agent Skills & Configured Hooks (Development-Time Only)

All Skills and Hooks live strictly on the Windows dev machine and must **never** be deployed to or executed on the Realme GT Neo 3.

### 12 Local Project Skills (`.agents/skills/`, tracked in `skills-lock.json`, unmodified upstream)
- **Discovery & Domain Modeling (`mattpocock/skills`):** `grill-me`, `grilling`, `grill-with-docs`, `domain-modeling`.
- **GSAP Animations (`greensock/gsap-skills`):** `gsap-core`, `gsap-scrolltrigger`, `gsap-plugins`, `gsap-performance`, `gsap-react` — use selectively for animation work.
- **Web Quality (`addyosmani/web-quality-skills`):** `web-quality-audit` — use selectively for accessibility, SEO, and performance reviews.
- **Engineering Discipline (`mattpocock/skills`):** `tdd` (critical business logic & regression-sensitive seams) and `code-review` (two-axis review against Standards and Spec).
- **Global / Platform Capabilities (S5):** Context7 MCP (`context7_context7` active), built-in Antigravity `browser` and `research` subagents, global `gemini-frontend-design` (respecting Q13 space aesthetic) and `skill-auditor`. No extra third-party plugins approved yet.

### Configured Lifecycle Hook (S4)
- **`.agents/hooks.json` -> `.agents/hooks/git-secret-guard.mjs`** (`PreToolUse` on `run_command` only; zero `PostToolUse`/`PreInvocation`/`Stop` hooks).
- Mechanically denies agent `git push`, `git reset --hard`, `git clean -fd` (and permutations), and staging `.env*` (except safe templates like `.env.example`), private keys, or credential/token data files without rewriting commands.
- Normal Git commands (`git status`, `git diff`, `git log`, safe `git add`, local `git commit`) remain allowed. For explicitly authorized pushes or destructive operations, the owner runs them in their own terminal (or temporarily sets `"enabled": false` in `.agents/hooks.json`).

---

## 7. Local PostgreSQL Development & Test Databases (Windows PC)

- **Existing Docker Container (Optional Local Dev Tool Only — Never a Production Dependency):**
  - Name: `portfolio-dev-postgres`
  - Image: `postgres:17-alpine` (PostgreSQL `17.12`, healthy)
  - Port mapping: `127.0.0.1:55432 -> 5432`
  - Role: `portfolio_user`
- **Databases Inside `portfolio-dev-postgres`:**
  - `personal_portfolio_dev` — Dedicated development database for this project (initial migration applied and verified).
  - `personal_portfolio_test` — Dedicated isolated database for automated Vitest DB integration tests (`TEST_DATABASE_URL`).
  - `portfolio_dev` — **Pre-existing legacy database with 18 Flyway/Spring Boot tables. DO NOT modify, drop, or touch it.**
  - `postgres` — Default maintenance DB.
- **Local Credentials:** Stored exclusively in the gitignored local `.env` file (`DATABASE_URL`, `TEST_DATABASE_URL`). Never print passwords or connection URLs in logs, chat output, or documentation.
- **Strict Local DB Rules:** Keep using `portfolio-dev-postgres` as-is while it works. Do **not** install another PostgreSQL instance, do **not** upgrade/recreate the container, do **not** investigate PG 17 vs. 18 differences unless an actual failure occurs, and never reset/destroy existing databases or volumes.

---

## 8. Production Architecture & Strict Realme GT Neo 3 Restrictions

- **Autonomous Production Server:** Dedicated **Realme GT Neo 3** (Android 14 / Realme UI 5.0, MediaTek Dimensity 8100 `arm64-v8a`, ~11.2 GiB RAM, **175 GB free on `/data`**), running **native Termux packages and processes without root**.
- **Verified Pre-Installed Termux Packages (Section 2.2 of `PROJECT_SPEC.md`):** Node.js `24.22.3` (`npm 12.2.2`), PostgreSQL `18.6-1`, Nginx `1.31.8`, Cloudflared `2026.11.0`, Git `2.56.1`, OpenSSH `10.6p2`, curl `8.23.0`, Python `3.14.10`, OpenJDK 21/25, Maven `3.10.0`, Clang/LLVM `21.1.8-3`.
- **Autonomy & Portability Rules (ADR 0001):**
  - The phone stores and runs the complete production app, PostgreSQL 18.6 database, uploaded media/PDFs, rotating logs, and all persistent data independently of the Windows PC.
  - Windows PC is strictly for development, building (`npm run build`), and deploying updates — never required for production runtime.
  - Production deployment footprint: `dist/`, `drizzle/`, `package.json`, `package-lock.json`, server-local `.env` -> `npm ci --omit=dev` -> `npm run db:migrate:prod` -> `node dist/server/main.js`.
  - No Docker in production; no root requirement; no external cloud DB/storage/hosting/monitoring/backup/SMTP services in v1; preserve native portability to a conventional Linux server or mini-PC.
- **Strict Restrictions on the Phone:**
  - **Do NOT install, update, remove, reconfigure, restart, or modify anything on the Realme GT Neo 3 without explicit separate approval.**
  - **Do NOT repeat infrastructure validation or performance/load tests** (already owner-verified).
  - **Do NOT replace the existing Cloudflare Tunnel** (home IP hidden; no paid domain required).
  - Real on-device PostgreSQL 18.6 deployment verification belongs to the dedicated deployment phase later.

---

## 9. Upcoming Next Task (Task 4 — Not Yet Started)

See [TASKS.md](../TASKS.md) and [FEATURES.md](../FEATURES.md) for the complete v1 task breakdown. The immediate next functional task is **Task 4 — Owner Authentication, Sessions & Core Security Hardening**:

- Perform capability assessment (per [AGENTS.md](../AGENTS.md) Section 8) and pin required pure-JS security packages (`@fastify/cookie`, `@fastify/helmet`, `@fastify/rate-limit`).
- Design and generate Drizzle SQL migration (`0001_...`) for the single `Owner` account and server-side sessions (`Q10`), following [docs/DATABASE_MIGRATIONS.md](./DATABASE_MIGRATIONS.md).
- Implement `node:crypto` `scrypt` password hashing, HTTP-only/SameSite cookie sessions, CSRF protection, login brute-force rate limiting, and owner CLI/bootstrap flow.
- Apply `tdd` on critical auth/session security seams, verify `typecheck`, `build`, `test`, and pure-JS `npm ci --omit=dev` compatibility, and update `TASKS.md`, `FEATURES.md`, and `BUGS.md`.

---

## 10. User Preferences & Operational Rules

- **Communication Language:** Communicate with the user in **Russian** unless explicitly asked otherwise. Write all repository documentation, code, identifiers, filenames, and comments in **English**.
- **One Logical Task / Decision Discipline:** Work sequentially one logical task at a time; when asking decisions, ask **one independent question at a time** without bundling unrelated confirmations and never answer on the user's behalf.
- **Evidence Over Assumptions:** Never claim something is installed, configured, or working until verified. Use **Context7** and official docs when verifying library APIs.
- **Git & Secrets Hygiene:** Inspect `git status` before staging; never stage unrelated or pre-existing user files (`V.A.L.E.R.A. Forge.md`, `Developer Portfolio- promt (2).md`) or secrets (`.env`, keys, passwords); **never run `git push` without explicit authorization**.
- **Honest Reporting:** Report actual command/test outputs, commit hashes, and any real blockers or unresolved issues concisely.

---

## 11. Exact Next Steps for a New Antigravity Session

1. Read `AGENTS.md`, `TASKS.md`, `FEATURES.md`, `BUGS.md`, `PROJECT_SPEC.md`, `GLOSSARY.md`, `README.md`, `docs/DATABASE_MIGRATIONS.md`, and this `docs/HANDOFF.md`.
2. Run a read-only check of `git status --short`, `git log --oneline -5`, `git branch --show-current`, and `git remote -v` to confirm live workspace and remote state.
3. Execute **Task 4** once instructed by the user — updating `TASKS.md`, `FEATURES.md`, and `BUGS.md` as work progresses, without modifying the Realme GT Neo 3, without touching `portfolio_dev`, and without executing `git push` without explicit authorization.
