# Feature Registry & Backlog (`FEATURES.md`)

> **Last Updated:** 2026-12-28  
> **Canonical Sources of Truth:** [PROJECT_SPEC.md](../../PROJECT_SPEC.md) · [GLOSSARY.md](../../GLOSSARY.md) · [ADR 0001](../adr/0001-realme-gt-neo-3-termux-primary-server.md) · [ADR 0002](../adr/0002-view-only-media-and-native-browser-pdf.md) · [TASKS.md](./TASKS.md)

This document tracks confirmed v1 features, planned future requirements, deferred v2+ roadmap items, and unapproved proposals. Confirmed scope is always strictly separated from deferred or unapproved ideas; full technical specifications live in the canonical documents linked above.

**Status Legend:** `Completed` · `In Progress` · `Planned` · `Deferred (v2+)` · `Proposed (Unapproved)` · `Excluded`  
**Priority Legend:** `P0` (Critical Foundation) · `P1` (Core v1 Scope) · `P2` (Important v1 Polish) · `P3` (Future / Optional)

---

## 1. Confirmed v1 Features

### 1.1. Core Platform, Database & Operations
| ID | Feature | Priority | Status | Spec / ADR Ref | Related Task(s) | Dependencies / Notes |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `F-CORE-01` | Single-process modular monolith (`Fastify 5` + `@astrojs/node` SSR middleware + `React 19`) with Zod env validation and graceful shutdown | `P0` | Completed | `Q15`, `S1` | Task 1 (`fd423c2`) | Pure-JS prod runtime verified (`0` native binaries) |
| `F-CORE-02` | Local structured rotating application & HTTP logging (`Pino` + `pino-roll`) with automatic secret, URL, and DB-error redaction | `P0` | Completed | `Q2.4`, `S1` | Task 1, Task 4 (`6e49f23`) | No external monitoring/log SaaS in v1 |
| `F-CORE-03` | PostgreSQL + Drizzle ORM data layer, version-controlled SQL migrations, and advisory-locked pure-JS migration runner (`db:migrate:prod`) | `P0` | Completed | `S1`, `D1–D5` | Task 2 (`a38cf1e`), Task 4 (`6e49f23`) | 16 tables + 6 enums verified (`0000`, `0001`) |
| `F-OPS-01` | Autonomous non-root Termux production deployment on Realme GT Neo 3 (`Node 24` + `PostgreSQL 18.6` + `Nginx` + existing Cloudflare Tunnel) | `P0` | Planned | `Q2.1–Q2.3`, `S1 #4`, `ADR 0001` | Task 11 | Blocked on Tasks 6–10 and owner phone-change approval |
| `F-OPS-02` | PC-independent startup/recovery scripts and DB connection retry on device reboot | `P1` | Planned | `Q2.1`, `S1 #9`, `ADR 0001` | Task 2 (retry), Task 11 (scripts) | Android 14 FBE unlock boundary applies to `Termux:Boot` |
| `F-OPS-03` | Native Linux server / mini-PC deployment portability without Docker or rewrite | `P1` | Planned | `Q2`, `S1 #9`, `ADR 0001` | Tasks 1–11 | Maintained continuously across all tasks |
| `F-OPS-04` | Operational health endpoint (`GET /api/health`) reporting service and DB connectivity without exposing secrets | `P1` | Completed | `Q2.4` | Task 1, Task 2 | Live and covered by integration tests |

### 1.2. Authentication & Security
| ID | Feature | Priority | Status | Spec / ADR Ref | Related Task(s) | Dependencies / Notes |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `F-AUTH-01` | 4-role DB model (`OWNER`/`ADMIN`/`EDITOR`/`VIEWER`) with concurrency-safe single-`OWNER` invariant (`users`, `roles`, `user_roles`), authoritative v1 RBAC permissions, and deliberate `--bootstrap-owner` CLI | `P0` | Completed | `Q10`, [AUTH_AND_SECURITY.md](../security/AUTH_AND_SECURITY.md) | Task 4 (`6e49f23`), Task 7 | Confirmed v1 role permission matrix enforced in Task 7; user-management UI deferred to v2+ |
| `F-AUTH-02` | Argon2id password hashing (Node `>= 24.7.0` built-in `node:crypto.argon2`, zero native npm addons) and strict 15-min HS256 JWT access tokens (`jose`) + `GET /api/auth/me` | `P0` | Completed | `Q10`, `S1`, [AUTH_AND_SECURITY.md](../security/AUTH_AND_SECURITY.md) | Task 4 (`6e49f23`) | Live Termux OpenSSL Argon2id check remains unverified until Task 11 |
| `F-AUTH-03` | Cookie-only 7-day opaque refresh tokens (`HttpOnly`, `Secure` in prod, `SameSite=Strict`, `Path=/api/auth`) with pessimistic rotation, family tracking, and reuse revocation | `P0` | Completed | `Q10`, [AUTH_AND_SECURITY.md](../security/AUTH_AND_SECURITY.md) | Task 4 (`6e49f23`) | Verified under concurrent refresh and refresh+logout races |
| `F-AUTH-04` | Explicit CSRF origin & Fetch Metadata (`Sec-Fetch-Site`, `Sec-Fetch-Mode` allowlist, `rawHeaders` duplicate checks, `Origin`, `Referer`) + `@fastify/helmet` | `P0` | Completed | [AUTH_AND_SECURITY.md](../security/AUTH_AND_SECURITY.md) | Task 4 (`6e49f23`) | Nonce-based CSP deferred to Tasks 8–9 |
| `F-AUTH-05` | TOCTOU-safe, two-tier bounded in-memory login rate limiter (client IP + normalized email + anti-spoofing `TRUST_PROXY=loopback`) | `P0` | Completed | `Q10`, [AUTH_AND_SECURITY.md](../security/AUTH_AND_SECURITY.md) | Task 4 (`6e49f23`) | In-memory single-process scope (resets on restart) |

### 1.3. Media Storage & View-Only Viewing Policy
| ID | Feature | Priority | Status | Spec / ADR Ref | Related Task(s) | Dependencies / Notes |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `F-MED-01` | Private local filesystem storage separated from DB metadata, with per-file and aggregate storage quotas | `P0` | Completed | `Q6`, `ADR 0002` | Task 6 | `MEDIA_STORAGE_DIR` outside public/Astro roots, symlink/traversal guards, streaming `.part` cleanup, advisory-locked aggregate quota, upload concurrency cap |
| `F-MED-02` | Server-side magic-byte MIME validation (`file-type`) for images, short `MP4`/`WebM` videos, and PDFs | `P0` | Completed | `Q6`, `S1` | Task 6 | Pinned pure-JS `file-type@22.4.0`, anti-spoofing MIME/extension checks, SVG/HTML/active-PDF blocking, lossless pure-JS JPEG/PNG/WebP EXIF/metadata stripping |
| `F-MED-03` | Embedded local short `MP4`/`WebM` video delivery with HTTP `Range` support (view-only, no download UI) | `P1` | Completed | `Q6`, `D3`, `ADR 0002` | Task 6 | Pinned pure-JS `range-parser@2.0.0`, `206`/`416`/`HEAD`, `Content-Disposition: inline`, strict `<= 90 MiB` cap (`25 MiB` default) |
| `F-MED-04` | Standard browser inline PDF viewing (`Content-Disposition: inline`, no custom PDF viewer, no download UI) for `Primary CV` and `Supporting Documents` | `P1` | In Progress | `Q6`, `Q7`, `Q8`, `ADR 0002` | Task 6 (backend), Task 8 (UI) | Backend streaming, PDF CSP, `Content-Disposition: inline`, and `Primary CV` `X-Robots-Tag: noindex, nofollow` completed in Task 6; public UI pages in Task 8 |
| `F-MED-05` | `Project Presentation` (PDF-only in v1) with server- and client-enforced `allowDownload` flag (default `false`) and inherited parent `Publication Status` | `P1` | In Progress | `Q6`, `Q16`, `D2`, `D3`, `S2`, `ADR 0002` | Task 6 (`ac650a7`), Task 7 (CMS), Task 8 (UI) | Server-enforced `allowDownload` (`403` when `false`), `Draft` `404` isolation, and Admin CMS toggle/preview completed in Tasks 6–7; public UI in Task 8 |

### 1.4. Admin CMS & Contact Inbox
| ID | Feature | Priority | Status | Spec / ADR Ref | Related Task(s) | Dependencies / Notes |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `F-CMS-01` | Structured CMS CRUD for `Projects` (`0..1` `Project Category`, `0..N` `Skills`, GitHub/Live Demo links, `Project Assets`, `Project Presentations`) | `P1` | Completed | `Q11`, `D2–D4` | Task 7 | Enforces 4-role RBAC & post-commit cascading disk media cleanup on project delete |
| `F-CMS-02` | Structured CMS CRUD for `Project Categories` and `Skills` (auxiliary lookup entities without `Publication Status`) | `P1` | Completed | `Q11`, `D2`, `D4` | Task 7 | Deleting a `Project Category` sets `projects.category_id = NULL` (verified) |
| `F-CMS-03` | Structured CMS CRUD for `Experience Entries` and universal `Education Entries` (`Degree`, `Course`, `Certification`, `Award`) with `0..N` `Supporting Document` PDFs | `P1` | Completed | `Q8`, `Q11`, `D1`, `D2` | Task 7 | Enforces date-range validation & post-commit cascading PDF cleanup on education delete |
| `F-CMS-04` | Direct singleton management for `Primary CV` (upload/replace/remove PDF) and `Site Profile` (`Home`, `About` bio, `Contact` links, default SEO metadata) | `P1` | Completed | `Q7`, `Q11`, `D2` | Task 7 | Direct upsert without draft-versioning; modifications restricted to `OWNER`/`ADMIN` (`profile:write`, `cv:write`, `media:delete`) |
| `F-CMS-05` | `Publication Status` (`Draft` / `Published`) workflow for `Project`, `Education Entry`, and `Experience Entry` | `P1` | Completed | `Q11`, `D2` | Task 7 | `OWNER`/`ADMIN` only (`EDITOR`/`VIEWER` rejected `403`); `Draft` hidden publicly |
| `F-CMS-06` | React 19 Admin CMS interface (structured editors, no drag-and-drop page builder) | `P1` | Completed | `Q11`, `S1` | Task 7 | Mounted at `/admin` (`noindex, nofollow`, `private, no-store`, in-memory JWT, Blob previews) |
| `F-CNT-01` | Public `Contact` form submission stored locally as `Contact Message` records | `P1` | In Progress | `Q9`, `D5` | Task 7 (backend), Task 8 (public page) | `POST /api/contact` API & DB storage completed in Task 7; public `/contact` page UI in Task 8 |
| `F-CNT-02` | Built-in local anti-spam (strict input validation, hidden `honeypot` field, server-side rate limiting) | `P1` | Completed | `Q9` | Task 7 | Strict Zod validation, silent `202` `website` honeypot, bounded non-evicting `ContactRateLimiter` |
| `F-CNT-03` | Admin CMS `Contact Message` inbox (`New`, `Read`, manual `Replied`, `Archived` workflow) | `P1` | Completed | `Q9`, `D5` | Task 7 | Protected `/api/admin/messages*` endpoints + React 19 inbox UI |

### 1.5. Public Portfolio Sections (6 Confirmed Sections, English Only in v1)
| ID | Feature | Priority | Status | Spec / ADR Ref | Related Task(s) | Dependencies / Notes |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `F-PUB-01` | `Home` page introducing owner positioning, featured work, and fast navigation for HR, technical reviewers, and clients | `P1` | Planned | `Q4`, `Q5` | Task 8 | Minimal SSR scaffold exists from Task 1 |
| `F-PUB-02` | `Projects` catalog (category & skill presentation/filtering) and dedicated `Project Details` pages with media gallery, presentations, and external links | `P1` | Planned | `Q4`, `Q5`, `Q6`, `D3`, `D4` | Task 8 | Published projects only; `Draft` returns `404` |
| `F-PUB-03` | `About` page integrating bio/summary, grouped `Skills`, and published `Experience Entries` | `P1` | Planned | `Q5`, `D2` | Task 8 | Not split into separate top-level pages |
| `F-PUB-04` | `Education` page presenting published `Education Entries` (`Degree`, `Course`, `Certification`, `Award`) and inline `Supporting Document` PDFs | `P1` | Planned | `Q5`, `Q8`, `D1` | Task 8 | Standalone awards/certifications supported |
| `F-PUB-05` | `CV` page rendering the single `Primary CV` PDF inline via native browser viewing, or a clean empty state when none is uploaded | `P1` | Planned | `Q5`, `Q7`, `Q8`, `ADR 0002` | Task 8 | View-only (no download button) |
| `F-PUB-06` | `Contact` page presenting owner contact links (`GitHub`, `LinkedIn`, `Email`) and the anti-spam contact form | `P1` | Planned | `Q5`, `Q9` | Task 8 | Submits to local CMS inbox |

### 1.6. Visual Design, Space-Inspired Motion & Accessibility
| ID | Feature | Priority | Status | Spec / ADR Ref | Related Task(s) | Dependencies / Notes |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `F-VIS-01` | Cohesive space-inspired Light & Dark design system using Modern CSS, CSS Modules, and CSS-variable tokens | `P1` | Planned | `Q13`, `S1` | Task 1 (base tokens), Task 8 | No mandatory Tailwind CSS v4 |
| `F-VIS-02` | Mobile-First responsive layouts with purposeful mobile adaptations (avoiding unadapted heavy desktop effects) | `P1` | Planned | `Q13` | Task 8 | Verified across viewports |
| `F-VIS-03` | Selective GSAP 3 scroll choreography (parallax, multi-directional reveals, orbital project layouts, floating/glass panels, subtle particles) | `P2` | Planned | `Q13`, `S1` | Task 8 | Pin lean GSAP 3 plugins in Task 8; use `gsap-*` skills |
| `F-VIS-04` | Full `prefers-reduced-motion` experience, progressive enhancement, and keyboard/screen-reader accessibility | `P1` | Planned | `Q13`, `S1` | Task 1 (base CSS), Task 8, Task 9 | Use `gsap.matchMedia()` |

### 1.7. SEO & Search Visibility (Dedicated Public Requirements Area)
| ID | Feature | Priority | Status | Spec / ADR Ref | Related Task(s) | Dependencies / Notes |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `F-SEO-01` | **Crawling & Indexing Controls:** Indexable public portfolio routes; strict `noindex`/`nofollow` headers & meta on Admin CMS, auth, and technical/API routes; original CV PDF indexing not required | `P1` | Planned | `Q8`, `D2` | Task 9 | `Draft` URLs return `404` and never leak into indexable responses |
| `F-SEO-02` | **URL Structure & Canonicals:** Clean, readable, slug-based public URLs and self-referencing canonical `<link>` tags derived from configurable `PUBLIC_SITE_URL` | `P1` | Planned | `Q2.3`, `Q8` | Task 1 (base), Task 8, Task 9 | Works with any free or custom hostname |
| `F-SEO-03` | **Titles & Metadata:** Unique per-page `<title>` and `<meta name="description">`, project-level `seoTitle`/`seoDescription` overrides, and `Site Profile` fallback defaults | `P1` | Planned | `Q8`, `Q11` | Task 8, Task 9 | Schema fields already present in `projects` and `site_profile` |
| `F-SEO-04` | **Sitemap & Robots:** Dynamic `GET /sitemap.xml` listing only published public pages (excluding `Draft` records and admin routes) and `GET /robots.txt` referencing the sitemap | `P1` | Planned | `Q8`, `D2` | Task 9 | Generated from live DB + `PUBLIC_SITE_URL` |
| `F-SEO-05` | **Structured Data (Schema.org JSON-LD):** Semantic JSON-LD markup (`Person`, `WebSite`, `CreativeWork` / `SoftwareSourceCode`, `BreadcrumbList`) on public pages | `P2` | Planned | `Q8` | Task 9 | Validated against Schema.org vocabulary |
| `F-SEO-06` | **Open Graph & Social Previews:** Complete Open Graph (`og:title`, `og:description`, `og:type`, `og:url`, `og:image`) and social preview tags for public pages and projects | `P1` | Planned | `Q8` | Task 1 (base), Task 9 | Ensure project cover image fallback works cleanly |
| `F-SEO-07` | **Accessibility & Core Web Vitals:** Semantic HTML5 landmarks, alt text enforcement, focus visibility, and Core Web Vitals optimization (LCP, INP, CLS) | `P1` | Planned | `Q8`, `Q13` | Task 8, Task 9 | Audit via `web-quality-audit` skill |
| `F-SEO-08` | **Rendering Strategy, Performance & International SEO Readiness:** Astro 7 SSR HTML delivery with selective React 19 islands, plus non-blocking externalized UI copy dictionaries and clean routing so future v2+ multilingual URLs and `hreflang` can be added without refactoring | `P1` | Planned | `Q14`, `S1` | Task 1 (SSR), Task 8, Task 9 | English only in v1; `hreflang` activates only if v2+ adds locales |

### 1.8. Built-In Lightweight Analytics
| ID | Feature | Priority | Status | Spec / ADR Ref | Related Task(s) | Dependencies / Notes |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `F-ANL-01` | Cookie-free, privacy-friendly page view and project popularity tracking (daily rotating salted visitor hash, no raw IP storage in analytics tables, `Referer` capture) | `P2` | Planned | `Q12` | Task 10 | Requires new DB migration; no external analytics SaaS |
| `F-ANL-02` | Basic bot/crawler filtering and bounded DB growth (daily aggregated rollups / retention pruning) | `P2` | Planned | `Q12` | Task 10 | Protects smartphone storage |
| `F-ANL-03` | Compact Analytics dashboard inside Admin CMS showing visits, top projects, traffic sources, and time-series trends | `P2` | Planned | `Q12` | Task 10 | Depends on Task 7 & Task 10 |

### 1.9. Future Visitor Activity & Security Logging (Planned Backlog — Not Yet Implemented)

> **Important Scope Boundary:** Recorded as a planned future capability for **Task 10**. No additional database tables, tracking scripts, analytics endpoints, or log-collection mechanisms are implemented before Task 10.

To give the `Owner` clear operational and security visibility without merging unrelated concerns into an uncontrolled log stream, future implementation **must strictly separate three distinct concerns**:

| ID | Concern & Scope | Priority | Status | Related Task(s) | Key Captured Context & Boundaries |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `F-OBS-01` | **1. HTTP Access Logs (Request-Level Operational Visibility):** Structured local rotating request logs recording visitor IP (from trusted proxy policy), request timestamp, requested page/route, HTTP status code, `Referer`/source when available, and `User-Agent` | `P2` | Planned | Task 10 | Operational diagnostics & troubleshooting only; strictly rotated with size/retention caps (`Q2.4`) |
| `F-OBS-02` | **2. Security & Administrative Audit Logs (Authenticated Activity):** Dedicated security audit trail for successful admin logins, failed login attempts, logout events, refresh-token reuse/family revocations, CSRF rejections, rate-limit lockouts, and justified important administrative CMS actions | `P1` | Planned | Task 10 | Strict `OWNER`-only visibility; separate from public visitor analytics; zero passwords, hashes, JWTs, or cookies |
| `F-OBS-03` | **3. Aggregated Visitor Activity & Navigation Visibility (Analytics):** Page visits, navigation patterns, traffic/referrer sources, project popularity, and coarse browser/device context (where reasonably obtainable from standard request headers) presented inside Admin CMS | `P2` | Planned | Task 10 | Built atop `F-ANL-01`–`F-ANL-03`; bounded daily rollups |

**Mandatory Privacy & Security Assessment Before Implementing `F-OBS-01`–`F-OBS-03`:**
- **Data Minimization & Retention:** Define explicit retention periods and automatic pruning/rotation caps for each of the three streams independently to protect both visitor privacy and Realme GT Neo 3 storage.
- **IP Address & User-Agent Handling:** Explicitly assess per concern whether IP addresses should be kept in full (short-retention operational/security logs), truncated, or transformed (daily rotating salted hashes for analytics). Never treat an IP address or `User-Agent` string as uniquely identifying a natural person.
- **No Invasive Browser Fingerprinting:** Canvas/WebGL/audio/font fingerprinting and cross-site tracking cookies are permanently prohibited.
- **Access Control & Secure Storage:** Restrict all logs and activity views exclusively to the authenticated `OWNER` (`noindex`, private local storage outside public static roots).
- **Log Injection & Sensitive-Data Protection:** Sanitize control characters / CR-LF injection in `User-Agent`, `Referer`, and route fields, and preserve strict redaction of auth headers, cookies, tokens, passwords, and SQL parameters.
- **Privacy Disclosures & Legal Review:** Assess required public privacy notice/disclosures and applicable legal requirements (e.g., GDPR/ePrivacy legitimate interest vs. consent boundaries for IP logging and cookie-free analytics) before enabling public collection.

---

## 2. Deferred Roadmap Items (Explicitly Placed on v2+, Not Approved for v1)

Do **not** implement these items or introduce premature v1 abstractions/dependencies for them without explicit owner approval:

| ID | Feature | Priority | Status | Spec Ref | Notes / Trigger to Reconsider |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `F-V2-01` | Interactive `Project Presentations` (e.g., sandboxed HTML decks or Markdown slides) | `P3` | Deferred (v2+) | `Q6`, `S2`, `ADR 0002` | PDF-only in v1; no `Reveal.js` or iframe presentation infra now |
| `F-V2-02` | `Publications / Blog` section & CMS editor | `P3` | Deferred (v2+) | `Q5` | Explicitly excluded from v1 (no schema/routes now) |
| `F-V2-03` | Multi-language content management, localized routes, and international SEO (`hreflang`, translated metadata) | `P3` | Deferred (v2+) | `Q14` | v1 maintains non-blocking copy dictionaries and clean routes |
| `F-V2-04` | Multi-CV catalog (multiple role-targeted resumes) | `P3` | Deferred (v2+) | `Q7` | v1 keeps single `Primary CV` singleton (`primary_cv`) |
| `F-V2-05` | Multi-user RBAC management UI (`ADMIN`, `EDITOR`, `VIEWER` user provisioning) | `P3` | Deferred (v2+) | `Q10` | DB/JWT role model exists from Task 4; UI deferred to v2+ |
| `F-V2-06` | Free permanent custom hostname / domain setup on Cloudflare Tunnel | `P3` | Deferred (v2+) | `Q2.3` | Supported via `PUBLIC_SITE_URL` whenever owner chooses a hostname |
| `F-V2-07` | Optional root-level power/charge-limit automation on Realme GT Neo 3 | `P3` | Deferred (v2+) | `Q2.2`, `Q17` | Strictly optional if safe rooting path emerges later |
| `F-V2-08` | Optional Chrome DevTools Plugin integration for automated Lighthouse 13+ traces | `P3` | Deferred (v2+) | `S5` | Reconsider during Task 9 if deeper trace auditing is needed |

---

## 3. Proposed / Unapproved Ideas

> *No unapproved feature proposals are currently pending.*  
> When new ideas arise during development, record them here as `Proposed (Unapproved)` with rationale and open questions; never treat them as confirmed v1 scope until explicitly approved by the owner and recorded in [PROJECT_SPEC.md](../../PROJECT_SPEC.md).

---

## 4. Permanently Excluded / Dropped Legacy Concepts

Recorded for historical clarity so excluded items from [Developer Portfolio- promt (2).md](../../Developer%20Portfolio-%20promt%20%282%29.md) are not re-introduced:

- **Universal AI Development Toolkit:** Permanently excluded (project kickoff).
- **Strict Academic MERN / MongoDB Stack Requirement:** Dropped (`Q1`, `S1`).
- **Swappable Multi-Concept Design Engine / Theme Marketplace:** Dropped in favor of one cohesive space-inspired Light/Dark identity (`Q13`).
- **Microservices Architecture (`AI Integration`, `Document Processing`, `Notification`, `Search`):** Excluded from v1 (`Q15`).
- **External SMTP, Third-Party CAPTCHA, Redis, Cloud DB/Storage, External Backup/Monitoring SaaS, Paid Hosting/Domain:** Excluded from v1 (`Q2.1–Q2.4`, `Q9`, `ADR 0001`).
- **Custom PDF Viewer & Server-Side Document Conversion (e.g., PPTX-to-PDF):** Excluded (`Q8`, `S2`, `ADR 0002`).
