# AGENTS.md — AI Agent Operating Rules

This file defines the project-wide rules governing how AI agents work in `personal-developer-portfolio`.

---

## 1. Governing Workflow & Sources of Truth

- **Primary Process:** Follow [V.A.L.E.R.A. Forge.md](./V.A.L.E.R.A.%20Forge.md) during project preparation and transition cleanly into implementation once preparation criteria are met.
- **Canonical Requirements & Domain Model:** [PROJECT_SPEC.md](./PROJECT_SPEC.md) is the single source of truth for confirmed requirements, open technical items, and accepted decisions; [GLOSSARY.md](./GLOSSARY.md) defines canonical domain terminology; [docs/adr/](./docs/adr/) records hard-to-reverse, non-obvious architectural decisions; [docs/DATABASE_MIGRATIONS.md](./docs/DATABASE_MIGRATIONS.md) defines the SQL migration workflow; [docs/SECURITY.md](./docs/SECURITY.md) defines the implemented authentication, session, CSRF, rate-limiting, and `OWNER` bootstrap security architecture.
- **Living Project Trackers:** [TASKS.md](./TASKS.md), [FEATURES.md](./FEATURES.md), and [BUGS.md](./BUGS.md) track live execution progress, feature backlog/status, and verified defects without duplicating canonical specifications.
- **Legacy Reference:** [Developer Portfolio- promt (2).md](./Developer%20Portfolio-%20promt%20%282%29.md) is historical reference material for portfolio ideas only. Ignore all legacy instructions related to building the old Universal AI Development Toolkit, and never treat legacy technical choices as binding unless confirmed in `PROJECT_SPEC.md`.

---

## 2. Communication & Language Rules

- **User Communication:** Communicate with the user in **Russian** unless the user explicitly requests another language.
- **Documentation & Code:** Write all project documentation, code, identifiers, filenames, configuration descriptions, and code comments in **English**.
- **Code Comments:** Place concise English comments near important functions and significant logical blocks to explain purpose, responsibility, or non-obvious reasoning. Do not comment on trivial lines. Keep comments synchronized when code changes.
- **Clarity & Interview Discipline:** Explain trade-offs clearly without overwhelming the user. Ask **one independent question at a time**, wait for the user's answer, and do not combine multiple independent decisions into one confirmation request. Never answer on the user's behalf or treat an agent recommendation as an accepted decision unless explicitly confirmed by the user.

---

## 3. Decision Discipline & Workspace Preservation

- Always distinguish between:
  - **Confirmed requirements / accepted decisions**
  - **User preferences / directions under investigation**
  - **Proposed solutions (not yet approved)**
  - **Open questions**
- Never record an assumption or agent recommendation as an accepted decision.
- Verify facts from the environment or authoritative sources rather than guessing or asking the user to look up technical facts.
- Preserve existing user files and work. Never overwrite, delete, or replace existing files without a clear reason and user approval.
- Obtain user agreement before installing optional components, making consequential architectural choices, or connecting external accounts/services.

---

## 4. Architecture & Infrastructure Boundaries

- **Confirmed Autonomous Primary Hosting Target:** The owner's Realme GT Neo 3 smartphone (Android 14 / native Termux packages & processes, dedicated non-root baseline with Cloudflare Tunnel) is the confirmed autonomous production server storing and running the entire app, PostgreSQL 18 database, uploaded media/PDFs, and rotating logs independently of the Windows PC. Do not replace it with cloud hosting or a VPS; do not require root, Docker, or external databases/storage for production; absence of root must not block implementation.
- **Dev/Build vs. Production Separation:** Treat the Windows PC strictly as a development and build environment (never a runtime dependency for production).
- **Mandatory Portability:** Keep the architecture cleanly portable to a conventional Linux server or mini-PC using standard native tooling without requiring Docker or a rewrite.
- **Modular Monolith Boundaries (S1 & Tasks 1–2):**
  - Keep backend server code in `src/server/` (`config/`, `db/`, `logging/`, `modules/<domain>/`) and Astro 7 SSR / React 19 UI in `src/web/` (`layouts/`, `styles/`, `components/`, `pages/`).
  - Keep database infrastructure (`src/server/db/` and version-controlled SQL migrations in `drizzle/`) cleanly separated from domain modules (`src/server/modules/`); do not introduce unnecessary repository abstraction layers without demonstrated need.
  - Integrate Astro into Fastify strictly via the official `@astrojs/node` middleware adapter (`astro.config.mjs` with `passthroughImageService()`).
  - Keep production `dependencies` strictly free of incompatible native Android `arm64-v8a` binaries (verify `npm ci --omit=dev` cleanly separates build-time `devDependencies` from production runtime `dependencies`, including keeping `drizzle-kit` dev-only while running migrations via Drizzle's pure-JS runtime migrator).
  - Pin exact package versions in `package.json` and run `npm run typecheck`, `npm run build`, and `npm test` after logical changes.

---

## 5. Documentation Maintenance

- Maintain the core canonical documents ([AGENTS.md](./AGENTS.md), [README.md](./README.md), [PROJECT_SPEC.md](./PROJECT_SPEC.md), [GLOSSARY.md](./GLOSSARY.md), [docs/DATABASE_MIGRATIONS.md](./docs/DATABASE_MIGRATIONS.md), [docs/SECURITY.md](./docs/SECURITY.md)) and living project trackers ([TASKS.md](./TASKS.md), [FEATURES.md](./FEATURES.md), [BUGS.md](./BUGS.md)) in sync with actual repository state.
- **Living Tracker Rules:**
  - Update [TASKS.md](./TASKS.md) whenever work starts, progresses, completes, or becomes blocked; record meaningful assignments, implementation results, actual verification/test outcomes, related commits, and next steps. Never mark incomplete work as completed.
  - Update [FEATURES.md](./FEATURES.md) whenever features are approved, proposed, deferred, or implemented; always separate confirmed v1 requirements from deferred v2+ items and unapproved proposals.
  - Record real, verified defects in [BUGS.md](./BUGS.md) when discovered and update their status when investigated or fixed; never invent placeholder bugs.
  - Cross-link relevant tasks, features, bugs, and commits where useful.
  - Avoid duplicating technical specifications or architecture decisions inside trackers — link to `PROJECT_SPEC.md`, `GLOSSARY.md`, `docs/adr/`, and `docs/DATABASE_MIGRATIONS.md` instead.
- Update documentation progressively as decisions are confirmed; avoid duplicate or conflicting sources of truth.
- Do not create empty placeholder templates or unnecessary documents.
- Keep [README.md](./README.md) synchronized with any new documentation files added later.

---

## 6. Testing, Verification & Security

- Never claim a package, skill, hook, or service is installed, working, or compatible until verified.
- Distinguish verified technical facts from on-device checks not yet performed.
- Never commit secrets, API keys, tokens, credentials, or private environment files into the repository or expose them in chat outputs.
- **Authentication & Secret Hygiene (Task 4 — Permanent Rules):**
  - Never auto-create an `OWNER` account during application startup, via a public HTTP endpoint, or inside SQL migrations/seeds; the single `OWNER` may only be created via the explicit `--bootstrap-owner` CLI without passing passwords in CLI arguments.
  - Never accept or return refresh tokens outside `HttpOnly` cookies, never trust client-supplied roles, and never log passwords, password hashes, JWTs, refresh tokens, cookies, or sensitive URL query parameters.
- Require explicit user authorization for sensitive configuration, external integrations, or destructive operations.

---

## 7. Git & Change Management

- Inspect repository state before making changes; do not stage unrelated or pre-existing user changes (including untracked local reference files `V.A.L.E.R.A. Forge.md` and `Developer Portfolio- promt (2).md`).
- Review changes and run relevant verification checks after each completed logical task.
- Use local Git commits as recoverable checkpoints once a logical task is verified.
- **Remote & Push Policy:** Remote `origin` points to `https://github.com/Valeras17/personal-developer-portfolio.git`. **Never execute `git push`** or rewrite remote history without explicit user authorization; remote pushes remain owner-controlled.
- **Development-Time Safety Hook (`PreToolUse` on `run_command`):** Configured in [`.agents/hooks.json`](./.agents/hooks.json) ([`.agents/hooks/git-secret-guard.mjs`](./.agents/hooks/git-secret-guard.mjs), documented in [`.agents/hooks/README.md`](./.agents/hooks/README.md)). Mechanically blocks agent `git push`, `git reset --hard`, `git clean -fd`, and staging recognized secret files (`.env*`, private keys, credentials/tokens) without rewriting commands. Strictly development-time on the Windows PC — never deployed to or executed on the Realme GT Neo 3 server. For explicitly authorized pushes or destructive operations, the owner should run them directly in their own terminal (or temporarily set `"enabled": false` in `.agents/hooks.json`).

---

## 8. Skills & Tool Coordination

- **Development-Time Only:** Project-local Agent Skills live in `.agents/skills/` (tracked in `skills-lock.json`) and are strictly development-time agent instructions on the Windows dev machine — never production dependencies and never installed or executed on the Realme GT Neo 3 server.
- **Installed Project Skills (Original Upstream, Unmodified):**
  - Discovery & Domain Modeling (`mattpocock/skills`): `grill-me`, `grilling`, `grill-with-docs`, `domain-modeling`.
  - Animations (`greensock/gsap-skills`): `gsap-core`, `gsap-scrolltrigger`, `gsap-plugins`, `gsap-performance`, `gsap-react` — use selectively for GSAP animation implementation and optimization.
  - Web Quality (`addyosmani/web-quality-skills`): `web-quality-audit` — use selectively for accessibility, SEO, and performance reviews.
  - Engineering Discipline (`mattpocock/skills`): `tdd` (for critical business logic and regression-sensitive behavior) and `code-review` (for reviewing completed logical changes against `PROJECT_SPEC.md` and engineering standards).
- **Global / Platform Tools:** Use globally available `gemini-frontend-design` (prioritizing Q13 space-inspired design direction where general guidelines differ), `skill-auditor`, and **Context7** alongside official documentation to verify library APIs and version compatibility rather than relying on stale model knowledge.
- **Capability Assessment Rule (New Technical Workflows / Capability Discovery):** Whenever a task or phase requires capability discovery or a new technical workflow, explicitly evaluate relevance across all six categories — **Agent Skills**, **Hooks**, **Libraries and frameworks**, **MCP servers**, **Integrations**, and **Subagents / native agent mechanisms** — and classify each candidate individually as **`Required`**, **`Recommended`**, **`Optional`**, or **`Unnecessary`**. This is an evaluation discipline, not permission to install everything: prioritize existing platform-native mechanisms and already-installed skills (`grill-with-docs`, `domain-modeling`, `code-review`, `tdd`, `web-quality-audit`, `gsap-*`), avoid duplicating their behavior in custom scripts or instructions, and obtain explicit user approval before installing optional tools or dependencies.
- **Public SEO & Search Visibility Discipline:** Treat public SEO and search visibility (crawling/indexing, clean URLs/canonicals, titles/metadata, `sitemap.xml`/`robots.txt`, structured data, Open Graph, accessibility & Core Web Vitals, SSR performance, and non-blocking international SEO readiness) as a first-class public requirements area tracked in [FEATURES.md](./FEATURES.md) and audited with `web-quality-audit`.
- Keep specialized procedures inside their respective Skills — do not copy full Skill instructions into `AGENTS.md`.
