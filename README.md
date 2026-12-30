# Personal Developer Portfolio

A modern, responsive, full-stack personal developer portfolio built with **Next.js (App Router)**, **Express.js**, **TypeScript**, **PostgreSQL (Drizzle ORM)**, and an isolated **MongoDB Atlas** cloud integration — designed for self-hosted production deployment on a real **Realme GT Neo 3** (Android 14 / Termux) behind **Cloudflare Tunnel** while remaining fully portable to standard Linux/Docker environments.

> **Current Status:** Phase 3 Complete — Project Foundation & Architecture Verified (ready for Phase 4: Core Backend & Database).

---

## Architecture Overview

```text
personal-developer-portfolio/
├── apps/
│   ├── web/               # Next.js 16 (App Router, React 19, TypeScript)
│   └── api/               # Express 5 REST API (Node.js 24, TypeScript)
├── packages/
│   └── shared/            # Shared TypeScript types and Zod validation schemas
├── docs/
│   ├── PROJECT_SPEC.md    # Approved MVP product & visual specification
│   ├── ARCHITECTURE.md    # Modular monolith architecture & security boundaries
│   ├── TASKS.md           # Phased execution plan & live progress tracker
│   ├── BUGS.md            # Defect log and verification record
│   ├── BACKLOG.md         # Post-MVP future enhancements
│   ├── DEPLOYMENT.md      # Realme GT Neo 3 / Termux / Cloudflare / local setup
│   └── AI_PROCESS.md      # AI-assisted engineering process, Skills & Context7 log
├── scripts/
│   ├── development/       # Local development helpers
│   └── deployment/        # Windows -> Termux build/deploy scripts & controller template
├── .agents/               # Antigravity safety hooks (git-secret-guard)
├── AGENTS.md              # Authoritative project rules
├── docker-compose.yml     # Local PostgreSQL 18 for Windows/Linux development
└── package.json           # npm workspaces root
```

---

## Technology Stack

- **Frontend:** Next.js 16, React 19, TypeScript, CSS design tokens (`Space Grotesk` + `IBM Plex Sans`), Mobile-First responsive layout
- **Backend:** Node.js 24, Express 5, TypeScript, Zod validation, `helmet`, `express-rate-limit`
- **Primary Database:** PostgreSQL 18 + Drizzle ORM (versioned SQL migrations)
- **Additional Cloud Database:** MongoDB Atlas (isolated admin CRUD demo; optional — core app operates cleanly when unavailable)
- **Authentication:** Single-owner Argon2id password hashing (`@node-rs/argon2`), TOTP 2FA (`otplib`), hashed recovery codes, PostgreSQL-backed `HttpOnly` sessions, CSRF protection
- **Media Storage:** Local configurable filesystem directory with PostgreSQL metadata and HTTP `Range` video streaming
- **Testing & QA:** Vitest, Supertest, Playwright, Lighthouse / Chrome DevTools, ARTEMIS real-device testing

---

## Prerequisites (Local Development)

- **Node.js** `>= 20.9.0` (verified on Node `24.x`) and **npm** `>= 10`
- **Docker Desktop** (for local PostgreSQL 18 via `docker-compose.yml`) or a local PostgreSQL 18 installation
- Optional: MongoDB Atlas free-tier connection string (`MONGODB_URI`) to test the isolated Cloud Database Demo module

---

## Local Installation & Execution

### 1. Clone and install dependencies

```bash
git clone https://github.com/Valeras17/personal-developer-portfolio.git
cd personal-developer-portfolio
npm install
```

### 2. Configure environment variables

```bash
cp .env.example .env
```

Edit `.env` with your local PostgreSQL credentials and development session secret (never commit `.env`).

### 3. Start local PostgreSQL (Docker)

```bash
docker compose up -d
```

### 4. Build shared package and run development servers

```bash
npm run build --workspace=@portfolio/shared
npm run dev
```

- Web application: `http://127.0.0.1:3000`
- Express API: `http://127.0.0.1:4000` (health check: `http://127.0.0.1:4000/api/health`)

### 5. Run verification checks (typecheck, lint, tests, production build)

```bash
npm run typecheck
npm run lint
npm run test
npm run build
```

---

## Documentation Index

- [AGENTS.md](AGENTS.md) — Permanent rules, security boundaries, and Git workflow
- [docs/PROJECT_SPEC.md](docs/PROJECT_SPEC.md) — Approved MVP product requirements & visual design specification
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — System architecture, SOLID boundaries, database and media design
- [docs/TASKS.md](docs/TASKS.md) — Complete task breakdown and live completion status
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — Real-device Realme GT Neo 3 / Termux / PostgreSQL / Cloudflare setup
- [docs/AI_PROCESS.md](docs/AI_PROCESS.md) — AI tools, audited Skills, Context7 lookups, and conversation links
- [docs/BUGS.md](docs/BUGS.md) — Known issues and verification log
- [docs/BACKLOG.md](docs/BACKLOG.md) — Explicitly deferred post-MVP enhancements
