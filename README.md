# Personal Developer Portfolio

A visually immersive, space-inspired personal Full Stack Developer Portfolio with a self-contained Admin CMS, designed to run on a dedicated Realme GT Neo 3 home server (Android 14 / Termux) while remaining cleanly portable to a conventional Linux server or mini-PC.

---

## Project Status

- **Current Phase:** Implementation — Development Task 1 Complete (Initial Modular Monolith Tracer Bullet Verified on Windows Dev PC; ready for Task 2: Database Layer & Domain Schema).
- **Key Confirmed Scope for v1:**
  - **Target Audience:** (A) HR & recruiters, (B) Technical specialists & employers, (C) Potential clients.
  - **Public Sections (6):** `Home`, `Projects` (+ `Project Details`), `About` (with Skills & Experience), `Education` (with supporting PDF documents), `CV` (single primary PDF viewed natively in browser), and `Contact` (links + contact form).
  - **Media & Viewing Policy:** Local images, size-capped local MP4/WebM demo videos, PDF-only `Project Presentation` items in v1 (interactive formats deferred to v2+ with no v1 abstractions/dependencies), native browser PDF viewing (no custom PDF viewer, no server-side conversion), view-only policy without download buttons for CVs/media, plus per-presentation server-enforced `allowDownload` flag (default off) controlling download of the original uploaded PDF.
  - **Admin CMS:** Single protected `Owner` account, structured CMS across all 6 v1 sections (`Publication Status` `Draft`/`Published` for `Project`, `Education Entry`, and `Experience Entry`; direct updates for singleton sections/settings), local `Contact Message` inbox (`New`/`Read`/`Replied`/`Archived`) with built-in anti-spam, and lightweight cookie-free built-in analytics.
  - **Visual Direction:** One cohesive, distinctive, space-inspired interactive identity (Light & Dark CSS-token themes, Mobile-First, advanced scroll/parallax/orbital/glass/particle choreography, strict `prefers-reduced-motion` and Core Web Vitals guardrails).
  - **Architecture & Hosting:** Single-process modular monolith, English-only public v1 with non-blocking i18n extensibility, full public SEO, **fully autonomous non-root Termux production environment** on dedicated Realme GT Neo 3 (all app code, PostgreSQL 18, media, PDFs, and rotating logs stored and run locally on the phone with zero PC, Docker, or external storage/DB runtime dependencies; exposed via existing Cloudflare Tunnel with home IP hidden; PC-independent restart recovery; clean native portability to a conventional Linux server or mini-PC).

---

## Technology Stack (Pinned & Verified — Task 1 Baseline)

- **Runtime & Language:** Node.js `24` LTS (`>=24.0.0 <25.0.0`), ESM, TypeScript `6.0.3` (strict)
- **Production Runtime `dependencies` (100% pure JS — `0` native `.node`/`.gyp` binaries verified under `npm ci --omit=dev`):**
  - `fastify@5.12.10`, `@fastify/middie@9.4.1`, `@fastify/static@11.0.0` (single-process modular monolith host)
  - `pino@10.4.0`, `pino-roll@4.0.0` (local structured rotating logging with secret redaction)
  - `zod@4.6.7` (strict environment and schema validation)
  - `react@19.3.1`, `react-dom@19.3.1` (interactive islands and upcoming Admin CMS)
- **Build-Time & Dev-Only `devDependencies` (Windows dev/build machine only — never installed on Realme GT Neo 3):**
  - `astro@7.5.3`, `@astrojs/node@11.2.2` (`mode: "middleware"`), `@astrojs/react@7.1.11`, `@astrojs/check@0.9.12`
  - `typescript@6.0.3`, `@types/node@24.19.5`, `@types/react@19.3.4`, `@types/react-dom@19.3.0`, `vitest@5.1.2`, `tsx@4.23.16`
  - Astro uses `passthroughImageService()` (avoiding `sharp` at runtime) and inlines its pure-JS internal helpers during `astro build` so `dist/` executes under `npm ci --omit=dev`.
- **Styling & Motion:** Modern CSS, CSS Modules, CSS-variable design tokens (Light/Dark + `prefers-reduced-motion`); GSAP 3 (selected plugins only — to be added in the public UI/motion task).
- **Upcoming Verified Database Stack (Task 2 — not yet wired in Task 1):** PostgreSQL `18` + `drizzle-orm@0.45.4` + `pg@8.23.1` + `drizzle-kit@0.31.11` (verified pure JS/TS).
- **Presentations (S2 — Approved):** PDF-only in v1 using standard browser PDF viewing (no `Reveal.js`, Markdown/HTML presentations, iframe-based interactive rendering, or server-side conversion; `allowDownload` controls downloading the original uploaded PDF).

*(Development-time Agent Skills `S3` live in `.agents/skills/`, the `PreToolUse` safety hook `S4` lives in `.agents/hooks.json`, and existing Context7 MCP + native Antigravity subagents cover `S5` — all strictly development-time on Windows, never deployed to the Realme GT Neo 3 server; see [PROJECT_SPEC.md](./PROJECT_SPEC.md).)*

---

## Setup, Run & Testing (Windows Development Environment)

```powershell
# 1. Install development and runtime dependencies on the Windows dev machine
npm install

# 2. Copy the environment template (never commit .env)
Copy-Item .env.example .env

# 3. Verify TypeScript (server) and Astro/React (web) types
npm run typecheck

# 4. Build Astro SSR web bundle (dist/web/) and Fastify server (dist/server/)
npm run build

# 5. Run automated tests (env validation, secret redaction, log rotation, Fastify + Astro SSR)
npm test

# 6. Run the compiled single-process server locally
npm start
```

- **Production Deployment Footprint (Autonomous Realme GT Neo 3 — Termux):** Deploy only `dist/`, `package.json`, `package-lock.json`, and a server-local `.env`, then install production dependencies via `npm ci --omit=dev` and start with `node dist/server/main.js` (no Docker, no PC runtime dependency).

---

## Repository Structure

```text
src/
├── server/                 # Fastify 5 single-process modular monolith
│   ├── main.ts             # Entrypoint & graceful shutdown
│   ├── app.ts              # Fastify factory + official @astrojs/node middleware
│   ├── config/env.ts       # Zod-validated environment configuration
│   ├── logging/logger.ts   # Pino + pino-roll local rotation & secret redaction
│   └── modules/health/     # Modular domain boundary (GET /api/health)
└── web/                    # Astro 7 SSR public frontend + React 19 islands
    ├── layouts/            # Semantic HTML5 layout + SEO/Open Graph meta
    ├── styles/             # CSS-variable Light/Dark tokens & global base
    ├── components/         # React 19 islands + CSS Modules
    └── pages/              # Public SSR pages
tests/                      # Vitest unit and integration tests
```

---

## Documentation Directory

| Document | Purpose |
| :--- | :--- |
| [PROJECT_SPEC.md](./PROJECT_SPEC.md) | Canonical project specification: confirmed requirements (Q1–Q17), preliminary technical research, legacy disposition table, and confirmed v1 success criteria. |
| [GLOSSARY.md](./GLOSSARY.md) | Canonical domain terminology refined during `grill-with-docs` (`domain-modeling`). |
| [ADR 0001: Primary Smartphone Server](./docs/adr/0001-realme-gt-neo-3-termux-primary-server.md) | Architecture Decision Record for hosting v1 on the dedicated non-root Realme GT Neo 3 (Termux + Cloudflare Tunnel) with Linux portability. |
| [ADR 0002: View-Only Media & Browser PDF](./docs/adr/0002-view-only-media-and-native-browser-pdf.md) | Architecture Decision Record for view-only media, standard browser PDF display, no server-side conversion, and server-enforced presentation download permissions. |
| [AGENTS.md](./AGENTS.md) | Operating rules and conventions governing AI agents working in this repository. |
| [V.A.L.E.R.A. Forge.md](./V.A.L.E.R.A.%20Forge.md) | Primary preparation workflow guiding discovery, documentation, research, and environment setup. |
| [Developer Portfolio- promt (2).md](./Developer%20Portfolio-%20promt%20%282%29.md) | Historical reference specification for portfolio ideas only (non-binding; legacy Toolkit sections excluded). |
| [Safety Hook Guide](./.agents/hooks/README.md) | Documentation for the development-time `PreToolUse` `git-secret-guard` hook (what is blocked, allowed workflows, and authorized override procedure). |
| [skills-lock.json](./skills-lock.json) | Lockfile tracking project-local Agent Skills installed in `.agents/skills/`. |
