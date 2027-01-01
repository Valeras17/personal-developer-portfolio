# AI-Assisted Development Process Record

This document records the AI tools, specialized Skills, documentation lookups, architectural decisions, and shareable conversation links used to specify, architect, build, and verify the Personal Developer Portfolio project.

## Table of Contents

- [1. AI Tools & Integrations Used](#1-ai-tools--integrations-used)
- [2. Shareable Conversation Links (For Final Course Submission)](#2-shareable-conversation-links-for-final-course-submission)
- [3. Skills Discovery, Evaluation & Practical Usage (Skills-First Policy)](#3-skills-discovery-evaluation--practical-usage-skills-first-policy)
  - [3.1 Continuous Workflow & Per-Task Evidence Contract](#31-continuous-workflow--per-task-evidence-contract)
  - [3.2 Audited Skills Catalog](#32-audited-skills-catalog)
  - [3.3 Task-Level Skills Discovery, Usage & Non-Selection Log](#33-task-level-skills-discovery-usage--non-selection-log)
- [4. Context7 Documentation Verification Log](#4-context7-documentation-verification-log)
  - [Phases 0–3](#phases-03)
  - [Phase 4 — Core Backend & Database](#phase-4--core-backend--database)
  - [Phases 5–6 — Frontend & Admin Panel](#phases-56--frontend--admin-panel)
  - [Phase 7 — Deployment & Termux Operations](#phase-7--deployment--termux-operations)
  - [Phase 8 — Testing, QA & Readiness](#phase-8--testing-qa--readiness)
- [5. Key Process & Architectural Decisions](#5-key-process--architectural-decisions)

---

## 1. AI Tools & Integrations Used

| Tool / Platform                  | Role in Project                                                                                          |
| -------------------------------- | -------------------------------------------------------------------------------------------------------- |
| **Google Antigravity**           | Primary AI development environment, orchestration, code authoring, and verification.                     |
| **Gemini**                       | Primary AI model for specification, architecture, implementation, and QA orchestration.                  |
| **Context7 MCP**                 | Live version-accurate library and framework documentation lookups (`resolve-library-id` + `query-docs`). |
| **ARTEMIS MCP**                  | Real-device Android (Realme GT Neo 3) diagnostics, UI inspection, and mobile QA verification.            |
| **Chrome DevTools / Playwright** | Automated E2E testing and Lighthouse / Performance / Accessibility / SEO auditing (Phase 8).             |

---

## 2. Shareable Conversation Links (For Final Course Submission)

- **AI-Assisted Specification & Architecture Conversation:** _[To be inserted before final submission]_
- **AI-Assisted Implementation & QA Conversation:** _[To be inserted before final submission]_

---

## 3. Skills Discovery, Evaluation & Practical Usage (Skills-First Policy)

### 3.1 Continuous Workflow & Per-Task Evidence Contract

Authoritative enforcement rules live in `AGENTS.md` Section 4 (not duplicated here). For every specialized technical task:

1. Identify the technical domain(s) and determine where specialist procedures can materially improve quality or reliability.
2. Search relevant available sources: local/workspace (`.agents/skills/`), global (`~/.gemini/config/`), built-in Antigravity Skills, **Antigravity Marketplace**, **Skills.sh** (`https://skills.sh/`), maintained GitHub Agent Skills repositories, and official vendor repositories.
3. Inspect the actual `SKILL.md` (and any bundled scripts/dependencies) of promising candidates for relevance, quality, maintenance, compatibility, security, and practical usefulness before installing or applying them.
4. Apply selected Skills in practice alongside Context7 version-specific documentation (Skills supply specialized procedures; Context7 supplies exact library/framework APIs).
5. When no Skill is selected, record objective, evidence-backed reasoning based strictly on what was searched and inspected — never fabricate searches, inspections, or usage, and never use generic dismissals such as "no Skill was needed".

Every specialized task report must include a concise Skills summary with six items:

- **Technical domain(s)**
- **Sources actually searched**
- **Promising candidates discovered & inspected**
- **Selected Skills & how they were applied** (or `None`)
- **Objective reason(s) for non-selection** (required when none selected)
- **Genuine access, compatibility, security, or availability limitations**

### 3.2 Audited Skills Catalog

All external candidate Skills below were audited directly from their official repositories (verifying repository ownership, commit recency, license, and inspecting actual `SKILL.md` contents) rather than installing unverified third-party entries, specifically mitigating supply-chain risks such as the 2026 `skills.sh` "LeaderboardCoup" campaign.

| Skill                              | Verified Source                               | Phases / Tasks            | Decision                   |
| ---------------------------------- | --------------------------------------------- | ------------------------- | -------------------------- |
| `frontend-design`                  | `anthropics/skills`                           | Phase 2, Phase 5          | Selected                   |
| `gemini-frontend-design`           | Built-in `demolab` plugin                     | Phase 2, Phase 5          | Selected                   |
| `web-design-guidelines`            | `vercel-labs/agent-skills`                    | Phase 2, Phase 5, Phase 8 | Selected                   |
| `vercel-react-best-practices`      | `vercel-labs/agent-skills`                    | Phase 5, Phase 6          | Selected                   |
| `supabase-postgres-best-practices` | `supabase/agent-skills` (MIT)                 | Phase 4                   | Selected                   |
| `mongodb-connection`               | `mongodb/agent-skills` (Apache-2.0)           | Phase 4                   | Selected                   |
| `agent-browser`                    | `vercel-labs/agent-browser` (Apache-2.0)      | Phase 8 Stage 8C          | Evaluated, principles used |
| `web-quality-audit`                | `addyosmani/web-quality-skills` (MIT)         | Phase 8 Stage 8C          | Selected                   |
| `context7-mcp`                     | Built-in `context7` plugin                    | All phases                | Active                     |
| `agy-customizations`               | Built-in Antigravity skill                    | Governance (2026-12-31)   | Selected                   |
| `skill-auditor`                    | Local `~/.gemini/config/skills/`              | Governance (2026-12-31)   | Evaluated, not selected    |
| `postgres-best-practices`          | `neondatabase/postgres-skills`                | T7.2 (2026-12-31)         | Selected                   |
| `drizzle-best-practices`           | `honra-io/drizzle-best-practices` (MIT)       | T7.2 (2026-12-31)         | Selected                   |
| `code-security`                    | `semgrep/skills` (Semgrep Engineering)        | T7.2 2FA Recovery         | Selected                   |
| `bash-defensive-patterns`          | `wshobson/agents` (`plugins/shell-scripting`) | T7.3 (2026-12-31)         | Selected                   |
| `xlsx`                             | `anthropics/skills` (`skills/xlsx/SKILL.md`)  | Stage 8A–8B (2027-01-01)  | Selected                   |
| `playwright-skill`                 | `testdino-hq/playwright-skill` (MIT)          | Stage 8B (2027-01-01)     | Selected                   |
| `web-design-studio`                | Local `~/.gemini/config/skills/` (MIT)        | Stage 8B–8C (read-only)   | Audited / utility script   |

**Audit notes per catalog entry:**

- `frontend-design` — Pure Markdown guidance, no scripts; guided two-pass design direction and anti-cliché critique.
- `gemini-frontend-design` — Official built-in plugin skill; enforced 3-size typography discipline, hero structure, and visual checklist.
- `web-design-guidelines` — Pinned SHA rules reference for UI/a11y auditing; accessibility and interface guideline verification.
- `vercel-react-best-practices` — Pure Markdown React 19 / Next.js performance guidance; Server Component boundaries and bundle hygiene.
- `supabase-postgres-best-practices` — Pure Markdown PostgreSQL indexing/schema guidance ("Postgres anywhere"); schema and query optimization.
- `mongodb-connection` — Official MongoDB driver pooling/timeout guidance; isolated Atlas client resilience and timeouts.
- `agent-browser` — Read-only `SKILL.md` inspection; no global CLI installed. Applied accessibility-tree (`ariaSnapshot`) exploratory walkthrough via Playwright Chromium after built-in `browser` subagent hit `LIM-002`.
- `web-quality-audit` — Pure Markdown audit framework; read-only GitHub `SKILL.md` inspection, no scripts executed. Guided evidence-led Lighthouse 13.9.1 Desktop/Mobile auditing separating measured runtime failures from code hypotheses.
- `context7-mcp` — Official live documentation lookup workflow (`resolve-library-id` + `query-docs`); active throughout development.
- `agy-customizations` — Official built-in guide to Antigravity rules, skills, budgets, and discovery precedence; applied rule-size/budget caps (`24 KB` / `20k` tokens) and progressive disclosure to `AGENTS.md`.
- `skill-auditor` — Inspected `SKILL.md`; pure audit procedure targeting standalone `SKILL.md` folders/reports. Not selected for `AGENTS.md` policy editing.
- `postgres-best-practices` — Official Neon repo (PG 14–18); pure Markdown + `references/security-roles.md`, no scripts. Applied PG 18 role-privilege verification (`rolsuper=f`, table ownership) on `portfolio_db`.
- `drizzle-best-practices` — Pure Markdown, explicit Drizzle `0.45.x` support + `references/migrations-workflow.md`. Applied versioned SQL `migrate` (never `push` in prod) + `__drizzle_migrations` idempotency check.
- `code-security` — Official Semgrep repo (beta); pure Markdown OWASP/auth/SQL/crypto coding guidelines. Applied parameterized Drizzle queries, password-before-mutation check, and strict TTY secret guard.
- `bash-defensive-patterns` — Pure Markdown + `references/details.md`, no scripts executed; read-only GitHub audit. Applied `set -uo pipefail`, `[[ ... ]]`, strict quoting, `command -v`, atomic locking, and FD hygiene in `portfolio.sh`.
- `xlsx` — Official Anthropic repo; read-only `SKILL.md` inspection, no scripts installed/executed. Informed read-only template protection, formula preservation, and `openpyxl` workflow rules in `AGENTS.md` §6.1 & `QA_Cycle_001`.
- `playwright-skill` — Read-only `SKILL.md` inspection; zero third-party scripts installed/executed. Applied golden rules (`getByRole`/`getByLabel`, web-first assertions, zero `waitForTimeout`, single-worker isolation, trace on retry).
- `web-design-studio` — Full read-only inspection of `SKILL.md`, `references/*`, `templates/*` (no edits applied). Tailwind/greenfield defaults conflict with pure-CSS tokens; `scripts/check_contrast.py` reused read-only in Stage 8C for WCAG contrast verification.

### 3.3 Task-Level Skills Discovery, Usage & Non-Selection Log

This log records concrete per-task Skill searches, applications, and justified non-selections starting with Phase 7 governance tightening (earlier Phase 0–6 selections are summarized in Section 3.2 without fabricating retroactive searches).

#### 2026-12-31 — T7.1 (`deploy-to-phone.ps1`)

- **Technical domain:** Windows -> Termux build & ARM64 deploy.
- **Sources searched:** Local installed Skills inventory (`context7-mcp`); live Context7 docs (`/vercel/next.js`, `/npm/cli`).
- **Candidates inspected:** `context7-mcp/SKILL.md`.
- **Outcome & application:** **Applied `context7-mcp`** to verify Next.js 16 standalone monorepo tracing and npm workspaces `npm ci` wipe behavior. _Transparency note:_ no external deployment-Skill search was run during T7.1 prior to the strengthened per-task discovery rule below.
- **Limitations:** Policy strengthening introduced immediately after T7.1; full per-task external discovery enforced from T7.2 onward.

#### 2026-12-31 — Policy Strengthening (Skills-First)

- **Technical domain:** Antigravity rules & Skills governance.
- **Sources searched:** Local/built-in Skills inventory; Antigravity Marketplace (`search_marketplace` with `skills`/`agents`/`governance` and `skill`/`rules`/`agent`).
- **Candidates inspected:** `agy-customizations/SKILL.md` (+ `docs/rules.md`, `docs/skills.md`), `skill-auditor/SKILL.md`.
- **Outcome & application:** **Selected & applied `agy-customizations`:** kept `AGENTS.md` concise well under the 24 KB/20k-token rule budget, aligned discovery roots (`.agents/skills/`, `~/.gemini/config/`, built-in, Marketplace), and avoided rule duplication. **Not selected:** `skill-auditor` (scoped to auditing standalone `SKILL.md` folders into `reports/`) and 5 unrelated Marketplace plugins (`n8n`, `flutter`, `data-agent-kit-plugin`, `google_maps_platform`, `robotics-planning-and-control`).
- **Limitations:** External `skills.sh`/GitHub search was unnecessary because official built-in `agy-customizations` directly documents Antigravity's own rule/skill system.

#### 2026-12-31 — T7.2 (Phone Deploy & PG Migrations)

- **Technical domain:** Termux ARM64 deploy, PostgreSQL 18 migrations, production secrets/2FA bootstrap.
- **Sources searched:** Local/workspace `.agents/` & built-in `<skills>`; Antigravity Marketplace (`postgres`/`drizzle`/`database`, `termux`/`android`/`deploy`, `security`/`auth`/`migration`); `skills.sh` web search; GitHub Agent Skills repos (`supabase/agent-skills`, `neondatabase/postgres-skills`, `honra-io/drizzle-best-practices`).
- **Candidates inspected:** `supabase-postgres-best-practices/SKILL.md`, `neondatabase/postgres-skills/skills/postgres-best-practices/SKILL.md` + `references/security-roles.md`, `honra-io/drizzle-best-practices/SKILL.md` + `references/migrations-workflow.md`, `context7-mcp/SKILL.md`.
- **Outcome & application:** **Selected & applied:** `neondatabase/postgres-skills` (PG 18 role-attribute audit `rolsuper=f`, non-superuser ownership verification on `portfolio_db`), `honra-io/drizzle-best-practices` (Drizzle `0.45.x` production `generate`+`migrate` workflow, avoiding `push`, verifying `drizzle.__drizzle_migrations` idempotency), and `context7-mcp`. **Not selected:** Marketplace plugins (`supabase`, `aiven`, `android-cli-plugin`, `auth0`, `orca-security`, etc. — cloud-managed/SDK-specific, not local Termux/PostgreSQL); no trustworthy dedicated Termux/PowerShell deploy Skill existed on `skills.sh`/GitHub.
- **Limitations:** Active `skills.sh` "LeaderboardCoup" supply-chain risk reinforced read-only direct GitHub inspection without installing unverified third-party packages.

#### 2026-12-31 — T7.2 (Owner 2FA Rotation CLI)

- **Technical domain:** TOTP 2FA secret rotation, recovery-code regeneration, PostgreSQL transaction safety.
- **Sources searched:** Local/built-in `<skills>` (`context7-mcp`); Antigravity Marketplace (`totp`/`2fa`/`authentication`); GitHub Agent Skills search (`semgrep/skills`, `MFA-example-coding`).
- **Candidates inspected:** `semgrep/skills/skills/code-security/SKILL.md`, `context7-mcp/SKILL.md` (`MFA-example-coding/skills` raw path returned 404).
- **Outcome & application:** **Selected & applied:** `semgrep/skills` `code-security` (parameterized Drizzle queries, password verification prior to credential mutation, zero CLI password flags, strict stdin+stdout TTY gate preventing log/chat leaks) and `context7-mcp` (`/yeojz/otplib` v13.6.0 & `/drizzle-team/drizzle-orm-docs` `db.transaction` atomicity). **Not selected:** Marketplace auth SaaS plugins (`auth0`, `clerk`, `firebase`, `docusign`, `google-cloud-developer` — third-party hosted IdPs, incompatible with local single-owner PostgreSQL auth).
- **Limitations:** Read-only inspection only; `MFA-example-coding/skills` path returned HTTP 404 and was not used.

#### 2026-12-31 — T7.2 (Final Audit & Closure)

- **Technical domain:** Read-only PostgreSQL 18 production metadata audit, 2FA test & milestone verification.
- **Sources searched:** Local `.agents/skills/` (empty), global `~/.gemini/config/skills/` (`skill-auditor`), built-in `<skills>`, Antigravity Marketplace (`postgres`, `security audit`, `testing`).
- **Candidates inspected:** Marketplace metadata for `supabase`, `clerk`, `aiven`, `boost`, `testmu-ai`; reused previously audited T7.2 Skills (`postgres-best-practices`, `code-security`).
- **Outcome & application:** **Reused T7.2 selected Skills:** `neondatabase/postgres-skills` (`postgres-best-practices`) and `semgrep/skills` (`code-security`) principles for strictly `BEGIN TRANSACTION READ ONLY` metadata-only PostgreSQL 18.6 verification with zero secret column selection and full test-coverage review. **Not selected (new):** Marketplace plugins (`supabase`, `clerk`, `aiven`, `testmu-ai` target external SaaS/cloud platforms; `boost` is a general multi-agent solver workflow unrelated to a narrow read-only DB audit) and `skill-auditor` (scoped to auditing standalone `SKILL.md` packages).
- **Limitations:** No new third-party Skill installation needed; no new library APIs introduced so no additional Context7 lookup was required.

#### 2026-12-31 — T7.3 (`portfolio.sh` lifecycle)

- **Technical domain:** Defensive Bash service controller, Termux process supervision, Nginx & `cloudflared`.
- **Sources searched:** Local `.agents/skills/` (empty), built-in `<skills>` (`context7-mcp`), Antigravity Marketplace (`bash`, `nginx`, `cloudflare`), `skills.sh` & GitHub Agent Skills search (`wshobson/agents`, `cloudflare/skills`).
- **Candidates inspected:** `wshobson/agents/.../bash-defensive-patterns/SKILL.md` + `references/details.md`, `cloudflare/skills/skills/cloudflare/SKILL.md`, Marketplace `cloudflare` plugin metadata.
- **Outcome & application:** **Selected & applied:** `bash-defensive-patterns` (`set -uo pipefail`, `[[ ... ]]`, strict quoting, `command -v`, `flock` mutual exclusion, explicit FD `9>&-` and `</dev/null` cleanup, idempotency, error-path testing) alongside `context7-mcp` (`/cloudflare/cloudflare-docs` tunnel flags/shutdown). **Not selected:** Marketplace `cloudflare` plugin and `cloudflare/skills` `cloudflare/SKILL.md` (scoped to Cloudflare Workers/Wrangler/R2/D1 cloud apps rather than local Termux `cloudflared` CLI supervision).
- **Limitations:** Read-only direct GitHub inspection only; no third-party Skill packages installed.

#### 2027-01-01 — Stage 8A (QA Governance & Baseline)

- **Technical domain:** QA documentation governance, Excel `.xlsx` template preservation, Vitest + PG 18 baseline.
- **Sources searched:** Local `.agents/skills/` (absent), global `~/.gemini/config/skills/` (`skill-auditor`, `web-design-studio`), built-in `<skills>` (`agy-customizations`), Antigravity Marketplace (`qa`/`xlsx`/`vitest`, `testing`/`excel`/`spreadsheet`), `skills.sh` & GitHub search (`anthropics/skills`).
- **Candidates inspected:** `agy-customizations/SKILL.md`, `anthropics/skills/skills/xlsx/SKILL.md`, Marketplace metadata (`boost`, `leapwork-play`, `mozark`, `clerk`, `testmu-ai`).
- **Outcome & application:** **Selected & applied:** `agy-customizations` (kept `AGENTS.md` §6.1 concise well below the `24 KB` rule budget) and `anthropics/skills` `xlsx` (read-only inspection informed formula/merge/validation/CF preservation and `openpyxl` recalculation notes in `AGENTS.md` §6.1). **Not selected:** Marketplace plugins (`boost`, `leapwork-play`, `mozark`, `clerk`, `testmu-ai` — third-party SaaS/cloud QA platforms or unrelated multi-agent wrappers); `skill-auditor`/`web-design-studio` (unrelated scope).
- **Limitations:** Neither `openpyxl` nor `exceljs` nor LibreOffice is currently installed locally (`python 3.13.1` + `pip` + `uv` are available for Stage 8B/8C). No new libraries added so no Context7 lookup was required.

> **Historical note:** A duplicate byte-identical copy of the Stage 8A row was removed during the Markdown documentation audit; all content is preserved above.

#### 2027-01-01 — Stage 8B (`T8.1` Fixes, Playwright E2E, `QA_Cycle_001`)

- **Technical domain:** Full-stack Playwright E2E, Next.js 16 runtime `metadataBase`, Excel `openpyxl` reporting, read-only `web-design-studio` audit.
- **Sources searched:** Local `.agents/skills/` (absent), global `~/.gemini/config/skills/web-design-studio/`, Antigravity Marketplace (`playwright`, `e2e`, `browser testing`), GitHub/Skills.sh search (`testdino-hq/playwright-skill`, `anthropics/skills`).
- **Candidates inspected:** `testdino-hq/playwright-skill/SKILL.md`, `web-design-studio/SKILL.md` + `references/{handoff,intake,quality-checklist,commands,anti-patterns,art-directions,layout-archetypes}.md` + `templates/brief.yaml`, Marketplace metadata (`leapwork-play`, `testmu-ai`, `mozark`).
- **Outcome & application:** **Selected & applied:** `testdino-hq/playwright-skill` (user-facing locators, web-first assertions, zero `waitForTimeout`, `baseURL`, isolated `portfolio_test` DB + temp media dir, `trace: "on-first-retry"`) and `anthropics/skills` `xlsx` (copied template -> edited copy via `uv run --with openpyxl`, preserved all formulas/merges/validations/CF). **Audited read-only:** global `web-design-studio` for post-8B polish compatibility. **Not selected:** Marketplace plugins (`leapwork-play`, `testmu-ai`, `mozark` — external SaaS/cloud testing platforms incompatible with self-hosted local E2E).
- **Limitations:** LibreOffice is not installed locally, so cached formula values are computed when opened in Excel/Sheets (all Excel formula strings verified intact programmatically).

#### 2027-01-01 — Stage 8C (`T8.2` Lighthouse, Contrast, `T8.3` Agentic/ARTEMIS)

- **Technical domain:** Live Lighthouse 13.9.1 audits, WCAG contrast audit, Agentic Browsing, ARTEMIS real-device mobile QA, `/api/health` PG readiness.
- **Sources searched:** Local `.agents/skills/` (absent), global `~/.gemini/config/skills/web-design-studio/`, Antigravity Marketplace (`lighthouse`/`accessibility`/`seo`, `agent-browser`/`browser`/`qa`), `skills.sh` & GitHub (`addyosmani/web-quality-skills`, `vercel-labs/agent-browser`), Context7 (`/drizzle-team/drizzle-orm-docs`).
- **Candidates inspected:** `addyosmani/web-quality-skills/skills/web-quality-audit/SKILL.md`, `vercel-labs/agent-browser/skills/agent-browser/SKILL.md`, `web-design-studio/scripts/check_contrast.py`, Marketplace metadata (`chrome-devtools-plugin`, `testmu-ai`, `semrush`, `whywontai`, `ai-puffer`, `browse`, `firecrawl`, `leapwork-play`, `mozark`).
- **Outcome & application:** **Selected & applied:** `web-quality-audit` (evidence-led Lighthouse 13.9.1 Desktop+Mobile baselines across 5 live routes separating runtime failures from code hypotheses), `web-design-studio/scripts/check_contrast.py` (read-only contrast verification across 22 token pairs + 16 resolved CSS pairs + UI boundaries), and `agent-browser` accessibility-tree philosophy (applied via Playwright Chromium `ariaSnapshot` exploratory script across 7 routes). **Not selected:** Marketplace plugins (external SaaS or uninstalled). **Read-only inspection only:** zero third-party packages installed.
- **Limitations:** Built-in `browser` subagent blocked by `LIM-002` (missing `DevToolsActivePort`); ARTEMIS blocked by `LIM-004` (Realme GT Neo 3 screen locked).

#### 2027-01-02 — Stage 8D (`BUG-006..BUG-010` Fixes & Targeted Visual Polish)

- **Technical domain:** Next.js 16 App Router favicon/metadata streaming, WCAG 1.4.11 non-text contrast, Core Web Vitals (`LCP`, `CLS`), Blueprint Light UI polish.
- **Sources searched:** Global `~/.gemini/config/skills/web-design-studio/` (`references/{handoff,quality-checklist,anti-patterns}.md`, `scripts/check_contrast.py`), Context7 (`/vercel/next.js`).
- **Candidates inspected:** `web-design-studio/references/handoff.md`, `quality-checklist.md`, `anti-patterns.md`, `scripts/check_contrast.py`.
- **Outcome & application:** **Applied `web-design-studio` checklists & script** strictly anchored to `docs/PROJECT_SPEC.md` §5 pure CSS tokens (no Tailwind / no `create-next-app`): 2-color inline SVG favicon (`icon.svg` + `favicon.ico`), hero drafting grid & metadata bar, refined empty-state wash & project-card hover lift, `27/27` text pairs + `3/3` border pairs passing `check_contrast.py`, and `0` hardcoded colors in `globals.css`.
- **Limitations:** Remaining Desktop `/cv` total CLS (`0.121`) originates strictly inside Chromium's built-in PDF viewer `<iframe>` plugin (`cumulativeLayoutShiftMainFrame = 0.000`).

#### 2027-01-02 — Stage 8E (Final Phase 8 Live Deploy, Lighthouse, Real-Device Mobile QA & `T8.4` Sign-Off)

- **Technical domain:** Production ARM64 deploy verification, live Lighthouse 13.9.1 audits, real-device Android Chrome mobile QA (ARTEMIS + ADB/UIAutomator2), Excel QA workbook reporting (`openpyxl`), and official course `docs/QA_REPORT.md` authoring.
- **Sources searched:** Local/built-in `<skills>` inventory, previously audited external Skills catalog (§3.2), and global `~/.gemini/config/skills/` (no new third-party dependencies or framework APIs added in Stage 8E).
- **Candidates inspected:** Reused previously audited `web-quality-audit` (`addyosmani/web-quality-skills`) and `xlsx` (`anthropics/skills/skills/xlsx/SKILL.md`); no new external `SKILL.md` installation required.
- **Outcome & application:** **Applied `web-quality-audit` methodology** (Stage 8C live vs Stage 8D local compiled vs Stage 8E live Lighthouse matrix separating application metrics from the 5.4 MB uncompressed test photo and `LIM-003` Quick Tunnel header) and **`xlsx` preservation rules** (copied pristine template -> filled `QA_Cycle_002_Phase8_Final_SignOff.xlsx` via `uv run --with openpyxl`, verified template SHA-256 and all `31/31` formula strings intact). **Not selected (new):** No new Marketplace plugins or third-party Skills needed because Stage 8E performed execution/reporting over already-built artifacts using existing verified tools (`deploy-to-phone.ps1`, Lighthouse CLI, ARTEMIS MCP, ADB, `ffmpeg`, `openpyxl`).
- **Limitations:** ARTEMIS Pro hit transient Gemini `429`/`503` retries and Flash hit the free-tier daily quota (`20 req/day` on `gemini-3.6-flash`); flows 5–7 were completed on the same Realme GT Neo 3 via ADB/UIAutomator2 with visual inspection of all `12` screenshots. No new library APIs introduced so no additional Context7 query was required.

---

## 4. Context7 Documentation Verification Log

### Phases 0–3

- **2026-12-28 — `/vercel/next.js`**
  - **Query focus:** Next.js 16 `output: 'standalone'` self-hosting, `server.js` `PORT`/`HOSTNAME`, `sharp` requirement, `images.unoptimized`.
  - **Decision:** Build Next.js standalone on Windows; deploy JS output + `public` + `.next/static` to Android ARM64 without copying Windows `node_modules`.
- **2026-12-28 — `/drizzle-team/drizzle-orm-docs`**
  - **Query focus:** `drizzle-orm/node-postgres` + programmatic `migrate()`.
  - **Decision:** Generate versioned SQL migrations on Windows (`drizzle-kit generate`) and apply programmatically on startup or via CLI on Android without native binaries.
- **2026-12-28 — `/cloudflare/cloudflare-docs`**
  - **Query focus:** Quick Tunnels (`trycloudflare.com`) limitations vs Named Tunnels.
  - **Decision:** Confirmed changing hostname, 200 concurrent request cap, no SSE; drove `PUBLIC_SITE_URL` runtime configuration and `CLOUDFLARE_TUNNEL_TOKEN` optional support for future custom domain.

### Phase 4 — Core Backend & Database

- **2026-12-30 — `/drizzle-team/drizzle-orm-docs`** (`T4.1`)
  - **Query focus:** `drizzle.config.ts`, `pgTable` array extraConfig (`index`, `uniqueIndex`, `check`, `pgEnum`, `references` `onDelete`), `drizzle({ client: pool })`.
  - **Decision:** Implemented 8-table PostgreSQL schema, relations, CHECK constraints, and generated `apps/api/drizzle/0000_initial_schema.sql` with verified Docker PG 18 integration tests.
- **2026-12-30 — `/yeojz/otplib`** (`T4.2`)
  - **Query focus:** `otplib` v13 functional API (`generateSecret`, `generate`, `verify`, `generateURI`, `epochTolerance`).
  - **Decision:** Implemented `TotpService` using verified v13 async API with ±30s `epochTolerance` window and AES-256-GCM at-rest secret encryption.
- **2026-12-30 — `/napi-rs/node-rs`** (`T4.2`)
  - **Query focus:** `@node-rs/argon2` `hash`, `verify`, `parseOptions`, `Algorithm.Argon2id`, `Version.V0x13`.
  - **Decision:** Implemented `PasswordService` with OWASP-compliant Argon2id parameters (`m=19456`, `t=3`, `p=1`) and `isolatedModules`-safe enum constants.
- **2026-12-30 — `/expressjs/express`** (`T4.3`)
  - **Query focus:** Express 5 `res.cookie`, `res.clearCookie`, numeric `trust proxy` hop count.
  - **Decision:** Implemented `HttpOnly`/`SameSite`/`Secure` cookie helpers with matching clear attributes and exact hop-count `trust proxy`.
- **2026-12-30 — `/express-rate-limit/express-rate-limit`** (`T4.3`)
  - **Query focus:** `rateLimit` v8 named export, `standardHeaders: "draft-8"`, `Retry-After`, custom JSON 429 `handler`.
  - **Decision:** Implemented tiered login, 2FA, and auth-session rate limiters with consistent HTTP `429` JSON + `Retry-After` responses.
- **2026-12-30 — `/drizzle-team/drizzle-orm-docs`** (`T4.4`)
  - **Query focus:** PostgreSQL `onConflictDoUpdate` upsert, `inArray` batching, multi-column `orderBy(asc/desc)`.
  - **Decision:** Implemented singleton `site_profile` upsert, deterministic ordering, and N+1-free batch media metadata queries in `content` and `projects` modules.
- **2026-12-30 — `/expressjs/multer`** (`T4.5`)
  - **Query focus:** `multer` v2 `diskStorage`, busboy `limits.fileSize` enforcement, `MulterError` (`LIMIT_FILE_SIZE`) handling and temp cleanup.
  - **Decision:** Implemented streaming disk-backed uploads into `MEDIA_STORAGE_DIR/.tmp`, zero-dependency 64-byte magic-byte validation, exclusive storage promotion, and RFC 9110 video Range streaming.
- **2026-12-30 — `/express-rate-limit/express-rate-limit`** (`T4.6`)
  - **Query focus:** Reused verified v8 `rateLimit` (`standardHeaders: "draft-8"`, `Retry-After`, JSON 429) alongside `supabase-postgres-best-practices` indexing.
  - **Decision:** Implemented public `POST /api/contact` submission with configurable contact rate limit, `Origin` check, optional `website` honeypot, and paginated `/api/admin/contact` inbox using `(is_read, created_at)` index.
- **2026-12-30 — `/mongodb/node-mongodb-native`** (`T4.7`)
  - **Query focus:** `MongoClientOptions` (`serverSelectionTimeoutMS`, `connectTimeoutMS`, `maxPoolSize`, `ServerApiVersion.v1`), heartbeat events, `ObjectId.isValid`, typed `findOneAndUpdate`.
  - **Decision:** Implemented isolated `MongoConnectionService` (4-state lifecycle, deduped lazy init, auto-recovery) and `cloud-demo` CRUD module on fixed `portfolio_cloud_demo_entries` with graceful `503` fallback and zero PostgreSQL coupling.

### Phases 5–6 — Frontend & Admin Panel

- **2026-12-30 — `/vercel/next.js`** (`T5.1`)
  - **Query focus:** `next/font/google` CSS `variable` option (`Space_Grotesk`, `IBM_Plex_Sans`), `display: "swap"`, App Router route groups.
  - **Decision:** Established `tokens.css` + `globals.css` Architectural Blueprint Light design system, `(public)` App Router route group separating public `SiteShell` from `/admin`, and Vitest+RTL component tests.
- **2026-12-30 — `/vercel/next.js`** (`T5.2`)
  - **Query focus:** App Router `dynamic = "force-dynamic"`, `fetch(..., { cache: "no-store" })`, `generateMetadata` `alternates.canonical`, `loading.tsx`/`error.tsx`.
  - **Decision:** Wired SSR Home (`/`), About (`/about`), and Skills (`/skills`) to Express loopback API with React `cache()` per-request dedupe, partial-failure resilience, and live standalone SSR smoke verification.
- **2026-12-30 — `/vercel/next.js`** (`T5.3`)
  - **Query focus:** Async `params`/`searchParams` Promises, `notFound()` HTTP 404 vs streamed `<Suspense>`/`loading.tsx` status-code semantics.
  - **Decision:** Implemented `/projects` gallery with technology filter and `/projects/[slug]` detail (image gallery lightbox, HTML5 video Range URL, documents), scoping `loading.tsx` so unknown slugs return genuine HTTP `404` + segment `not-found.tsx`.
- **2026-12-30 — `/vercel/next.js`** (`T5.4`)
  - **Query focus:** Same-origin API submission with Next.js `rewrites` / Nginx proxy, `generateMetadata` conditional `robots` (`noindex` when empty).
  - **Decision:** Implemented SSR `/contact` with accessible `ContactForm` reusing `@portfolio/shared` `contactSubmissionSchema` and direct `POST /api/contact`, plus SSR `/cv` using `/api/profile` + `HEAD /media/:id` metadata and `/media/:id?download=1`.
- **2026-12-30 — `/vercel/next.js`** (`T5.5`)
  - **Query focus:** `sitemap.ts` (`MetadataRoute.Sitemap`), `robots.ts` (`MetadataRoute.Robots`), `force-dynamic` metadata routes, JSON-LD `<script>` XSS escaping.
  - **Decision:** Consolidated central SEO & OG/Twitter helpers (`seo.ts`), XSS-escaped Schema.org JSON-LD (`json-ld.ts`, `JsonLdScript`), dynamic `/sitemap.xml` & `/robots.txt`, and expanded frontend component tests catching `Container` ARIA forwarding.
- **2026-12-30 — `/vercel/next.js`** (`T6.1`)
  - **Query focus:** App Router authentication DAL (`await cookies()` forwarding to external REST API, `redirect()`, route groups, layout vs page-level auth checks under Partial Rendering).
  - **Decision:** Implemented server-side `/admin` session verification (`admin-auth-server.ts`) in both `(workspace)/layout.tsx` and `(workspace)/page.tsx`, separated `/admin/login` from `(workspace)`, and built reusable CSRF-aware `AdminApiClient`.

### Phase 7 — Deployment & Termux Operations

- **2026-12-31 — `/vercel/next.js`** (`T7.1`)
  - **Query focus:** Monorepo `output: "standalone"` `server.js` relative path, `public`/`.next/static` copy requirements, `outputFileTracingExcludes["next-server"]`, and Turbopack `sharp` NFT.
  - **Decision:** Confirmed monorepo standalone outputs `apps/web/server.js` and empirically observed Next.js 16.5.3 Turbopack still traces `@img/sharp-win32-x64` even with `images.unoptimized: true`; implemented explicit stripping + zero-native-binary gate in `deploy-to-phone.ps1`.
- **2026-12-31 — `/npm/cli`** (`T7.1`)
  - **Query focus:** `npm ci --omit=dev --workspace` lockfile validation and workspace `node_modules` wipe behavior (`lib/commands/ci.js`).
  - **Decision:** Confirmed `npm ci` clears every workspace's `node_modules` after lockfile validation; structured the deploy bundle into `manifests/` (for Termux native ARM64 `npm ci`) and `runtime-artifacts/` (swapped after `npm ci` so `apps/web/node_modules` is never wiped).
- **2026-12-31 — `/drizzle-team/drizzle-orm-docs`** (`T7.2`)
  - **Query focus:** `drizzle-orm/node-postgres/migrator` `migrate()`, `drizzle.__drizzle_migrations` SQL hash tracking, idempotency on PostgreSQL 18 (`^0.45.4`).
  - **Decision:** Verified programmatic runtime migration behavior and applied `0000_initial_schema.sql` cleanly & idempotently to Termux PostgreSQL 18.6 `portfolio_db`.
- **2026-12-31 — `/napi-rs/node-rs`** (`T7.2`)
  - **Query focus:** `@node-rs/argon2` N-API native binding loading (`loadBinding`, `^2.2.2`) on Android ARM64.
  - **Decision:** Verified native `@node-rs/argon2-android-arm64` (`argon2.android-arm64.node`, 657,960 bytes) installed by Termux `npm ci` and executed live Argon2id `hash()`+`verify()` on Node 24 (`android/arm64`, ABI `137`).
- **2026-12-31 — `/yeojz/otplib`** (`T7.2` 2FA recovery)
  - **Query focus:** `otplib` v13.6.0 `verify`, `epochTolerance`, `generateSecret`, `generateURI` for in-place TOTP secret rotation.
  - **Decision:** Confirmed `TotpService.generateEnrollment()` + `verifyEncryptedSecret()` cleanly support atomic secret rotation without altering `owner_users.id` or `password_hash`.
- **2026-12-31 — `/drizzle-team/drizzle-orm-docs`** (`T7.2` 2FA recovery)
  - **Query focus:** PostgreSQL `db.transaction` atomic `update` + `delete` + `insert` rollback semantics (`^0.45.4`).
  - **Decision:** Implemented `rotateOwnerTwoFactor` inside a single `db.transaction` serialized by `pg_advisory_xact_lock(742001)`, verified with live Docker PG 18 rollback and session-revocation tests.
- **2026-12-31 — `/cloudflare/cloudflare-docs`** (`T7.3`)
  - **Query focus:** `cloudflared` tunnel run parameters, readiness metrics, `SIGTERM` shutdown, and `$TUNNEL_TOKEN` env support (`2026.11.0`).
  - **Decision:** Verified graceful `SIGTERM` handling and `$TUNNEL_TOKEN` environment-variable passing (avoiding CLI `--token` exposure in `ps`) in `scripts/deployment/portfolio.sh`.

### Phase 8 — Testing, QA & Readiness

- **2027-01-01 — `/microsoft/playwright`** (`T8.1`)
  - **Query focus:** `webServer` array/options, `env` merge behavior, `globalSetup`, `APIRequestContext`, `setInputFiles` (`1.66.1`).
  - **Decision:** Configured root `playwright.config.ts` launching isolated `e2e/support/start-e2e-stack.mjs` (compiled API + Next.js standalone + streaming proxy) against `portfolio_test` and temp media dir.
- **2027-01-01 — `/vercel/next.js`** (`BUG-005`)
  - **Query focus:** App Router root layout `generateMetadata()`, dynamic `metadataBase`, runtime `process.env` evaluation (`16.5.3` / current canary docs).
  - **Decision:** Replaced static `export const metadata` with `export const dynamic = "force-dynamic"` + `generateMetadata()` in `apps/web/src/app/layout.tsx` and isolated `formatFileSize` into `apps/web/src/lib/format.ts`.
- **2027-01-01 — `/drizzle-team/drizzle-orm-docs`** (Stage 8C)
  - **Query focus:** Raw SQL `db.execute(sql\`SELECT 1\`)`probe on`node-postgres` (`^0.45.4`).
  - **Decision:** Implemented real lightweight PostgreSQL readiness ping with timeout and safe `degraded`/`unavailable` fallback in `GET /api/health` (`apps/api/src/modules/health/health.routes.ts`), verified live on Docker PG 18 and Realme GT Neo 3.
- **2027-01-02 — `/vercel/next.js`** (Stage 8D — `BUG-006`, `BUG-007`)
  - **Query focus:** App Router `icon.svg` / `favicon.ico` metadata file conventions and `htmlLimitedBots` disabling streaming metadata so `<meta name="description">` emits inside `<head>`.
  - **Decision:** Added `apps/web/src/app/icon.svg` + `favicon.ico` and set `htmlLimitedBots: /.*/` in `apps/web/next.config.ts`. Verified `cvHeadHasMetaDesc=true`, `BP=100`, and `SEO=100` across all 8 local compiled Lighthouse runs.

---

## 5. Key Process & Architectural Decisions

### 5.1 Build on Windows, Run on Android ARM64

Confirmed via npm registry that `@next/swc-android-arm64` stopped at Next.js 13.2.4 (2023), while Next.js 16.5.3 ships SWC binaries only for Windows/macOS/Linux. Therefore, Next.js standalone and Express TypeScript are compiled on Windows; backend production dependencies are installed natively on Termux (`npm ci --omit=dev`), where `pg`, `drizzle-orm`, `mongodb`, `otplib`, and `@node-rs/argon2` (`@node-rs/argon2-android-arm64`) are verified compatible.

### 5.2 Modular Monolith over Microservices

Single repository (`apps/web`, `apps/api`, `packages/shared`) with npm workspaces (available on both Windows and Termux) and clear SOLID module boundaries inside Express.

### 5.3 Preserved Security Governance Hook

Retained the verified `.agents/hooks.json` + `.agents/hooks/git-secret-guard.mjs` PreToolUse hook from the repository cleanup to prevent accidental secret staging or destructive Git operations.

### 5.4 PostgreSQL Security Hardening

Replaced legacy `trust` authentication on the phone with `scram-sha-256` on loopback TCP (`127.0.0.1/32`, `::1/128`) and `peer` on local Unix socket for Termux admin (`u0_a388`), with a dedicated non-superuser `portfolio_app` role and CSPRNG password stored solely in `~/portfolio/config/.env` (`chmod 600`).

### 5.5 Android Phantom Process Killer Investigation

Verified via `dumpsys activity settings` (`max_phantom_processes=32`) and `dumpsys activity processes` (`PhantomProcessRecord` tracking Termux's `bash`) that Android 14 monitors Termux child processes. Confirmed Realme ColorOS blocks `adb shell settings put global` without `WRITE_SECURE_SETTINGS`; documented the official Developer Options toggle ("Disable child process restrictions") in `docs/DEPLOYMENT.md` rather than attempting any unauthorized system bypass.

### 5.6 Canonical T6.2 Scope Alignment & Single-Client Reuse

Aligned T6.2 with `docs/TASKS.md` (Dashboard, Profile & About, Default SEO, Skills, and CV management) while keeping Projects CRUD (`T6.3`), general Media Manager (`T6.3`), Contact Inbox (`T6.4`), and MongoDB Atlas Cloud Demo (`T6.4`) strictly out of scope. All T6.2 views reuse `AdminApiClient` (`T6.1`) and `@portfolio/shared` Zod schemas with zero new dependencies and zero backend auth/schema changes.

### 5.7 Projects CRUD & Local Media Manager Integration (`T6.3`)

Implemented `/admin/projects` and `/admin/media` directly over the existing T4.4/T4.5 backend endpoints (`POST /api/admin/media/upload`, `PUT /api/admin/projects/:id/media`, `PATCH/DELETE /api/admin/media/:id`) via `AdminApiClient` (`FormData` + CSRF), preserving server-side 64-byte magic-byte validation, HTTP `Range` video previewing, draft isolation, and in-use CV/OG deletion guards with zero backend changes or extra dependencies.

### 5.8 Contact Inbox & Isolated MongoDB Atlas Demo UI (`T6.4`)

Completed the final Phase 6 administrative views (`/admin/messages` and `/admin/cloud-demo`) over existing T4.6/T4.7 endpoints, reusing `AdminApiClient`, `@portfolio/shared` Zod schemas (`cloudDemoStatusResponseSchema`, `createCloudDemoEntrySchema`, `updateCloudDemoEntrySchema`), and server-side `requireServerAdminSession()`. Verified graceful Atlas `disabled`/`unavailable` degradation without touching PostgreSQL and completed all 4 Phase 6 tasks (`T6.1`–`T6.4`).

### 5.9 Two-Stage Windows -> Termux Pure-JS Deploy Pipeline (`T7.1`)

Finalized `scripts/deployment/deploy-to-phone.ps1` around verified Next.js 16.5.3 Turbopack, npm workspaces, and Termux GNU `tar 1.35` behavior:

- Strips host-traced `sharp` / `@img/sharp-win32-x64` from Next.js standalone and enforces a zero-native-binary/zero-secret staging gate.
- Separates `manifests/` from `runtime-artifacts/` so Termux preserves native Android ARM64 `~/portfolio/app/node_modules` across code-only deploys (re-running `npm ci --omit=dev --workspace=@portfolio/api --workspace=@portfolio/shared` only when manifests change, `@node-rs/argon2` ARM64 check fails, or `-ForceReinstallDeps` is passed) and swaps standalone `apps/web/node_modules` strictly after `npm ci`.
- Packages with `--format=gnutar` (eliminating `bsdtar` `LIBARCHIVE.creationtime` warnings on Termux GNU `tar`), transferring via `adb push` + `run-as com.termux` pipe with bit-exact SHA-256 verification.

### 5.10 Strengthened Skills Discovery, Evaluation & Evidence Policy (2026-12-31)

Expanded `AGENTS.md` Section 4 and `docs/AI_PROCESS.md` Section 3 to enforce continuous per-task Skill discovery across local/built-in, Antigravity Marketplace, `skills.sh`, and maintained official GitHub repositories, mandatory `SKILL.md` inspection prior to adoption, practical execution alongside Context7 version-specific docs, objective evidence-based justification whenever no Skill is selected, strict anti-fabrication rules, and a standardized 6-item per-task Skills report — without altering application architecture, MVP scope, or implementation code.

### 5.11 Realme GT Neo 3 Live Deploy, Secrets, PG 18 Migrations & 2FA Bootstrap (`T7.2`)

Deployed the full pure-JS monorepo to `~/portfolio/app` on Realme GT Neo 3 via `scripts/deployment/deploy-to-phone.ps1` (also fixing PowerShell 5.1 empty-line logging in `Write-Info` caught during live `npm ci`). Verified native Android ARM64 `@node-rs/argon2-android-arm64` install and repeat-deploy `PRESERVE_NATIVE_ARM64`, generated CSPRNG `SESSION_SECRET`/`CSRF_SECRET`/`TOTP_ENCRYPTION_KEY` directly on the phone inside `~/portfolio/config/.env` (`chmod 600`), and applied `0000_initial_schema.sql` cleanly & idempotently to PostgreSQL 18.6 `portfolio_db` (all 8 tables + 2 enums owned by non-superuser `portfolio_app`).

Following interactive Owner bootstrap and in-place atomic 2FA rotation in Termux TTY, verified production metadata read-only (`BEGIN TRANSACTION READ ONLY` via `psql` on `portfolio_db` + `pg_isready` on `127.0.0.1:5432`): 1 Owner account (`portfolio_admin`), `totp_enabled=true`, non-null encrypted TOTP secret (never selected or printed), 10/10 unused recovery codes matching the rotation timestamp, and 0 active sessions.

### 5.12 In-Place Owner 2FA Rotation CLI (`owner:reset-2fa:prod`)

Added minimal atomic `rotateOwnerTwoFactor()` + interactive CLI `apps/api/src/cli/reset-owner-2fa.ts` to recover from exposed TOTP/recovery credentials without deleting or recreating the Owner account or resetting the password. Enforces password verification, explicit `ROTATE` confirmation, zero CLI password flags, and interactive TTY on both `stdin` and `stdout` so fresh secrets can only render on the Owner's local terminal; atomically replaces `totp_secret_encrypted`, deletes all prior `owner_recovery_codes`, inserts 10 fresh hashes, and revokes active `sessions`.

### 5.13 Termux Service Controller Hardening & Lifecycle Verification (`T7.3`)

Live baseline inspection of `~/portfolio.sh` on Realme GT Neo 3 uncovered three concrete issues: sourcing `.env` in the parent shell leaked backend secrets (`DATABASE_URL`, `SESSION_SECRET`, `CSRF_SECRET`, `TOTP_ENCRYPTION_KEY`, `MONGODB_URI`) into `next-server` and `cloudflared` process environments, `status` printed stale Quick Tunnel URLs from `cloudflared.log` while `STOPPED`, and concurrent starts lacked mutual exclusion while `stop` lacked controller-owned PID command verification. Hardened `scripts/deployment/portfolio.sh` with per-service subshell secret isolation, `$TUNNEL_TOKEN` env passing for future Named Tunnels, `flock` concurrency locking with daemon FD `9>&-` cleanup, `node`/`next-server`/`cloudflared` PID command validation, fail-fast readiness checks, and verified all 15 lifecycle checks live on Realme GT Neo 3 via ADB/Termux.
