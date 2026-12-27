# Feature Registry & Backlog (`FEATURES.md`)

> **Last Updated:** 2026-12-27  
> **Canonical Sources of Truth:** [PROJECT_SPEC.md](./PROJECT_SPEC.md) · [GLOSSARY.md](./GLOSSARY.md) · [ADR 0001](./docs/adr/0001-realme-gt-neo-3-termux-primary-server.md) · [ADR 0002](./docs/adr/0002-view-only-media-and-native-browser-pdf.md) · [TASKS.md](./TASKS.md)

This document tracks confirmed v1 features, explicitly deferred v2+ roadmap items, and unapproved ideas. **Confirmed requirements** are always kept strictly separate from **deferred** or **unapproved proposals**.

**Status Legend:** `Completed` · `In Progress` · `Planned` · `Deferred (v2+)` · `Proposed (Unapproved)` · `Excluded`  
**Priority Legend:** `P0` (Critical Foundation) · `P1` (Core v1 Scope) · `P2` (Important v1 Polish) · `P3` (Future / Optional)

---

## 1. Confirmed v1 Features

### 1.1. Core Platform, Database & Operations
| ID | Feature | Priority | Status | Spec / ADR Ref | Related Task(s) | Dependencies / Notes |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `F-CORE-01` | Single-process modular monolith (`Fastify 5` + `@astrojs/node` SSR middleware + `React 19`) with Zod env validation and graceful shutdown | `P0` | Completed | `Q15`, `S1` | Task 1 | Pure-JS prod runtime verified (`0` native binaries) |
| `F-CORE-02` | Local structured rotating application & HTTP logging (`Pino` + `pino-roll`) with automatic secret/credential redaction | `P0` | Completed | `Q2.4`, `S1` | Task 1, Task 2 | No external monitoring/log SaaS in v1 |
| `F-CORE-03` | PostgreSQL + Drizzle ORM data layer, version-controlled SQL migrations, and pure-JS production migration runner (`db:migrate:prod`) | `P0` | Completed | `S1`, `D1–D5` | Task 2, Task 3, Task 4 | 16 domain/auth tables + 6 enums verified (`0000`, `0001`); advisory-locked `runMigrations` |
| `F-OPS-01` | Autonomous non-root Termux production deployment on Realme GT Neo 3 (`Node 24` + `PostgreSQL 18.6` + `Nginx` + existing Cloudflare Tunnel) | `P0` | Planned | `Q2.1–Q2.3`, `S1 #4`, `ADR 0001` | Task 10 | Blocked on Tasks 4–9 and owner phone-change approval |
| `F-OPS-02` | PC-independent startup/recovery scripts and DB connection retry on device reboot | `P1` | Planned | `Q2.1`, `S1 #9`, `ADR 0001` | Task 2 (retry), Task 10 (scripts) | Android 14 FBE unlock boundary applies to `Termux:Boot` |
| `F-OPS-03` | Native Linux server / mini-PC deployment portability without Docker or rewrite | `P1` | Planned | `Q2`, `S1 #9`, `ADR 0001` | Tasks 1–10 | Maintained continuously across all tasks |
| `F-OPS-04` | Operational health endpoint (`GET /api/health`) reporting service and DB connectivity without exposing secrets | `P1` | Completed | `Q2.4` | Task 1, Task 2 | Live and covered by integration tests |

### 1.2. Authentication & Security
| ID | Feature | Priority | Status | Spec / ADR Ref | Related Task(s) | Dependencies / Notes |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `F-AUTH-01` | 4-role DB model (`OWNER`/`ADMIN`/`EDITOR`/`VIEWER`) with concurrency-safe single-`OWNER` invariant (`users`, `roles`, `user_roles`) and deliberate `--bootstrap-owner` CLI | `P0` | Completed | `Q10`, Task 4, [SECURITY.md](./docs/SECURITY.md) | Task 4 | Independently reviewed & verified; granular `ADMIN`/`EDITOR`/`VIEWER` CMS permissions open before Task 6 |
| `F-AUTH-02` | Argon2id password hashing (Node `>= 24.7.0` built-in `node:crypto.argon2`, zero native npm addons) and strict 15-min HS256 JWT access tokens (`jose`) + `GET /api/auth/me` | `P0` | Completed | `Q10`, `S1`, Task 4 | Task 4 | On-device Termux OpenSSL Argon2id check remains unverified until Task 10 |
| `F-AUTH-03` | Cookie-only 7-day opaque refresh tokens (`HttpOnly`, `Secure` in prod, `SameSite=Strict`, `Path=/api/auth`) with pessimistic rotation, family tracking, and reuse revocation | `P0` | Completed | `Q10`, Task 4 | Task 4 | Verified under concurrent refresh and refresh+logout races against PostgreSQL |
| `F-AUTH-04` | Explicit CSRF origin & Fetch Metadata (`Sec-Fetch-Site`, `Sec-Fetch-Mode` allowlist, `rawHeaders` duplicate checks, `Origin`, `Referer`) + `@fastify/helmet` | `P0` | Completed | Task 4, [SECURITY.md](./docs/SECURITY.md) | Task 4 | Nonce-based CSP deferred to Tasks 7–8 |
| `F-AUTH-05` | TOCTOU-safe, two-tier bounded in-memory login rate limiter (client IP + normalized email + anti-spoofing `TRUST_PROXY=loopback`) | `P0` | Completed | `Q10`, Task 4 | Task 4 | In-memory single-process scope (resets on restart) |

### 1.3. Media Storage & View-Only Viewing Policy
| ID | Feature | Priority | Status | Spec / ADR Ref | Related Task(s) | Dependencies / Notes |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `F-MED-01` | Private local filesystem storage separated from DB metadata, with per-file and aggregate storage quotas | `P0` | Planned | `Q6`, `ADR 0002` | Task 5 | Respects phone storage and Cloudflare 100 MB request cap |
| `F-MED-02` | Server-side magic-byte MIME validation (`file-type`) for images, short `MP4`/`WebM` videos, and PDFs | `P0` | Planned | `Q6`, `S1` | Task 5 | Never rely solely on file extensions; pin `file-type` in Task 5 |
| `F-MED-03` | Embedded local short `MP4`/`WebM` video delivery with HTTP `Range` support (view-only, no download UI) | `P1` | Planned | `Q6`, `D3`, `ADR 0002` | Task 5 | Strict per-file size limits |
| `F-MED-04` | Standard browser inline PDF viewing (`Content-Disposition: inline`, no custom PDF viewer, no download UI) for `Primary CV` and `Supporting Documents` | `P1` | Planned | `Q6`, `Q7`, `Q8`, `ADR 0002` | Task 5, Task 7 | No server-side PDF-to-HTML conversion |
| `F-MED-05` | `Project Presentation` (PDF-only in v1) with server- and client-enforced `allowDownload` flag (default `false`) and inherited parent `Publication Status` | `P1` | Planned | `Q6`, `Q16`, `D2`, `D3`, `S2`, `ADR 0002` | Task 5, Task 6, Task 7 | `Draft` parent assets/presentations/docs must return `404` publicly |

### 1.4. Admin CMS & Contact Inbox
| ID | Feature | Priority | Status | Spec / ADR Ref | Related Task(s) | Dependencies / Notes |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `F-CMS-01` | Structured CMS CRUD for `Projects` (`0..1` `Project Category`, `0..N` `Skills`, GitHub/Live Demo links, `Project Assets`, `Project Presentations`) | `P1` | Planned | `Q11`, `D2–D4` | Task 6 | Depends on Tasks 4 & 5 |
| `F-CMS-02` | Structured CMS CRUD for `Project Categories` and `Skills` (auxiliary lookup entities without `Publication Status`) | `P1` | Planned | `Q11`, `D2`, `D4` | Task 6 | Deleting a `Project Category` sets `projects.category_id = NULL` |
| `F-CMS-03` | Structured CMS CRUD for `Experience Entries` and universal `Education Entries` (`Degree`, `Course`, `Certification`, `Award`) with `0..N` `Supporting Document` PDFs | `P1` | Planned | `Q8`, `Q11`, `D1`, `D2` | Task 6 | Depends on Tasks 4 & 5 |
| `F-CMS-04` | Direct singleton management for `Primary CV` (upload/replace/remove PDF) and `Site Profile` (`Home`, `About` bio, `Contact` links, default SEO metadata) | `P1` | Planned | `Q7`, `Q11`, `D2` | Task 6 | Direct update without draft-versioning |
| `F-CMS-05` | `Publication Status` (`Draft` / `Published`) workflow for `Project`, `Education Entry`, and `Experience Entry` | `P1` | Planned | `Q11`, `D2` | Task 6 | `Draft` hidden from public pages, catalogs, APIs, and `sitemap.xml` |
| `F-CMS-06` | React 19 Admin CMS interface (structured editors, no drag-and-drop page builder) | `P1` | Planned | `Q11`, `S1` | Task 6 | Served under protected admin routes (`noindex`) |
| `F-CNT-01` | Public `Contact` form submission stored locally as `Contact Message` records | `P1` | Planned | `Q9`, `D5` | Task 6, Task 7 | No external SMTP or CAPTCHA in v1 |
| `F-CNT-02` | Built-in local anti-spam (strict input validation, hidden `honeypot` field, server-side rate limiting) | `P1` | Planned | `Q9` | Task 6 | Depends on Task 4 rate limiting |
| `F-CNT-03` | Admin CMS `Contact Message` inbox (`New`, `Read`, manual `Replied`, `Archived` workflow) | `P1` | Planned | `Q9`, `D5` | Task 6 | Depends on Task 4 |

### 1.5. Public Portfolio Sections (6 Confirmed Sections, English Only in v1)
| ID | Feature | Priority | Status | Spec / ADR Ref | Related Task(s) | Dependencies / Notes |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `F-PUB-01` | `Home` page introducing owner positioning, featured work, and fast navigation for HR, technical reviewers, and clients | `P1` | Planned | `Q4`, `Q5` | Task 7 | Minimal SSR scaffold exists from Task 1 |
| `F-PUB-02` | `Projects` catalog (category & skill presentation/filtering) and dedicated `Project Details` pages with media gallery, presentations, and external links | `P1` | Planned | `Q4`, `Q5`, `Q6`, `D3`, `D4` | Task 7 | Published projects only; `Draft` returns `404` |
| `F-PUB-03` | `About` page integrating bio/summary, grouped `Skills`, and published `Experience Entries` | `P1` | Planned | `Q5`, `D2` | Task 7 | Not split into separate top-level pages |
| `F-PUB-04` | `Education` page presenting published `Education Entries` (`Degree`, `Course`, `Certification`, `Award`) and inline `Supporting Document` PDFs | `P1` | Planned | `Q5`, `Q8`, `D1` | Task 7 | Standalone awards/certifications supported |
| `F-PUB-05` | `CV` page rendering the single `Primary CV` PDF inline via native browser viewing, or a clean empty state when none is uploaded | `P1` | Planned | `Q5`, `Q7`, `Q8`, `ADR 0002` | Task 7 | View-only (no download button) |
| `F-PUB-06` | `Contact` page presenting owner contact links (`GitHub`, `LinkedIn`, `Email`) and the anti-spam contact form | `P1` | Planned | `Q5`, `Q9` | Task 7 | Submits to local CMS inbox |

### 1.6. Visual Design, Space-Inspired Motion & Accessibility
| ID | Feature | Priority | Status | Spec / ADR Ref | Related Task(s) | Dependencies / Notes |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `F-VIS-01` | Cohesive space-inspired Light & Dark design system using Modern CSS, CSS Modules, and CSS-variable tokens | `P1` | Planned | `Q13`, `S1` | Task 1 (base tokens), Task 7 | No mandatory Tailwind CSS v4 |
| `F-VIS-02` | Mobile-First responsive layouts with purposeful mobile adaptations (avoiding unadapted heavy desktop effects) | `P1` | Planned | `Q13` | Task 7 | Verified across viewports |
| `F-VIS-03` | Selective GSAP 3 scroll choreography (parallax, multi-directional reveals, orbital project layouts, floating/glass panels, subtle particles) | `P2` | Planned | `Q13`, `S1` | Task 7 | Pin lean GSAP 3 plugins in Task 7; use `gsap-*` skills |
| `F-VIS-04` | Full `prefers-reduced-motion` experience, progressive enhancement, and keyboard/screen-reader accessibility | `P1` | Planned | `Q13`, `S1` | Task 1 (base CSS), Task 7, Task 8 | Use `gsap.matchMedia()` |

### 1.7. SEO & Search Visibility (Dedicated Public Requirements Area)
| ID | Feature | Priority | Status | Spec / ADR Ref | Related Task(s) | Dependencies / Notes |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `F-SEO-01` | **Crawling & Indexing Controls:** Indexable public portfolio routes; strict `noindex`/`nofollow` headers & meta on Admin CMS, auth, and technical/API routes; original CV PDF indexing not required | `P1` | Planned | `Q8`, `D2` | Task 8 | `Draft` URLs return `404` and never leak into indexable responses |
| `F-SEO-02` | **URL Structure & Canonicals:** Clean, readable, slug-based public URLs and self-referencing canonical `<link>` tags derived from configurable `PUBLIC_SITE_URL` | `P1` | Planned | `Q2.3`, `Q8` | Task 1 (base), Task 7, Task 8 | Works with any free or custom hostname |
| `F-SEO-03` | **Titles & Metadata:** Unique per-page `<title>` and `<meta name="description">`, project-level `seoTitle`/`seoDescription` overrides, and `Site Profile` fallback defaults | `P1` | Planned | `Q8`, `Q11` | Task 7, Task 8 | Schema fields already present in `projects` and `site_profile` |
| `F-SEO-04` | **Sitemap & Robots:** Dynamic `GET /sitemap.xml` listing only published public pages (excluding `Draft` records and admin routes) and `GET /robots.txt` referencing the sitemap | `P1` | Planned | `Q8`, `D2` | Task 8 | Generated from live DB + `PUBLIC_SITE_URL` |
| `F-SEO-05` | **Structured Data (Schema.org JSON-LD):** Semantic JSON-LD markup (e.g., `Person`, `WebSite`, `CreativeWork` / `SoftwareSourceCode`, `BreadcrumbList`) on public pages | `P2` | Planned | `Q8` | Task 8 | Validated against Schema.org vocabulary |
| `F-SEO-06` | **Open Graph & Social Previews:** Complete Open Graph (`og:title`, `og:description`, `og:type`, `og:url`, `og:image`) and social preview tags for public pages and projects | `P1` | Planned | `Q8` | Task 1 (base), Task 8 | Ensure project cover image fallback works cleanly |
| `F-SEO-07` | **Accessibility & Core Web Vitals:** Semantic HTML5 landmarks, alt text enforcement, focus visibility, and Core Web Vitals optimization (LCP, INP, CLS) | `P1` | Planned | `Q8`, `Q13` | Task 7, Task 8 | Audit via `web-quality-audit` skill |
| `F-SEO-08` | **Rendering Strategy, Performance & International SEO Readiness:** Astro 7 SSR HTML delivery with selective React 19 islands, plus non-blocking externalized UI copy dictionaries and clean routing so future v2+ multilingual URLs and `hreflang` can be added without refactoring | `P1` | Planned | `Q14`, `S1` | Task 1 (SSR), Task 7, Task 8 | English only in v1; `hreflang` activates only if v2+ adds locales |

### 1.8. Built-In Lightweight Analytics
| ID | Feature | Priority | Status | Spec / ADR Ref | Related Task(s) | Dependencies / Notes |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `F-ANL-01` | Cookie-free, privacy-friendly page view and project popularity tracking (daily rotating salted visitor hash, no raw IP storage, `Referer` capture) | `P2` | Planned | `Q12` | Task 9 | Requires new DB migration; no external analytics SaaS |
| `F-ANL-02` | Basic bot/crawler filtering and bounded DB growth (daily aggregated rollups / retention pruning) | `P2` | Planned | `Q12` | Task 9 | Protects smartphone storage |
| `F-ANL-03` | Compact Analytics dashboard inside Admin CMS showing visits, top projects, traffic sources, and time-series trends | `P2` | Planned | `Q12` | Task 9 | Depends on Tasks 6 & 9 |

---

## 2. Deferred Roadmap Items (Explicitly Placed on v2+, Not Approved for v1)

Do **not** implement these items or introduce premature v1 abstractions/dependencies for them without explicit owner approval:

| ID | Feature | Priority | Status | Spec Ref | Notes / Trigger to Reconsider |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `F-V2-01` | Interactive `Project Presentations` (e.g., sandboxed HTML decks or Markdown slides) | `P3` | Deferred (v2+) | `Q6`, `S2`, `ADR 0002` | PDF-only in v1; no `Reveal.js` or iframe presentation infra now |
| `F-V2-02` | `Publications / Blog` section & CMS editor | `P3` | Deferred (v2+) | `Q5` | Explicitly excluded from v1 (no schema/routes now) |
| `F-V2-03` | Multi-language content management, localized routes, and international SEO (`hreflang`, translated metadata) | `P3` | Deferred (v2+) | `Q14` | v1 maintains non-blocking copy dictionaries and clean routes |
| `F-V2-04` | Multi-CV catalog (multiple role-targeted resumes) | `P3` | Deferred (v2+) | `Q7` | v1 keeps single `Primary CV` singleton (`primary_cv`) |
| `F-V2-05` | Multi-user RBAC (`Editor` role & user-management UI) | `P3` | Deferred (v2+) | `Q10` | v1 keeps single `Owner` account with clean auth model |
| `F-V2-06` | Free permanent custom hostname / domain setup on Cloudflare Tunnel | `P3` | Deferred (v2+) | `Q2.3` | Supported via `PUBLIC_SITE_URL` whenever owner chooses a hostname |
| `F-V2-07` | Optional root-level power/charge-limit automation on Realme GT Neo 3 | `P3` | Deferred (v2+) | `Q2.2`, `Q17` | Strictly optional if safe rooting path emerges later |
| `F-V2-08` | Optional Chrome DevTools Plugin integration for automated Lighthouse 13+ traces | `P3` | Deferred (v2+) | `S5` | Reconsider during Task 8 if deeper trace auditing is needed |

---

## 3. Proposed / Unapproved Ideas

> *No unapproved feature proposals are currently pending.*  
> When new feature ideas arise during development, record them here as `Proposed (Unapproved)` with rationale and open questions; never treat them as confirmed v1 scope until explicitly approved by the owner and recorded in [PROJECT_SPEC.md](./PROJECT_SPEC.md).

---

## 4. Permanently Excluded / Dropped Legacy Concepts

Recorded for historical clarity so excluded items from [Developer Portfolio- promt (2).md](./Developer%20Portfolio-%20promt%20%282%29.md) are not re-introduced:

- **Universal AI Development Toolkit:** Permanently excluded (project kickoff).
- **Strict Academic MERN / MongoDB Stack Requirement:** Dropped (`Q1`, `S1`).
- **Swappable Multi-Concept Design Engine / Theme Marketplace:** Dropped in favor of one cohesive space-inspired Light/Dark identity (`Q13`).
- **Microservices Architecture (`AI Integration`, `Document Processing`, `Notification`, `Search`):** Excluded from v1 (`Q15`).
- **External SMTP, Third-Party CAPTCHA, Cloud DB/Storage, External Backup/Monitoring SaaS, Paid Hosting/Domain:** Excluded from v1 (`Q2.1–Q2.4`, `Q9`, `ADR 0001`).
- **Custom PDF Viewer & Server-Side Document Conversion (e.g., PPTX-to-PDF):** Excluded (`Q8`, `S2`, `ADR 0002`).
