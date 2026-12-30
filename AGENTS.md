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

- **Skills-first (continuous):** Before starting a new specialized technical domain (UI design, React/Next.js, PostgreSQL, MongoDB, testing, QA/Agentic Browsing), inspect relevant local/official Skills (`SKILL.md`), verify source reputation and security, apply them, and record significant selections in `docs/AI_PROCESS.md`. Never blindly install unverified third-party Skills.
- **Context7 (mandatory for version-dependent APIs):** Before implementing, configuring, or debugging library/framework behavior (Next.js, Express, Drizzle, PostgreSQL drivers, MongoDB driver, `otplib`, Cloudflare, Playwright), resolve the library ID (`resolve-library-id`) and query current docs (`query-docs`). Never fabricate APIs or claim a lookup that did not occur.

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
- **Documentation hygiene:** Maintain only the approved documentation set (`AGENTS.md`, `README.md`, `docs/{PROJECT_SPEC,ARCHITECTURE,TASKS,BUGS,BACKLOG,DEPLOYMENT,AI_PROCESS}.md`, and `docs/QA_REPORT.md` in Phase 8). Keep documents accurate and avoid duplicates.

---

## 7. Task Management & Git Workflow

- `docs/TASKS.md` is the **single source of truth** for execution progress. Do not create a duplicate `PROGRESS.md`.
- Maintain **one clearly marked active task** (`[IN PROGRESS]`). Mark completed tasks with `- [x] ~~Task description~~` only after verification passes.
- **Context management per task:** Read `AGENTS.md` -> read active task in `docs/TASKS.md` -> read only relevant spec/architecture sections -> load relevant Skill/Context7 docs -> implement -> verify -> update `docs/TASKS.md`.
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
