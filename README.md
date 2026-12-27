# Personal Developer Portfolio

A visually immersive, space-inspired personal Full Stack Developer Portfolio with a self-contained Admin CMS, designed to run on a dedicated Realme GT Neo 3 home server (Android 14 / Termux) while remaining cleanly portable to a conventional Linux server or mini-PC.

---

## Project Status

- **Current Phase:** Implementation — Development Task 4 Complete (Owner Authentication, Argon2id, HS256 JWT, Cookie-Only Refresh Rotation/Reuse Detection, CSRF Protection, TOCTOU-Safe Login Rate Limiting & `--bootstrap-owner` CLI Verified and Independently Reviewed).
- **Key Confirmed Scope for v1:**
  - **Target Audience:** (A) HR & recruiters, (B) Technical specialists & employers, (C) Potential clients.
  - **Public Sections (6):** `Home`, `Projects` (+ `Project Details`), `About` (with Skills & Experience), `Education` (with supporting PDF documents), `CV` (single primary PDF viewed natively in browser), and `Contact` (links + contact form).
  - **Media & Viewing Policy:** Local images, size-capped local MP4/WebM demo videos, PDF-only `Project Presentation` items in v1 (interactive formats deferred to v2+ with no v1 abstractions/dependencies), native browser PDF viewing (no custom PDF viewer, no server-side conversion), view-only policy without download buttons for CVs/media, plus per-presentation server-enforced `allowDownload` flag (default off) controlling download of the original uploaded PDF.
  - **Admin CMS:** Single protected `Owner` account, structured CMS across all 6 v1 sections (`Publication Status` `Draft`/`Published` for `Project`, `Education Entry`, and `Experience Entry`; direct updates for singleton sections/settings), local `Contact Message` inbox (`New`/`Read`/`Replied`/`Archived`) with built-in anti-spam, and lightweight cookie-free built-in analytics.
  - **Visual Direction:** One cohesive, distinctive, space-inspired interactive identity (Light & Dark CSS-token themes, Mobile-First, advanced scroll/parallax/orbital/glass/particle choreography, strict `prefers-reduced-motion` and Core Web Vitals guardrails).
  - **Architecture & Hosting:** Single-process modular monolith, English-only public v1 with non-blocking i18n extensibility, full public SEO, **fully autonomous non-root Termux production environment** on dedicated Realme GT Neo 3 (all app code, PostgreSQL 18, media, PDFs, and rotating logs stored and run locally on the phone with zero PC, Docker, or external storage/DB runtime dependencies; exposed via existing Cloudflare Tunnel with home IP hidden; PC-independent restart recovery; clean native portability to a conventional Linux server or mini-PC).

---

## Technology Stack (Pinned & Verified — Task 2 Baseline)

- **Runtime & Language:** Node.js `24` LTS (`>=24.7.0 <25.0.0`), ESM, TypeScript `6.0.3` (strict)
- **Production Runtime `dependencies` (100% pure JS — `0` native `.node`/`.gyp` binaries and `0` vulnerabilities verified under `npm ci --omit=dev`):**
  - `fastify@5.12.10`, `@fastify/middie@9.4.1`, `@fastify/static@11.0.0`, `@fastify/cookie@11.1.6`, `@fastify/helmet@13.2.1` (single-process modular monolith host, cookie transport, and HTTP security headers)
  - `jose@6.3.1` + Node.js 24 built-in `node:crypto.argon2` (strict HS256 JWTs and Argon2id password hashing with zero native npm addons)
  - `drizzle-orm@0.45.4`, `pg@8.23.1` (typed PostgreSQL schema, queries, `pg.Pool`, and pure-JS runtime migrator)
  - `pino@10.4.0`, `pino-roll@4.0.0` (local structured rotating logging with secret and URL query redaction)
  - `zod@4.6.7` (strict environment and schema validation)
  - `react@19.3.1`, `react-dom@19.3.1` (interactive islands and upcoming Admin CMS)
- **Build-Time & Dev-Only `devDependencies` (Windows dev/build machine only — never installed on Realme GT Neo 3):**
  - `astro@7.5.3`, `@astrojs/node@11.2.2` (`mode: "middleware"`), `@astrojs/react@7.1.11`, `@astrojs/check@0.9.12`
  - `drizzle-kit@0.31.11`, `@types/pg@8.23.1` (SQL migration generation on Windows dev machine only)
  - `typescript@6.0.3`, `@types/node@24.19.5`, `@types/react@19.3.4`, `@types/react-dom@19.3.0`, `vitest@5.1.2`, `tsx@4.23.16`
  - Astro uses `passthroughImageService()` (avoiding `sharp` at runtime) and inlines its pure-JS internal helpers during `astro build` so `dist/` executes under `npm ci --omit=dev`.
- **Styling & Motion:** Modern CSS, CSS Modules, CSS-variable design tokens (Light/Dark + `prefers-reduced-motion`); GSAP 3 (selected plugins only — to be added in the public UI/motion task).
- **Database Engine:** PostgreSQL `18.6` natively in Termux on Realme GT Neo 3 in production (optional local dev container on Windows PC for development/testing only — Docker is never a production dependency).
- **Presentations (S2 — Approved):** PDF-only in v1 using standard browser PDF viewing (no `Reveal.js`, Markdown/HTML presentations, iframe-based interactive rendering, or server-side conversion; `allowDownload` controls downloading the original uploaded PDF).

*(Development-time Agent Skills `S3` live in `.agents/skills/`, the `PreToolUse` safety hook `S4` lives in `.agents/hooks.json`, and existing Context7 MCP + native Antigravity subagents cover `S5` — all strictly development-time on Windows, never deployed to the Realme GT Neo 3 server; see [PROJECT_SPEC.md](./PROJECT_SPEC.md).)*

---

## Setup, Run & Testing (Windows Development Environment)

```powershell
# 1. Install development and runtime dependencies on the Windows dev machine
npm install

# 2. Copy the environment template and set local DB credentials + a strong JWT_ACCESS_SECRET in .env (never commit .env)
Copy-Item .env.example .env

# 3. Apply version-controlled SQL migrations to the local development database
npm run db:migrate

# 4. (Optional, deliberate CLI only) Bootstrap the single OWNER account interactively
npm run auth:bootstrap-owner

# 5. Verify TypeScript (server) and Astro/React (web) types
npm run typecheck

# 6. Build Astro SSR web bundle (dist/web/) and Fastify server (dist/server/)
npm run build

# 7. Run automated unit, SSR, auth, and PostgreSQL integration tests (uses TEST_DATABASE_URL from .env)
npm test

# 8. Run the compiled single-process server locally
npm start
```

### Database Configuration & Migrations

*(For the complete SQL migration workflow, review checklist, status inspection, backup/recovery commands, and safe schema evolution practices, see [docs/DATABASE_MIGRATIONS.md](./docs/DATABASE_MIGRATIONS.md).)*

- **Architecture (`src/server/db/`):** Pure-JS `pg.Pool` + Drizzle ORM (`schema.ts`, `client.ts`, `migrate.ts`, `run-migrate.ts`) integrated into Fastify's `onClose` graceful shutdown lifecycle and cleanly separated from domain modules (`src/server/modules/`). Version-controlled SQL migrations live in `drizzle/`.
- **Environment Variables (see [.env.example](./.env.example)):**
  - `DATABASE_URL` — PostgreSQL connection URL (required when `NODE_ENV !== "test"`).
  - `TEST_DATABASE_URL` — Isolated local PostgreSQL URL used exclusively by `tests/db.integration.test.ts` (never point to a production database).
  - `DB_POOL_MAX`, `DB_IDLE_TIMEOUT_MS`, `DB_CONNECTION_TIMEOUT_MS` — Connection pool tuning parameters with safe defaults.
- **Local Windows Dev Database:** Uses the existing local `portfolio-dev-postgres` container on `127.0.0.1:55432` with dedicated databases `personal_portfolio_dev` (development) and `personal_portfolio_test` (integration tests), leaving pre-existing container databases untouched. Docker is strictly an optional local development convenience and never a project or production requirement.
- **Migration Commands:**
  - `npm run db:generate -- --name <migration_name>` — Generate a new SQL migration from `src/server/db/schema.ts` into `drizzle/` (Windows dev only).
  - `npm run db:migrate` — Apply pending migrations in development via `tsx`.
  - `npm run db:migrate:prod` — Apply pending compiled migrations in production (`node dist/server/db/run-migrate.js`, zero `drizzle-kit` or `tsx` required).
- **Production Database & Deployment Footprint (Autonomous Realme GT Neo 3 — Termux):**
  - Uses the phone's native Termux PostgreSQL `18.6` instance (`127.0.0.1:5432`) configured via a server-local `.env` file (`DATABASE_URL`).
  - Deploy only `dist/`, `drizzle/`, `package.json`, `package-lock.json`, and the server-local `.env`, then run `npm ci --omit=dev`, `npm run db:migrate:prod`, and `node dist/server/main.js` (no Docker, no Windows PC runtime dependency).

---

## Repository Structure

```text
drizzle/                    # Version-controlled SQL migrations & Drizzle metadata
src/
├── server/                 # Fastify 5 single-process modular monolith
│   ├── main.ts             # Entrypoint & graceful shutdown
│   ├── app.ts              # Fastify factory + Helmet/Cookie + DB lifecycle + Astro SSR middleware
│   ├── cli/                # Explicit operational CLIs (`--bootstrap-owner`)
│   ├── config/env.ts       # Zod-validated environment configuration
│   ├── db/                 # Drizzle schema, pg.Pool client, and pure-JS migration runner
│   ├── logging/logger.ts   # Pino + pino-roll local rotation, secret & URL query redaction
│   └── modules/
│       ├── auth/           # Argon2id, HS256 JWT, refresh families, CSRF, rate limiter, /api/auth/*
│       └── health/         # Operational readiness endpoint (GET /api/health)
└── web/                    # Astro 7 SSR public frontend + React 19 islands
    ├── layouts/            # Semantic HTML5 layout + SEO/Open Graph meta
    ├── styles/             # CSS-variable Light/Dark tokens & global base
    ├── components/         # React 19 islands + CSS Modules
    └── pages/              # Public SSR pages
tests/                      # Vitest unit, SSR, auth, and PostgreSQL integration tests
```

---

## Documentation Directory

| Document | Purpose |
| :--- | :--- |
| [TASKS.md](./TASKS.md) | Master living task and progress tracker (completed stages/tasks, verification results, commits, planned roadmap, and blockers). |
| [FEATURES.md](./FEATURES.md) | Living feature backlog separating confirmed v1 features (including dedicated SEO & Search Visibility requirements), deferred v2+ items, and unapproved proposals. |
| [BUGS.md](./BUGS.md) | Living defect and regression tracker recording verified bugs, reproduction steps, severity, status, and linked fixes/commits. |
| [PROJECT_SPEC.md](./PROJECT_SPEC.md) | Canonical project specification: confirmed requirements (Q1–Q17), domain refinement (D1–D6), technical selections (S1–S5), phone inventory, legacy disposition, and confirmed v1 success criteria. |
| [GLOSSARY.md](./GLOSSARY.md) | Canonical domain terminology refined during `grill-with-docs` (`domain-modeling`). |
| [docs/DATABASE_MIGRATIONS.md](./docs/DATABASE_MIGRATIONS.md) | Complete PostgreSQL + Drizzle ORM migration guide (generation, review, dev/prod execution, status inspection, backup/recovery, and schema evolution). |
| [docs/SECURITY.md](./docs/SECURITY.md) | Authentication architecture, role model, single-`OWNER` invariant, Argon2id, HS256 JWT, refresh-token rotation & reuse detection, CSRF, rate limiting, and `--bootstrap-owner` CLI guide. |
| [ADR 0001: Primary Smartphone Server](./docs/adr/0001-realme-gt-neo-3-termux-primary-server.md) | Architecture Decision Record for hosting v1 on the dedicated non-root Realme GT Neo 3 (Termux + Cloudflare Tunnel) with Linux portability. |
| [ADR 0002: View-Only Media & Browser PDF](./docs/adr/0002-view-only-media-and-native-browser-pdf.md) | Architecture Decision Record for view-only media, standard browser PDF display, no server-side conversion, and server-enforced presentation download permissions. |
| [AGENTS.md](./AGENTS.md) | Operating rules, tracker maintenance rules, capability assessment rules, and Git/hook conventions governing AI agents in this repository. |
| [docs/HANDOFF.md](./docs/HANDOFF.md) | Condensed cross-session context transfer summary reflecting current repository, database, Git remote, and task boundaries. |
| [V.A.L.E.R.A. Forge.md](./V.A.L.E.R.A.%20Forge.md) | Primary preparation workflow guiding discovery, documentation, research, and environment setup. |
| [Developer Portfolio- promt (2).md](./Developer%20Portfolio-%20promt%20%282%29.md) | Historical reference specification for portfolio ideas only (non-binding; legacy Toolkit sections excluded). |
| [Safety Hook Guide](./.agents/hooks/README.md) | Documentation for the development-time `PreToolUse` `git-secret-guard` hook (what is blocked, allowed workflows, and authorized override procedure). |
| [skills-lock.json](./skills-lock.json) | Lockfile tracking project-local Agent Skills installed in `.agents/skills/`. |
