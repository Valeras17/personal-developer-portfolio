# Personal Developer Portfolio

A visually immersive, space-inspired personal Full Stack Developer Portfolio with a self-contained Admin CMS, designed to run on a dedicated Realme GT Neo 3 home server (Android 14 / Termux) while remaining cleanly portable to a conventional Linux server or mini-PC.

---

## Project Status

- **Current Phase:** Preparation Complete (`V.A.L.E.R.A. Forge` Complete: Q1–Q17, D1–D6, Read-Only Phone Inventory, and S1–S5 Approved & Verified — Ready for Implementation).
- **Key Confirmed Scope for v1:**
  - **Target Audience:** (A) HR & recruiters, (B) Technical specialists & employers, (C) Potential clients.
  - **Public Sections (6):** `Home`, `Projects` (+ `Project Details`), `About` (with Skills & Experience), `Education` (with supporting PDF documents), `CV` (single primary PDF viewed natively in browser), and `Contact` (links + contact form).
  - **Media & Viewing Policy:** Local images, size-capped local MP4/WebM demo videos, PDF-only `Project Presentation` items in v1 (interactive formats deferred to v2+ with no v1 abstractions/dependencies), native browser PDF viewing (no custom PDF viewer, no server-side conversion), view-only policy without download buttons for CVs/media, plus per-presentation server-enforced `allowDownload` flag (default off) controlling download of the original uploaded PDF.
  - **Admin CMS:** Single protected `Owner` account, structured CMS across all 6 v1 sections (`Publication Status` `Draft`/`Published` for `Project`, `Education Entry`, and `Experience Entry`; direct updates for singleton sections/settings), local `Contact Message` inbox (`New`/`Read`/`Replied`/`Archived`) with built-in anti-spam, and lightweight cookie-free built-in analytics.
  - **Visual Direction:** One cohesive, distinctive, space-inspired interactive identity (Light & Dark CSS-token themes, Mobile-First, advanced scroll/parallax/orbital/glass/particle choreography, strict `prefers-reduced-motion` and Core Web Vitals guardrails).
  - **Architecture & Hosting:** Single-process modular monolith, English-only public v1 with non-blocking i18n extensibility, full public SEO, **fully autonomous non-root Termux production environment** on dedicated Realme GT Neo 3 (all app code, PostgreSQL 18, media, PDFs, and rotating logs stored and run locally on the phone with zero PC, Docker, or external storage/DB runtime dependencies; exposed via existing Cloudflare Tunnel with home IP hidden; PC-independent restart recovery; clean native portability to a conventional Linux server or mini-PC).

---

## Technology Stack (Approved Direction — S1; Exact Versions To Be Pinned During Environment Setup)

- **Runtime & Language:** Node.js 24 LTS + TypeScript (strict)
- **Backend / Modular Monolith Host:** Fastify 5 (single Node.js production process behind existing Nginx + Cloudflare Tunnel)
- **Database & ORM:** PostgreSQL 18 + Drizzle ORM + `pg` (100% pure JS/TS production runtime running autonomously on the phone; no Docker required; Windows PC is strictly for development, building, and deploying updates)
- **Public SSR & Interactive UI:** Astro 7 (`@astrojs/node` official middleware mode inside Fastify, with `passthroughImageService()` to avoid native `sharp` runtime binaries on Termux) + React 19 (interactive islands & Admin CMS)
- **Styling & Motion:** Modern CSS, CSS Modules, CSS-variable design tokens (no mandatory Tailwind CSS v4) + GSAP 3 (selected plugins only)
- **Presentations (S2 — Approved):** PDF-only in v1 using standard browser PDF viewing (no `Reveal.js`, Markdown/HTML presentations, iframe-based interactive rendering, or server-side conversion; `allowDownload` controls downloading the original uploaded PDF).

*(Development-time Agent Skills `S3` live in `.agents/skills/`, the `PreToolUse` safety hook `S4` lives in `.agents/hooks.json`, and existing Context7 MCP + native Antigravity subagents cover `S5` — all strictly development-time on Windows, never deployed to the Realme GT Neo 3 server; see [PROJECT_SPEC.md](./PROJECT_SPEC.md).)*

---

## Setup, Run & Testing

*Not yet initialized — application scaffolding will begin after requirements sign-off, capability research, and component approval are complete.*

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
