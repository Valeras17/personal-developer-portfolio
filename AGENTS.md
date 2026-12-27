# AGENTS.md — AI Agent Operating Rules

Canonical always-on instructions governing all AI agents working in `personal-developer-portfolio` (automatically discovered and injected by Google Antigravity on every session; keep concise and under the 24 KB rule budget).

---

## 1. Canonical Documentation Map & Single-Ownership Rule

Each project fact has **one** canonical home. Link to the canonical source instead of duplicating content across files:

| File | Canonical Responsibility |
| :--- | :--- |
| [AGENTS.md](./AGENTS.md) | Project-wide agent rules, mandatory capability-first workflow, customization taxonomy, Git & security governance, and coding boundaries. |
| [README.md](./README.md) | Human & agent entry point: overview, stack summary, setup/run/test commands, current phase, and documentation directory. |
| [PROJECT_SPEC.md](./PROJECT_SPEC.md) | Confirmed product & architectural requirements (`Q1–Q17`, `D1–D6`, `S1–S5`), read-only phone inventory, legacy disposition, and v1 success criteria (no live task tracking). |
| [GLOSSARY.md](./GLOSSARY.md) | Canonical domain terminology (devoid of implementation details). |
| [docs/adr/](./docs/adr/) | Architecture Decision Records for hard-to-reverse, non-obvious decisions ([ADR 0001](./docs/adr/0001-realme-gt-neo-3-termux-primary-server.md), [ADR 0002](./docs/adr/0002-view-only-media-and-native-browser-pdf.md)). |
| [docs/database/MIGRATIONS.md](./docs/database/MIGRATIONS.md) | PostgreSQL + Drizzle ORM migration generation, review, dev/prod execution, inspection, backup/recovery, and schema evolution. |
| [docs/security/AUTH_AND_SECURITY.md](./docs/security/AUTH_AND_SECURITY.md) | Authentication architecture, role model, Argon2id, HS256 JWT, cookie-only refresh rotation/reuse detection, CSRF, rate limiting, and `--bootstrap-owner` CLI. |
| [docs/operations/HANDOFF.md](./docs/operations/HANDOFF.md) | Concise cross-session operational context, local Windows Dev DB facts, and Realme GT Neo 3 production constraints. |
| [docs/project-management/TASKS.md](./docs/project-management/TASKS.md) | Living checkbox task and progress tracker (completed, active, planned, and blocked work). |
| [docs/project-management/FEATURES.md](./docs/project-management/FEATURES.md) | Living feature backlog separating confirmed v1 scope, future/deferred items, and unapproved proposals. |
| [docs/project-management/BUGS.md](./docs/project-management/BUGS.md) | Living verified defect tracker (real bugs only; never invent placeholders). |

- **Historical Reference Boundary:** [V.A.L.E.R.A. Forge.md](./V.A.L.E.R.A.%20Forge.md) is the governing preparation methodology (untracked user file); [Developer Portfolio- promt (2).md](./Developer%20Portfolio-%20promt%20%282%29.md) is non-binding historical portfolio reference only (all legacy Universal AI Development Toolkit instructions are permanently excluded).
- **Prompt Economy:** Future task prompts only need task-specific scope, deliverables, verification, and high-risk approval boundaries — never repeat stable rules already anchored here.

---

## 2. Mandatory Capability-First Discovery Workflow (V.A.L.E.R.A. Forge)

**Scope:** Mandatory for every **substantial or foundational** development task (new modules, integrations, security/media/CMS/UI subsystems, architectural changes). Small routine edits, trivial bug fixes, and simple doc corrections do not require a full discovery pass.

Execute these 6 steps **before writing custom code**:

1. **Understand the Requirement:** Clarify the actual problem, confirmed constraints, expected outcome, and existing repository architecture. Do not begin by assuming custom code is needed.
2. **Discover Existing Capabilities:** Investigate relevant existing solutions across applicable categories (skip categories clearly irrelevant to the task):
   1. Installed workspace Agent Skills (`.agents/skills/`).
   2. Platform or approved-source Skills.
   3. Existing reusable procedures / workflows (in Antigravity, Skills + Rules).
   4. Templates and reference implementations.
   5. Existing libraries, frameworks, SDKs, and packages.
   6. Native platform and runtime capabilities (e.g., Node.js 24 built-ins, PostgreSQL native features, Antigravity native tools).
   7. Hooks and lifecycle mechanisms (`.agents/hooks.json`).
   8. MCP servers and integrations (e.g., Context7).
   9. Plugins and connected tools.
   10. Subagents or specialized agents (`research`, `browser`, etc.).
   11. Existing project code and reusable internal modules.
   12. Established industry standards and conventions (RFCs, OWASP, W3C).
3. **Inspect & Evaluate Candidates:** Never pick a component by name or popularity alone. Inspect actual instructions/APIs, source trustworthiness, maintenance status, version & Android ARM64 Termux / Node 24 compatibility, transitive dependencies, security/permissions, licensing, cost, maturity, overlap with existing components, and actual fit. Verify via official docs, package metadata, Context7 (never as the sole source), and live inspection.
4. **Classify & Select:** Classify each evaluated candidate individually:
   - **`Required`** — Necessary to satisfy confirmed requirements.
   - **`Recommended`** — Provides meaningful value.
   - **`Optional`** — Useful, not necessary.
   - **`Unnecessary`** — No meaningful benefit.
   - **`Unavailable`** — No suitable solution exists or access is unavailable.
   Prefer established solutions and native capabilities; do not install components merely because they exist; obtain owner approval before adding optional external installations, accounts, or dependencies.
5. **Reuse Before Creating:** Explicitly confirm whether an existing solution can be reused or adapted. A custom implementation is justified **only** when no suitable established solution exists, existing options violate confirmed requirements/compatibility/security/license/operational constraints, or a focused custom implementation is demonstrably simpler and more maintainable. Always record why rejected alternatives were not used.
6. **Report Discovery Results:** Every substantial task report **must** include a concise discovery summary covering: what was investigated, existing capabilities found, what was selected/reused and why, what was rejected and why, what had to be built independently, and remaining limitations or open questions.

---

## 3. Platform Customization & Artifact Boundaries

Keep each Antigravity customization mechanism strictly within its verified native role (do not duplicate full Skill procedures inside `AGENTS.md`, and do not invent unsupported custom workflow engines):

| Mechanism | Native Location / Scope | Responsibility |
| :--- | :--- | :--- |
| **Rules (`AGENTS.md`)** | Root `AGENTS.md` (always-on, <= 24 KB) | General project-wide operating instructions, workflow enforcement, and permanent boundaries. |
| **Skills** | `.agents/skills/<name>/SKILL.md` (progressive disclosure; dev-only) | Specialized multi-step procedures, domain runbooks, and reusable workflows (replaces deprecated `.agents/workflows/` in Antigravity). |
| **Workflows** | Expressed via canonical Rules (`AGENTS.md`) or Skills (`SKILL.md`) | Ordered, repeatable action sequences. Do not create legacy `.agents/workflows/*.md` files. |
| **Hooks** | `.agents/hooks.json` + `.agents/hooks/` (dev-only) | Synchronous lifecycle event gates (currently `PreToolUse` on `run_command` only). |
| **MCP / Integrations / Plugins** | Platform MCP config & approved plugins | External docs (`context7_context7`) and authorized external services/tools. |
| **Subagents** | Built-in `research`, `browser`, etc. | Isolated-context research, independent code/security review, or live browser verification when justified. |
| **Templates** | Inline canonical structures inside docs/skills | Reusable formats (e.g., ADR, Glossary, bug entry) without empty placeholder files. |
| **Project Docs** | `README.md`, `PROJECT_SPEC.md`, `GLOSSARY.md`, `docs/` | Project-specific facts, confirmed requirements, architecture, operations, and live trackers. |

- **Installed Project Skills (`.agents/skills/`, unmodified upstream, dev-only — never deployed to Realme GT Neo 3):**
  - Discovery & modeling (`mattpocock/skills`): `grill-me`, `grilling`, `grill-with-docs`, `domain-modeling`.
  - Engineering discipline (`mattpocock/skills`): `tdd`, `code-review`.
  - Animations (`greensock/gsap-skills`): `gsap-core`, `gsap-scrolltrigger`, `gsap-plugins`, `gsap-performance`, `gsap-react`.
  - Web quality (`addyosmani/web-quality-skills`): `web-quality-audit`.
  - Global tools: `gemini-frontend-design` (prioritizing Q13 space aesthetic), `skill-auditor`, and **Context7**.

---

## 4. Communication, Language & Decision Discipline

- **User Communication:** Communicate with the user in **Russian** unless explicitly asked otherwise.
- **Documentation & Code:** Write all project documentation, code, identifiers, filenames, configuration descriptions, and code comments in **English**.
- **Code Comments:** Place concise English comments near important functions and non-obvious logic explaining purpose or reasoning; keep comments synced when code changes; never comment trivial lines.
- **Decision Discipline:** Distinguish **Confirmed requirements**, **User preferences**, **Proposed solutions**, and **Open questions**. Ask **one independent question at a time** without bundling unrelated confirmations. Never treat assumptions or recommendations as confirmed decisions. Verify technical facts directly from the environment or authoritative sources.
- **Workspace Preservation:** Preserve existing user files and unrelated changes; never overwrite or delete files without clear justification and approval.

---

## 5. Architecture, Infrastructure & Public Quality Boundaries

- **Autonomous Primary Production Host ([ADR 0001](./docs/adr/0001-realme-gt-neo-3-termux-primary-server.md)):** Dedicated non-root Realme GT Neo 3 smartphone (Android 14 / native Termux packages & processes + existing Cloudflare Tunnel) storing and running the complete app, PostgreSQL 18, uploaded media/PDFs, and rotating logs independently of the Windows PC. Never replace with cloud/VPS hosting or require root, Docker, or external DB/storage/SaaS in v1; preserve native portability to a conventional Linux server or mini-PC.
- **Strict Phone & Dev-DB Protection:** Never install, reconfigure, restart, deploy, or modify anything on the Realme GT Neo 3 without explicit separate authorization. On the Windows dev PC, use only `personal_portfolio_dev` and `personal_portfolio_test` inside the existing `portfolio-dev-postgres` container; **never** modify or drop legacy `portfolio_dev` or recreate the container.
- **Modular Monolith Boundaries (`S1`):**
  - Backend in `src/server/` (`cli/`, `config/`, `db/`, `logging/`, `modules/<domain>/`) and Astro 7 SSR / React 19 UI in `src/web/` (`layouts/`, `styles/`, `components/`, `pages/`).
  - Keep `src/server/db/` and `drizzle/` cleanly separated from domain modules; avoid unnecessary repository abstraction layers.
  - Integrate Astro into Fastify strictly via official `@astrojs/node` middleware (`passthroughImageService()`).
  - Keep production `dependencies` 100% pure JS with **zero** incompatible native Android `arm64-v8a` binaries (verify under `npm ci --omit=dev`; keep `drizzle-kit`, `astro`, `tsx`, `vitest` in `devDependencies`).
  - Pin exact versions in `package.json` (`engines.node: >=24.7.0 <25.0.0`) and run `npx drizzle-kit check`, `npm run typecheck`, `npm run build`, and `npm test` after logical changes.
- **Public SEO & Search Visibility:** Treat crawling/indexing (`noindex` admin/technical routes), clean canonical URLs, titles/metadata, `sitemap.xml`/`robots.txt`, Schema.org structured data, Open Graph, accessibility & Core Web Vitals, SSR performance, and non-blocking v2+ international SEO readiness as a first-class public requirement tracked in [FEATURES.md](./docs/project-management/FEATURES.md) and audited with `web-quality-audit`.

---

## 6. Security, Verification & Documentation Maintenance

- **Evidence Over Assumptions:** Never claim compatibility, installation, or security guarantees until verified; clearly distinguish local Windows verification from unverified on-device Termux checks.
- **Permanent Auth & Secret Hygiene ([AUTH_AND_SECURITY.md](./docs/security/AUTH_AND_SECURITY.md)):**
  - Never auto-create an `OWNER` account on startup, via public HTTP endpoints, or inside SQL migrations/seeds; only create the single `OWNER` via explicit `--bootstrap-owner` CLI without CLI password flags.
  - Never accept or return refresh tokens outside `HttpOnly` cookies, never trust client-supplied roles, never enable wildcard `TRUST_PROXY=true`, and never commit or log `.env`, passwords, password hashes, JWTs, refresh tokens, cookies, Drizzle SQL `params`, or sensitive URL query/fragment/userinfo strings.
- **Living Tracker Maintenance:**
  - Update [TASKS.md](./docs/project-management/TASKS.md) whenever work starts, progresses, completes, or becomes blocked using clean checkbox status, actual verification outcomes, and commit hashes; never mark incomplete work completed.
  - Update [FEATURES.md](./docs/project-management/FEATURES.md) when features are proposed, confirmed, deferred, or implemented (always separating confirmed v1 scope from future/unapproved proposals).
  - Record real verified defects in [BUGS.md](./docs/project-management/BUGS.md) and update status when fixed.
  - Keep [README.md](./README.md) synchronized whenever documentation files are added or reorganized.

---

## 7. Git Governance & Checkpoint Policy

- **Canonical Branch & Remote:** Branch `main`, remote `origin` (`https://github.com/Valeras17/personal-developer-portfolio.git`).
- **Authorized Standard Workflow (Substantial Completed Logical Tasks):**
  1. Inspect `git status`, branch, and remote before making changes.
  2. Preserve unrelated and pre-existing user changes.
  3. Complete one coherent logical task.
  4. Run all relevant verification checks (`drizzle-kit check`, `typecheck`, `build`, `test`, link/secret checks, prod smoke test when deps/build change).
  5. Review the complete diff carefully.
  6. Create a clean, meaningful local commit.
  7. **Push to `origin/main`** (`git push origin main` — explicitly authorized by the project owner for substantial, completed, verified logical tasks; do not ask for separate confirmation on ordinary fast-forward pushes).
  8. Verify the remote contains the expected commit (`git ls-remote --heads origin`).
  9. Keep [TASKS.md](./docs/project-management/TASKS.md) and [HANDOFF.md](./docs/operations/HANDOFF.md) synchronized.
- **Strict Prohibitions & Balance:**
  - Avoid both extremes: do not commit/push every trivial micro-edit, and do not leave multiple completed major tasks accumulated locally without publishing.
  - **Never push** incomplete, unverified, or unsafe work.
  - **Never stage** `.env`, secrets, `Developer Portfolio- promt (2).md`, or `V.A.L.E.R.A. Forge.md`.
  - **Never** force-push (`--force`, `-f`, `--force-with-lease`, `+ref`), rewrite remote history, delete remote branches (`--delete`, `:ref`), run `git reset --hard`, or run `git clean -fd` without explicit owner authorization.
- **Development-Time Safety Hook (`.agents/hooks.json`):** [git-secret-guard.mjs](./.agents/hooks/git-secret-guard.mjs) (documented in [.agents/hooks/README.md](./.agents/hooks/README.md)) mechanically allows ordinary non-destructive `git push` while blocking destructive remote pushes, `git reset --hard`, `git clean -fd`, and staging recognized secret files. Strictly development-time on Windows — never deployed to Realme GT Neo 3.
