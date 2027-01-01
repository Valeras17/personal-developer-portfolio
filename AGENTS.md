# AGENTS.md — Authoritative Project Rules

This file is the single permanent rulebook for the **Personal Developer Portfolio** project. Follow these rules on every task. Detailed requirements live in [docs/PROJECT_SPEC.md](docs/PROJECT_SPEC.md), technical design in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), deployment procedures in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md), and live progress in [docs/TASKS.md](docs/TASKS.md).

---

## 1. Project Goal & Strict MVP Scope

- Deliver a finished, functional, secure, responsive, English-language Full-Stack Developer Portfolio deployed on a real **Realme GT Neo 3** (Android 14 / Termux) behind Cloudflare Tunnel, satisfying the approved course assignment and Definition of Done.
- **Product first, zero overengineering:** Build only what serves the approved MVP in `docs/PROJECT_SPEC.md`. Do not introduce microservices, Redis, Kubernetes, message queues, external media hosting (R2/S3/Stream), AI chatbots, multi-role RBAC, or cross-database sync.
- **Backlog discipline:** Record any non-MVP ideas in `docs/BACKLOG.md`. Never implement Backlog items without explicit user approval.
- **Language policy:** All communication with the user is in **Russian**. All code, comments, identifiers, commits, prompts, and technical documentation are in **English**.

---

## 2. Fixed Technology Decisions (Do Not Reopen)

- **Frontend (`apps/web`):** Next.js (App Router), React, TypeScript.
- **Backend (`apps/api`):** Node.js 24, Express 5, TypeScript, REST API.
- **Shared (`packages/shared`):** Shared TypeScript types and Zod validation schemas.
- **Package Manager:** `npm` (npm workspaces — consistent across Windows dev and Termux Android runtime).
- **Primary Database:** PostgreSQL 18 (Drizzle ORM + versioned SQL migrations; Docker on Windows dev, Termux PostgreSQL on Android production).
- **Additional Cloud Database:** MongoDB Atlas (isolated admin "Cloud Database Demo" CRUD module; core site must work gracefully when Atlas is unavailable).
- **Media Storage:** Local filesystem (`MEDIA_STORAGE_DIR`, outside Git) with metadata in PostgreSQL and HTTP `Range` support for short local demo videos.
- **Production Entry Point:** Existing Termux `nginx` reverse proxy (`127.0.0.1:8081`) exposed through `cloudflared` tunnel, managed via `~/portfolio.sh`.

---

## 3. Architecture & SOLID Principles

- **Modular monolith:** Maintain clear separation between `apps/web`, `apps/api`, and `packages/shared`.
- **SOLID:** Apply Single Responsibility, Open/Closed, Liskov Substitution, Interface Segregation, and Dependency Inversion pragmatically.
- **Backend module layering:** `routes -> controllers -> services -> repositories` per domain module (`auth`, `content`, `projects`, `media`, `contact`, `settings`, `cloud-demo`). Avoid unnecessary abstraction layers without concrete benefit.
- **Input validation:** Validate every external input on the backend with Zod (`packages/shared`). Never treat frontend validation as a security boundary.
- **Portability:** Keep `apps/web` and `apps/api` free of Android-specific coupling so the app can run on any standard Linux host.

---

## 4. Skills-First & Context7 Mandatory Policies

Skills and Context7 serve distinct, complementary roles: **Skills** provide specialized workflows and operational procedures; **Context7** provides up-to-date, version-specific library and framework documentation. Use both together whenever a task benefits from them.

### 4.1 Mandatory Skills Discovery, Evaluation & Practical Usage

Skill discovery is continuous across the entire project lifecycle — never a one-time setup step. A Skill selected for an earlier task does not automatically cover unrelated future domains.

For every specialized technical task (e.g., UI/UX, React/Next.js, Express, PostgreSQL, MongoDB, auth/security, media streaming, SEO, accessibility, Windows -> Termux deployment, testing, Playwright, Lighthouse/Chrome DevTools, Agentic Browsing, ARTEMIS mobile QA):

1. **Identify technical domains:** Determine which technical domains are involved and what specialized Skills could materially improve implementation, configuration, or verification.
2. **Search established sources:** Check available local/workspace (`.agents/skills/`), global (`~/.gemini/config/`), and built-in Skills first, then search relevant external sources already approved by project policy: **Antigravity Marketplace**, **Skills.sh** (`https://skills.sh/`), maintained GitHub Agent Skills repositories, and official framework/tool vendor repositories.
3. **Inspect `SKILL.md` before selection or installation:** Read the actual `SKILL.md` instructions (and inspect any bundled scripts or dependencies) of promising candidates. Evaluate relevance, instruction quality, maintenance, target compatibility, security, and practical usefulness. Never blindly install or execute unverified third-party Skills; avoid unnecessary installations; load Skills progressively on demand; create a project-local Skill only when a repeatable workflow has no suitable existing Skill.
4. **Apply selected Skills in practice:** Follow the procedures, constraints, and verification steps of selected Skills during actual execution — do not treat discovery as a reporting-only checkbox.
5. **Justify non-selection objectively:** If no Skill is selected for a specialized task, explain objectively which sources were searched, which candidates were inspected, and why none provided sufficient practical value, compatibility, or trustworthiness for the task. Generic statements such as "no Skill was needed" are prohibited.
6. **Strict anti-fabrication & evidence honesty:** Never invent searches, inspected files, available Skills, selection decisions, or practical usage. Explicitly separate verified actions from assumptions and genuine access, compatibility, security, or availability limitations.
7. **Mandatory per-task Skills report & logging:** Include a concise Skills report in every specialized task summary covering:
   - Relevant technical domain(s).
   - Sources actually searched.
   - Promising Skills discovered and inspected.
   - Selected Skills and how they were applied (if any).
   - Specific objective reasons if no Skill was selected.
   - Any genuine access, compatibility, security, or availability limitations.

   Record significant Skill searches, selections, practical usage, and justified non-selections in `docs/AI_PROCESS.md`.

### 4.2 Context7 — Mandatory Version-Specific Documentation

- Before implementing, configuring, or debugging library/framework behavior (Next.js, React, Express, Drizzle, PostgreSQL drivers, MongoDB driver, `otplib`, `@node-rs/argon2`, `multer`, `express-rate-limit`, npm CLI, Cloudflare, Playwright, etc.), resolve the library ID (`resolve-library-id`) and query current docs (`query-docs`) with the installed/target version when applicable.
- If Context7 is unavailable, consult the official library documentation and report the limitation. Never fabricate APIs or claim a Context7 lookup that did not occur.

---

## 5. Security & Environment Protection

- **Never commit secrets:** Keep `.env`, credentials, private keys, runtime uploads, logs, and database dumps out of Git. Never print secrets or tunnel tokens in chat or reports. (Enforced by `.agents/hooks/git-secret-guard.mjs`.)
- **Authentication:** Single Owner account; Argon2id hashing (`@node-rs/argon2`); TOTP 2FA (`otplib`); hashed single-use recovery codes; PostgreSQL-backed `HttpOnly`, `Secure` (behind proxy), `SameSite=Lax` sessions; CSRF protection; rate limiting on auth and contact routes.
- **File uploads:** Magic-byte MIME verification, safe UUID filenames, strict size caps, path traversal protection.
- **Network boundaries:** PostgreSQL (`5432`), Express (`4000`), and Next.js (`3000`) bind strictly to `127.0.0.1`. Only Nginx (`8081`) is exposed via Cloudflare Tunnel.
- **Build & Android compatibility:** Build Next.js standalone and Express TypeScript on Windows. **Never copy Windows `node_modules` or native binaries to Android.** Install Android production dependencies natively on Termux or deploy pure-JS artifacts verified for ARM64.
- **Termux preservation:** Never reinstall Termux, reset PostgreSQL blindly, or wipe user configuration without verified backup and justification.

---

## 6. Coding, Testing & Evidence-Based Development

- **Evidence-based completion:** Never mark a task complete merely because code was written. Run typecheck, lint, unit/integration/E2E tests, or runtime verification as required by the task's acceptance criteria. Never fabricate test results.
- **Code quality:** Keep modules focused, strongly typed (no `any` leaks at boundaries), and formatted with Prettier + checked with ESLint. Never leak internal error stack traces to public API responses.
- **Documentation hygiene:** Maintain only the approved documentation set (`AGENTS.md`, `README.md`, `docs/{PROJECT_SPEC,ARCHITECTURE,TASKS,BUGS,BACKLOG,DEPLOYMENT,AI_PROCESS}.md`, `docs/QA_REPORT.md` in Phase 8, and structured QA cycle artifacts under `docs/qa/`). Keep documents accurate and avoid duplicates.

### 6.1 Permanent QA Documentation & Template Governance

- **Directory layout (`docs/qa/`):**
  - `docs/qa/templates/` — read-only original QA templates (including `03_STP_STR_Release_Template.xlsx`).
  - `docs/qa/reports/` — single flat directory (no nested per-cycle subfolders) for all filled QA cycle Excel workbooks.
  - `docs/qa/unit-tests/` — single flat directory for milestone unit & integration test cycle reports in Markdown, synchronized with QA cycles rather than generated on every ad-hoc test run.
- **Read-only template rule:** **Never modify any original template inside `docs/qa/templates/`.** Always copy the template into `docs/qa/reports/` first and edit only the copy.
- **Sequential naming convention:**
  - QA cycle workbooks: `docs/qa/reports/QA_Cycle_001_<scope>.xlsx`, `QA_Cycle_002_<scope>.xlsx`, etc.
  - Milestone unit/integration test reports: `docs/qa/unit-tests/Unit_Test_Cycle_001_<scope>.md`, `Unit_Test_Cycle_002_<scope>.md`, etc.
- **Strict truthfulness rule:** Never fabricate test results, defect counts, coverage, or sign-offs. Unexecuted checks must use the template's exact unexecuted value (`Not Run`, `Blocked`, `Pending`, or `N/A`, depending on the sheet).
- **Template integrity & styling rules (`03_STP_STR_Release_Template.xlsx`):**
  - Preserve all existing Excel formulas (`[Auto]` and `Total` cells), merged cells (always write values strictly to the top-left cell of a merged range), Data Validation dropdowns, and built-in Conditional Formatting rules. Never overwrite formula cells with hardcoded values and never manually color entire rows.
  - Populate dropdown columns strictly with the template's exact allowed values so native status color-coding triggers automatically:
    - `STP (Test Plan)`: Scope (`In Scope`, `Out of Scope`), Priority (`High`, `Medium`, `Low`), Gate Status (`Met`, `Not Met`, `Pending`).
    - `RTM (Traceability)`: Priority (`Must`, `Should`, `Could`), Automated? (`Yes`, `Partial`, `No`), Execution Status (`Pass`, `Fail`, `Blocked`, `Not Run`).
    - `STR (Test Report)`: Release Decision (`GO`, `CONDITIONAL GO`, `NO-GO`). Map defect counts from `docs/BUGS.md` and test counts from automated/manual suites while keeping all `[Auto]` and `Total` formulas intact.
    - `Release Go-No-Go`: Status (`Done`, `In Progress`, `Blocked`, `N/A`).
  - If extra custom summary cells outside built-in Conditional Formatting need status emphasis, style **status cells only** using the restrained palette: Green (`Pass`/`Done`/`Met`/`GO`), Red (`Fail`/`Not Met`/`NO-GO`/Critical), Yellow (`Blocked`/`Pending`/`CONDITIONAL GO`/Warning), Neutral gray (`Not Run`/`N/A`).
- **Complementary QA layers & final report:** Unit tests, live API/DB integration tests, Playwright E2E, Lighthouse/Chrome DevTools, Agentic Browsing, and ARTEMIS real-device mobile verification complement one another — none replaces the others. `docs/QA_REPORT.md` (`T8.4`) remains the final course-submission QA summary referencing these cycle artifacts.

---

## 7. Task Management & Git Workflow

- `docs/TASKS.md` is the **single source of truth** for execution progress. Do not create a duplicate `PROGRESS.md`.
- Maintain **one clearly marked active task** (`[IN PROGRESS]`). Mark completed tasks with `- [x] Task description` (without strikethrough) only after verification passes.
- **Context management per task:** Read `AGENTS.md` -> read active task in `docs/TASKS.md` -> read only relevant spec/architecture sections -> discover, evaluate, and apply relevant Skills (Section 4.1) & query Context7 docs (Section 4.2) -> implement -> verify -> update `docs/TASKS.md` and `docs/AI_PROCESS.md` (when significant) -> report verification and Skills evidence.
- **Git hygiene:**
  1. Check `git status` and branch (`main`) before starting a task.
  2. Never stage unrelated files or secrets.
  3. After every verified logical task, review the diff, update `docs/TASKS.md`, and create a clear conventional commit.
  4. After every completed, verified major phase, push normally (`git push origin main`).
  5. Never force-push (`--force`, `--force-with-lease`), rewrite shared history, or run destructive `git reset --hard` / `git clean -fd`.

---

## 8. Mandatory Stopping Conditions

1. Stop and ask the user **only** when a genuine blocker cannot be resolved through inspection, documentation, or sound engineering judgment.
2. When both the **Product DoD** and **Assignment DoD** (defined in `docs/PROJECT_SPEC.md` and `docs/TASKS.md`) are fully verified:
   - Verify clean Git state and push the final milestone.
   - Update `docs/TASKS.md` status to `MVP COMPLETE / READY FOR SUBMISSION`.
   - Deliver the final summary and **stop development**. Do not start Backlog items without explicit user approval.
