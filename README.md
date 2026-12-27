# Personal Developer Portfolio

A visually immersive, space-inspired personal Full Stack Developer Portfolio with a self-contained Admin CMS, designed to run on a dedicated Realme GT Neo 3 home server (Android 14 / Termux) while remaining cleanly portable to a conventional Linux server or mini-PC.

---

## Project Status

- **Current Phase:** Stage 7 Complete (`grill-with-docs` & `domain-modeling` under V.A.L.E.R.A. Forge; discovery Q1–Q17 and domain refinement D1–D6 confirmed) — ready for Post-Interview Read-Only Phone Inventory Audit and Stage 8 Capability & Tech Stack Research.
- **Key Confirmed Scope for v1:**
  - **Target Audience:** (A) HR & recruiters, (B) Technical specialists & employers, (C) Potential clients.
  - **Public Sections (6):** `Home`, `Projects` (+ `Project Details`), `About` (with Skills & Experience), `Education` (with supporting PDF documents), `CV` (single primary PDF viewed natively in browser), and `Contact` (links + contact form).
  - **Media & Viewing Policy:** Local images, size-capped local MP4/WebM demo videos, native browser PDF viewing (no custom PDF viewer, no heavy document conversion), view-only policy without download buttons for CVs/media, plus per-presentation CMS download toggle (default off).
  - **Admin CMS:** Single protected `Owner` account, structured CMS across all 6 v1 sections (`Publication Status` `Draft`/`Published` for `Project`, `Education Entry`, and `Experience Entry`; direct updates for singleton sections/settings), local `Contact Message` inbox (`New`/`Read`/`Replied`/`Archived`) with built-in anti-spam, and lightweight cookie-free built-in analytics.
  - **Visual Direction:** One cohesive, distinctive, space-inspired interactive identity (Light & Dark CSS-token themes, Mobile-First, advanced scroll/parallax/orbital/glass/particle choreography, strict `prefers-reduced-motion` and Core Web Vitals guardrails).
  - **Architecture & Hosting:** Modular monolith, English-only public v1 with non-blocking i18n extensibility, full public SEO, non-root Termux baseline on dedicated Realme GT Neo 3 behind existing Cloudflare Tunnel (home IP hidden, zero paid domain/external services), local rotating logs only, and Linux/mini-PC portability.

---

## Technology Stack

*Not yet selected — technology stack, database, frontend framework, animation libraries, Skills, and Hooks will be researched and proposed in Stage 8 following the post-interview read-only phone environment inventory audit (see [PROJECT_SPEC.md](./PROJECT_SPEC.md)).*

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
| [skills-lock.json](./skills-lock.json) | Lockfile tracking project-local Agent Skills installed in `.agents/skills/`. |
