# Personal Developer Portfolio

A visually immersive, space-inspired personal Full Stack Developer Portfolio with a self-contained Admin CMS, built as a single-process TypeScript modular monolith designed to run autonomously on a dedicated non-root Realme GT Neo 3 home server (Android 14 / Termux + Cloudflare Tunnel) while remaining natively portable to a conventional Linux server or mini-PC.

---

## Current Status

- **Phase:** Implementation — **Tasks 1–7 Complete** (Modular Monolith Core, PostgreSQL + Drizzle ORM Layer, Living Trackers & GitHub Integration, Independently Reviewed Owner Authentication & Security Hardening, Capability-First Workflow & Documentation Architecture, Local Private Media Storage & Streaming, Admin CMS Backend API, Contact Inbox & React 19 Structured UI).
- **Next Planned Functional Task:** Task 8 — Public SSR Portfolio Pages, Space-Inspired Design System & GSAP 3 Choreography (see [TASKS.md](./docs/project-management/TASKS.md)).
- **Canonical Scope & Requirements:** See [PROJECT_SPEC.md](./PROJECT_SPEC.md) for all confirmed v1 requirements (`Q1–Q17`, `D1–D6`, `S1–S5`), audience priorities, hosting boundaries, and v1 success criteria.

---

## Technology Stack (Pinned Baseline)

- **Runtime & Language:** Node.js `24` LTS (`>=24.7.0 <25.0.0`), ESM, TypeScript `6.0.3` (strict)
- **Production Runtime `dependencies` (100% pure JS — `0` native `.node`/`.gyp` binaries and `0` vulnerabilities verified under `npm ci --omit=dev`):**
  - `fastify@5.12.10`, `@fastify/middie@9.4.1`, `@fastify/static@11.0.0`, `@fastify/cookie@11.1.6`, `@fastify/helmet@13.2.1`, `@fastify/multipart@10.1.10`
  - `file-type@22.4.0`, `range-parser@2.0.0`, `content-disposition@3.1.0` (private media signature validation, HTTP Range video streaming, RFC 6266 headers)
  - `jose@6.3.1` + Node.js `>= 24.7.0` built-in `node:crypto.argon2` (Argon2id password hashing & strict HS256 JWTs)
  - `drizzle-orm@0.45.4`, `pg@8.23.1` (typed PostgreSQL queries, `pg.Pool`, and pure-JS runtime migrator)
  - `pino@10.4.0`, `pino-roll@4.0.0` (local rotating structured logging with secret, URL, storage-path, and DB-error redaction)
  - `zod@4.6.7`, `react@19.3.1`, `react-dom@19.3.1`
- **Build-Time & Dev-Only `devDependencies` (Windows dev/build PC only — never installed on Realme GT Neo 3):**
  - `astro@7.5.3`, `@astrojs/node@11.2.2` (`mode: "middleware"` + `passthroughImageService()`), `@astrojs/react@7.1.11`, `@astrojs/check@0.9.12`
  - `drizzle-kit@0.31.11`, `@types/pg@8.23.1`, `typescript@6.0.3`, `@types/node@24.19.5`, `@types/react@19.3.4`, `@types/react-dom@19.3.0`, `vitest@5.1.2`, `tsx@4.23.16`
- **Styling & Motion:** Modern CSS, CSS Modules, CSS-variable Light/Dark tokens (`prefers-reduced-motion`); lean GSAP 3 plugins to be added in Task 8.
- **Database:** Native Termux PostgreSQL `18.6` in production (optional local dev container on Windows PC only; Docker is never a production dependency).

---

## Setup, Run & Testing (Windows Development PC)

```powershell
# 1. Install development and runtime dependencies
npm install

# 2. Copy the environment template and configure local DB credentials, TRUST_PROXY, and JWT_ACCESS_SECRET in .env (never commit .env)
Copy-Item .env.example .env

# 3. Apply version-controlled SQL migrations to the local development database
npm run db:migrate

# 4. (Optional, deliberate CLI only) Bootstrap the single OWNER account interactively
npm run auth:bootstrap-owner

# 5. Validate Drizzle migration metadata, TypeScript (server), and Astro/React (web) types
npx drizzle-kit check
npm run typecheck

# 6. Build Astro SSR web bundle (dist/web/) and Fastify server (dist/server/)
npm run build

# 7. Run automated unit, SSR, auth, and PostgreSQL integration tests (uses TEST_DATABASE_URL from .env)
npm test

# 8. Start the compiled single-process server locally
npm start
```

### Production Commands (Autonomous Realme GT Neo 3 / Linux Host)

Deploy only `dist/`, `drizzle/`, `package.json`, `package-lock.json`, and the server-local `.env`, then run:

```bash
npm ci --omit=dev
npm run db:migrate:prod
npm run auth:bootstrap-owner:prod   # First-time OWNER setup only (interactive TTY)
node dist/server/main.js
```

For full migration, backup, and security procedures, see [docs/database/MIGRATIONS.md](./docs/database/MIGRATIONS.md) and [docs/security/AUTH_AND_SECURITY.md](./docs/security/AUTH_AND_SECURITY.md).

---

## Repository Structure

```text
.agents/
├── hooks.json                      # Development-time PreToolUse safety hook config
├── hooks/                          # git-secret-guard.mjs + README.md
└── skills/                         # 12 unmodified upstream Agent Skills (dev-only)
docs/
├── adr/                            # Architecture Decision Records (ADR 0001, ADR 0002)
├── database/                       # PostgreSQL + Drizzle migration & recovery guide
├── operations/                     # Cross-session handoff & environment facts
├── project-management/             # Living trackers (TASKS.md, FEATURES.md, BUGS.md)
└── security/                       # Auth, sessions, CSRF, rate-limit & bootstrap docs
drizzle/                            # Version-controlled SQL migrations & Drizzle metadata
src/
├── server/                         # Fastify 5 single-process modular monolith
│   ├── main.ts                     # Entrypoint & graceful shutdown
│   ├── app.ts                      # Fastify factory + Helmet/Cookie + DB lifecycle + Astro middleware
│   ├── cli/                        # Explicit operational CLIs (`--bootstrap-owner`)
│   ├── config/env.ts               # Zod-validated runtime & DB-only env schemas
│   ├── db/                         # Drizzle schema, pg.Pool client, advisory-locked migrator
│   ├── logging/logger.ts           # Pino + pino-roll local rotation + secret/URL/error redaction
│   └── modules/
│       ├── auth/                   # Argon2id, HS256 JWT, 4-role RBAC permissions, refresh families, CSRF, rate limiter, /api/auth/*
│       ├── cms/                    # Admin CMS REST API (/api/admin/*) & post-commit cascading media cleanup
│       ├── contact/                # Public anti-spam POST /api/contact & Admin Contact Inbox (/api/admin/messages*)
│       ├── health/                 # Operational readiness endpoint (GET /api/health)
│       └── media/                  # Private local storage, EXIF strip, validation, Range streaming, /api/media/* & /api/admin/media/*
└── web/                            # Astro 7 SSR frontend + React 19 Admin CMS workspace (/admin) & islands
tests/                              # Vitest unit, SSR, auth, media, CMS, contact, and PostgreSQL integration tests
```

---

## Documentation Directory

| Document | Purpose |
| :--- | :--- |
| [AGENTS.md](./AGENTS.md) | Canonical AI agent operating rules, 6-step capability-first workflow, customization taxonomy, Git governance, and architectural/security boundaries. |
| [PROJECT_SPEC.md](./PROJECT_SPEC.md) | Canonical project specification: confirmed requirements (`Q1–Q17`, `D1–D6`, `S1–S5`), read-only Realme GT Neo 3 inventory, legacy disposition, and v1 success criteria. |
| [GLOSSARY.md](./GLOSSARY.md) | Canonical domain terminology (implementation-free). |
| [docs/project-management/TASKS.md](./docs/project-management/TASKS.md) | Visual checkbox task and progress tracker across preparation, completed tasks, active work, planned roadmap, and blockers. |
| [docs/project-management/FEATURES.md](./docs/project-management/FEATURES.md) | Living feature backlog separating confirmed v1 features (including SEO & future visitor activity/security logging), deferred v2+ items, and unapproved proposals. |
| [docs/project-management/BUGS.md](./docs/project-management/BUGS.md) | Living defect tracker recording verified bugs, root causes, fixes, and verification results. |
| [docs/database/MIGRATIONS.md](./docs/database/MIGRATIONS.md) | Canonical PostgreSQL + Drizzle ORM migration guide (generation, review, dev/prod execution, inspection, local backup/recovery, and schema evolution). |
| [docs/security/AUTH_AND_SECURITY.md](./docs/security/AUTH_AND_SECURITY.md) | Canonical authentication, security & private media reference (role model, single-`OWNER` invariant, Argon2id, HS256 JWT, refresh-token rotation/reuse detection, CSRF, rate limiting, `--bootstrap-owner`, private media validation & viewing policy). |
| [docs/operations/HANDOFF.md](./docs/operations/HANDOFF.md) | Condensed cross-session operational reference (local Windows Dev DB setup, Realme GT Neo 3 production boundaries, session recovery checklist). |
| [ADR 0001: Primary Smartphone Server](./docs/adr/0001-realme-gt-neo-3-termux-primary-server.md) | ADR for hosting v1 autonomously on dedicated non-root Realme GT Neo 3 (Termux + Cloudflare Tunnel) with Linux portability. |
| [ADR 0002: View-Only Media & Browser PDF](./docs/adr/0002-view-only-media-and-native-browser-pdf.md) | ADR for view-only media, standard browser PDF viewing, no server-side conversion, and server-enforced `allowDownload`. |
| [Safety Hook Guide](./.agents/hooks/README.md) | Documentation for the development-time `PreToolUse` `git-secret-guard` hook. |
| [skills-lock.json](./skills-lock.json) | Lockfile tracking project-local Agent Skills installed in `.agents/skills/`. |
| [V.A.L.E.R.A. Forge.md](./V.A.L.E.R.A.%20Forge.md) | Untracked user methodology reference guiding project preparation and capability-first development. |
| [Developer Portfolio- promt (2).md](./Developer%20Portfolio-%20promt%20%282%29.md) | Untracked historical reference specification for portfolio ideas only (non-binding; legacy Toolkit excluded). |
