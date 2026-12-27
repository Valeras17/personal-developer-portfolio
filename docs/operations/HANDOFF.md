# Operational Handoff & Environment Reference (`docs/operations/HANDOFF.md`)

> **Last Updated:** 2026-12-28  
> **Purpose:** Concise operational transfer summary for starting any new Antigravity session cleanly without duplicating canonical specs, rules, or trackers. Always verify live `git status`, `git log -n 5`, and [TASKS.md](../project-management/TASKS.md) at session start.

---

## 1. Repository & Git Operational State

- **Workspace Path (Windows Dev PC):** `C:\dev\personal-developer-portfolio`
- **Canonical Branch:** `main`
- **Remote:** `origin` -> `https://github.com/Valeras17/personal-developer-portfolio.git` (active and synced)
- **Git Policy:** See [AGENTS.md](../../AGENTS.md) Section 7 — ordinary fast-forward `git push origin main` is authorized after substantial completed & verified logical tasks; force-push, remote deletion, `reset --hard`, `clean -fd`, and secret staging remain strictly prohibited and guarded by [git-secret-guard.mjs](../../.agents/hooks/git-secret-guard.mjs).
- **Intentionally Untracked User Reference Files (Never Stage):**
  - `Developer Portfolio- promt (2).md`
  - `V.A.L.E.R.A. Forge.md`
- **Local Gitignored Runtime/Build Paths:** `.env`, `node_modules/`, `dist/`, `.astro/`.

---

## 2. Local Windows PostgreSQL Dev Environment

Docker on the Windows dev machine is strictly an optional local development convenience — never a production dependency.

- **Container:** `portfolio-dev-postgres` (`postgres:17-alpine`, `127.0.0.1:55432 -> 5432`, role `portfolio_user`)
- **Databases:**
  - `personal_portfolio_dev` — Dedicated dev database (`0000` and `0001` migrations applied).
  - `personal_portfolio_test` — Isolated test database for Vitest integration suites (`TEST_DATABASE_URL`).
  - `portfolio_dev` — **Pre-existing legacy Spring Boot/Flyway database. NEVER modify, migrate, or drop it.**
- **Local `.env` Reminder:** Keep credentials exclusively in gitignored `.env` (never print or commit). Before running `npm start` locally, ensure `.env` sets a strong `JWT_ACCESS_SECRET` (`>= 32` chars) and `TRUST_PROXY=false` or `TRUST_PROXY=loopback` (wildcard `TRUST_PROXY=true` is rejected).
- **Strict Local DB Rules:** Do not install another PostgreSQL instance, do not upgrade/recreate `portfolio-dev-postgres`, and never destroy existing databases/volumes.

---

## 3. Production Host Boundaries (Realme GT Neo 3 — Android 14 / Termux)

- **Autonomous Production Server ([ADR 0001](../adr/0001-realme-gt-neo-3-termux-primary-server.md)):** Dedicated non-root Realme GT Neo 3 (`arm64-v8a`, ~11.2 GiB RAM, 175 GB free on `/data`, native Termux `Node 24.22.3`, `PostgreSQL 18.6-1`, `Nginx 1.31.8`, `Cloudflared 2026.11.0`; see [PROJECT_SPEC.md](../../PROJECT_SPEC.md) Section 2.2).
- **Strict Phone Restrictions:**
  - **Do NOT install, update, remove, reconfigure, restart, or deploy anything on the Realme GT Neo 3** until Task 11 with explicit separate owner authorization.
  - **Do NOT repeat hardware/load benchmarks** or replace the existing Cloudflare Tunnel.
  - Live on-device verification of Termux `node:crypto.argon2` / OpenSSL support and `npm ci --omit=dev` belongs to Task 11.

---

## 4. Current Position & Immediate Next Step

- **Completed Through:** Task 6 (Local private media storage outside public/Astro roots, pinned pure-JS `@fastify/multipart`/`file-type`/`range-parser`/`content-disposition`, lossless JPEG/PNG/WebP EXIF stripping, SVG/active-PDF blocking, streaming `.part` cleanup, advisory-locked aggregate storage quotas, HTTP `Range` video streaming, `ADR 0002` view-only & `allowDownload` enforcement, `OWNER`-only `/api/admin/media/*` endpoints, and `47/47` passing tests).
- **Immediate Next Functional Task:** **Task 7 — Admin CMS Backend API, React 19 Structured UI & Contact Inbox** (follow the 6-step Capability-First Discovery Workflow in [AGENTS.md](../../AGENTS.md) Section 2 before writing custom code).
- **Open Owner Decision Before Task 7:** Confirm granular CMS & media permissions for `ADMIN`, `EDITOR`, and `VIEWER` ([AUTH_AND_SECURITY.md](../security/AUTH_AND_SECURITY.md) Section 2 & Section 10). Task 6 applied the smallest safe policy (`OWNER`-only on `/api/admin/media/*`).
- **Task 7 Media Consistency Note:** Deleting a parent `Project` or `Education Entry` cascades child media DB rows (`ON DELETE CASCADE`), so Task 7 parent-delete services must collect child `storageKey`s before DB deletion and unlink disk files via `PrivateMediaStorage.deleteStoredFile()` after commit.

---

## 5. New-Session Startup Checklist

1. Read [AGENTS.md](../../AGENTS.md) (automatically injected by Antigravity), [TASKS.md](../project-management/TASKS.md), [FEATURES.md](../project-management/FEATURES.md), [BUGS.md](../project-management/BUGS.md), and the canonical doc relevant to your task ([PROJECT_SPEC.md](../../PROJECT_SPEC.md), [GLOSSARY.md](../../GLOSSARY.md), [MIGRATIONS.md](../database/MIGRATIONS.md), or [AUTH_AND_SECURITY.md](../security/AUTH_AND_SECURITY.md)).
2. Verify live repository state read-only (`git status --short --branch`, `git log --oneline -n 5`, `git remote -v`).
3. Follow the mandatory 6-step Capability-First Discovery Workflow before implementing substantial work, keep trackers updated, and verify before committing/pushing to `origin/main`.
