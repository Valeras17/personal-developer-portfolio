# Project Specification — Personal Developer Portfolio

> **Status:** Implementation In Progress — Tasks 1–4 Complete (Modular Monolith Core, PostgreSQL + Drizzle ORM Layer, Living Project Trackers, Safe GitHub Integration & Independently Reviewed Owner Authentication/Security Hardening)  
> **Last Updated:** 2026-12-27  
> **Decision Policy:** Items in Sections 1 and 5 are **Confirmed** by the project owner. Preliminary research and deferred technical choices remain clearly separated and are **never** treated as approved decisions until explicitly selected. Legacy requirements from [Developer Portfolio- promt (2).md](./Developer%20Portfolio-%20promt%20%282%29.md) are historical reference material only; all legacy Universal AI Development Toolkit instructions are excluded.

---

## 1. Confirmed Decisions

### 1.1. Project Goal & Technical Freedom (Q1 — Confirmed)
- **Primary Goal:** Build a real production personal developer portfolio and strong Full Stack showcase.
- **Academic / Legacy Stack Constraints:** Legacy academic requirements forcing strict MERN (React + Express + MongoDB) are **no longer binding**. The technology stack and database may be selected freely based on confirmed project requirements, compatibility with the hosting environment, and long-term maintainability.

### 1.2. Target Audience & Priorities (Q4 — Confirmed)
All three audience groups are in scope with the following priority order:
1. **Priority A — HR and Recruiters:** Quickly evaluate skills, education, projects, and CV.
2. **Priority B — Technical Specialists and Employers:** Explore project architecture, code, technical decisions, and working demonstrations.
3. **Secondary C — Potential Clients:** Understand capabilities and easily contact the owner.

### 1.3. Delivery Strategy — v1 Scope Philosophy (Q3 — Confirmed)
- **Iterative v1-First Approach:** Build and ship a focused, polished, production-ready **v1** first (core public portfolio serving all three audiences, owner administration, solid SEO, and one cohesive Light/Dark visual identity).
- **Deferred / Evaluated Extensions:** Heavy extensions from the legacy specification (multi-language management, secondary `Editor` RBAC role, swappable multi-concept design engine / visual modules library, separate services/microservices) have been individually validated during discovery and explicitly placed on the **v2+ Roadmap** or dropped (see Section 4).

### 1.4. Production Infrastructure & Operations (Q2 — Confirmed)
- **Primary Production Server:** The owner's **Realme GT Neo 3** smartphone (Android 14 / Realme UI 5.0, MediaTek Dimensity 8100 ARM64 `aarch64`, 12 GB RAM, 256 GB storage), connected to the internet, using Termux and compatible server technologies.
- **Autonomous Production Server & Environment Boundary (Q2.1 & Autonomous Deployment Clarification):**
  - The Realme GT Neo 3 is a **fully dedicated, autonomous home production server** — not used for everyday personal tasks; permanently located at home connected to Wi-Fi and power.
  - The phone stores and runs the **complete production environment** natively using Termux packages and native processes: the full application, PostgreSQL 18 database, uploaded media (`Project Assets`, `Project Presentations`, `Supporting Documents`, `Primary CV`), local rotating logs, and all persistent application data.
  - **Strict PC Independence:** Once deployed, the production server must operate **completely independently** of the Windows PC. The Windows PC is strictly a **development and build environment** (used to develop, test, build updates, and deploy artifacts) and must **never** be required for normal production operation.
  - **No Docker Prerequisite:** Docker and Docker Compose are **not required** and must **not** be introduced as production dependencies or project prerequisites.
  - **No External Runtime/Storage Dependencies:** Do **not** introduce any external database, hosting server, cloud runtime, or external storage dependency; Cloudflare Tunnel provides external access when internet connectivity is available, while the app must start and run cleanly without requiring external internet calls at boot.
  - **PC-Independent Startup & Recovery:** Design startup and recovery (e.g., native Termux service/startup scripts and resilient PostgreSQL connection retry on boot) so the server can resume operation after a phone restart without requiring the Windows PC *(noting the Android 14 OS FBE unlock boundary for `Termux:Boot` where applicable)*.
- **Root Policy (Q2.2 & Q17 Clarification):** **Non-root baseline; root optional in the future.** All core server functionality and services must run fully without root access — absence of root must **not** be an obstacle to implementation. If a safe, justified rooting path becomes available later, root may be used solely for optional operational enhancements (power/battery/process management).
- **Public Network Exposure (Q2.3):** **Cloudflare Tunnel** (`cloudflared`) is the selected method for public access.
  - **Privacy Requirement:** Hiding the owner's home IP address from visitors is required.
  - **Domain & Cost Constraint:** The owner does **not** own a domain and does **not** intend to purchase a paid domain. Purchasing a paid domain must **not** be a project requirement; free domain or suitable free hostname options may be evaluated later, and the application must keep its public base URL cleanly configurable via environment settings.
  - **Existing Installation:** Cloudflare (`cloudflared`) is already installed on the Realme GT Neo 3 and has been used successfully before — do **not** assume it must be replaced or reinstalled.
- **Observability, Logging & External Services Boundary (Q2.4):**
  - **No External Backup / Monitoring Services in v1:** External backup storage, third-party uptime monitoring, and notification integrations are explicitly **excluded for v1** (unnecessary overhead for this educational portfolio project).
  - **Mandatory Local Logging:**
    - Implement application and server logging stored locally on the server.
    - Record errors, exceptions, and relevant operational events.
    - Log HTTP requests and response status codes.
    - Include timestamps and sufficient diagnostic context to reconstruct incidents during troubleshooting.
    - Implement **log rotation and size limits** to prevent uncontrolled storage growth on the smartphone.
    - **Security:** Never log passwords, tokens, or other sensitive credentials.
- **Mandatory Future Portability:** The application architecture must allow migration to a conventional Linux server or mini-PC in the future without requiring a complete rewrite.
- **Cloud / VPS Boundary:** Cloud hosting, VPS, and external databases are **not** approved replacements for the primary smartphone server. They may only be evaluated as fallback alternatives if a specific component is proven incompatible with the smartphone.
- **Confirmed Post-Interview Task — Existing Phone Environment Inventory Audit (Read-Only):**
  - **Timing:** After discovery completion, before finalizing server configuration or making any changes on the phone.
  - **Owner-Verified Baseline (Q17 Clarification):** The owner has already repeatedly verified the Realme GT Neo 3 infrastructure and confirmed it works reliably. **No repeated performance tests or stress/load tests are needed.**
  - **Scope:** Strictly **read-only inventory** of installed tools, packages, services, and configurations on the Android/Termux environment (including previously installed components such as Spring Boot, Cloudflare, etc.), mapping relevance to the approved architecture, identifying missing components/compatibility gaps, and presenting keep/update/add/remove recommendations with rationale for owner approval before making any changes.

### 1.5. Public Website Structure for v1 (Q5 — Confirmed)
- **Approved Public Sections (Exactly 6):**
  1. **Home**
  2. **Projects** (catalog + individual **Project Details** pages)
  3. **About** (includes **Skills & Technologies** and **Experience** — not separate top-level pages)
  4. **Education** (education, courses, certificates, supporting materials)
  5. **CV** (single primary resume in v1; see Section 1.7)
  6. **Contact** (contact links + contact form)
- **Explicitly Excluded from v1:** **Publications / Blog** is excluded from v1 (may be reconsidered for v2+, but must not be implemented and no premature infrastructure/schema should be added for it in v1).

### 1.6. Media, Presentations & Download Policy for v1 (Q6 & Q16 — Confirmed)
- **Overall Vision:** Media-rich portfolio where visitors view materials **directly on the website** rather than treating the site as a file-download repository.
- **Project Assets — Images & Short Videos (Confirmed — Q6 & D3):**
  - Modeled as a separate **`Project Asset`** entity (`0..N` per `Project`, inheriting parent `Publication Status`).
  - **Images:** Screenshots, photographs, architecture diagrams, and other project visuals stored locally on the phone server and displayed directly on the website.
  - **Short Videos:** Support uploading short `MP4` / `WebM` videos, stored and served locally from the phone-hosted server, displayed via an embedded browser video player (HTTP Range support required), with strict per-file size limits and overall media storage quotas respecting free-tier bandwidth and phone storage constraints.
  - No download functionality is provided for `Project Asset` items.
- **Project Presentations (Confirmed — Q6, Q16, D3 & S2):**
  - Modeled as a separate **`Project Presentation`** entity (`0..N` optional PDF presentations per `Project`, inheriting parent `Publication Status`; multiple presentations are supported as an option, not required for every project).
  - **PDF-Only in v1 (S2 — Confirmed):** `Project Presentation` supports **PDF files only in v1**, displayed through standard browser PDF viewing. Do **not** implement `Reveal.js`, Markdown-based presentations, HTML presentation uploads, iframe-based interactive presentation rendering, or server-side presentation conversion in v1. Keep the architecture open to interactive formats in v2+, without introducing abstractions, dependencies, or implementation work for them now.
  - **Individual `allowDownload` Semantics (Q16, D3 & S2):** Each `Project Presentation` has its own title and an individual `allowDownload` flag (**default `false`**), enforced on **both frontend and server** (and honoring parent `Publication Status`). Specifically, `allowDownload` controls downloading the **original uploaded PDF file**: when enabled (`true`), visitors may download the original PDF; when disabled (`false`), the PDF is available only through standard browser PDF viewing with no dedicated download action.
- **Download Policy Summary (Confirmed — Q6, Q16 & D3):**
  - **No download buttons or direct download functionality** for **CVs**, **`Project Asset`** items (images, diagrams, videos), **`Supporting Document`** items, or other project materials (serve inline for in-browser viewing without download UI).
  - **`Project Presentation`** items default to view-only (`allowDownload = false`) and allow download only when explicitly enabled per presentation in CMS and verified server-side.
  - Project source code remains accessible via external public **GitHub** repository links when provided.
- **Technical Storage & Validation Rules (Confirmed):**
  - Evaluate database storage limits and filesystem media storage limits **separately** (store binary media files on the local filesystem, storing only metadata/paths in the database).
  - Enforce MIME-type validation (not just file extensions) and strict per-file + aggregate storage limits.
  - Avoid unnecessary infrastructure and paid services.

### 1.7. CV, Supporting Documents, Standard Browser Viewing & Public SEO (Q7 & Q8 — Confirmed)
- **Single Primary CV in v1 (Q7):** The `CV` section displays **one main, up-to-date resume** directly on the website with no download button/functionality (consistent with Q6). Do not build a multi-CV catalog or unnecessary multi-CV CMS complexity in v1; keep the underlying model reasonably extensible for future versions if needed.
- **CV Authoring & Native Browser PDF Viewing (Q8 & D2):**
  - The owner maintains the resume externally as a PDF and uploads the original PDF through the CMS.
  - The website displays the original PDF directly in the browser preserving its original layout and formatting (it does not have to imitate the site's visual theme).
  - If no CV PDF has been uploaded yet, the `CV` page renders a clean empty state.
  - Do **not** convert the PDF into HTML or recreate its design using CMS fields.
  - Do **not** provide a download button in the portfolio UI.
  - Do **not** build a custom PDF viewer; rely on **standard browser PDF viewing capabilities** (`Content-Disposition: inline`).
- **Education & Supporting Documents (Q8 & D1):**
  - The `Education` section uses a single universal **`Education Entry`** entity classified by type (`Degree`, `Course`, `Certification`, `Award`), so standalone certifications and awards can exist independently without being tied to a university or course.
  - Each `Education Entry` may have **`0..N` attached `Supporting Document` PDFs** (e.g., course certificates, diplomas, awards, or other relevant supporting PDFs), managed in the CMS and displayed on the website using standard browser PDF viewing (no custom viewer, no download button).
- **General Public SEO Scope (Q8):**
  - SEO applies to the **entire public portfolio** (page titles, meta descriptions, metadata, readable URLs, Open Graph/social previews, `sitemap.xml`, `robots.txt`, and excluding admin/technical routes from indexing).
  - The original CV PDF itself does **not** need to be indexed by search engines; the priority is discoverability of public portfolio pages while allowing visitors to view the CV directly on-site.
- **General Engineering Principle (Q8):**
  - Use **standard browser functionality wherever sufficient**; avoid custom document viewers, unnecessary conversion mechanisms, or extra infrastructure.

### 1.8. Contact Form & Anti-Spam for v1 (Q9 & D5 — Confirmed)
- **Local CMS Inbox Only:** Incoming **`Contact Message`** submissions from the `Contact` form are stored locally in the database and managed inside the Admin CMS inbox (list messages, view content and sender details, manage **`Message Status`**).
- **Canonical `Message Status` Values (D5):**
  - `New` — newly submitted, not yet viewed.
  - `Read` — viewed by the `Owner`, no reply sent yet.
  - `Replied` — manually set by the `Owner` after replying to the sender outside the CMS (the CMS does not send emails or track replies automatically).
  - `Archived` — removed from the active inbox view.
- **Built-In Anti-Spam:** Protect form submissions locally using input validation, a hidden `honeypot` field, and server-side rate limiting.
- **No External Integrations in v1:** Do not connect external SMTP/email delivery or third-party CAPTCHA services in v1.

### 1.9. Admin CMS Access Control & Authentication Architecture (Q10 & Task 4 — Confirmed)
- **Role Model & Single-`OWNER` Invariant:** Persistent relational model (`users`, `roles`, `user_roles`, `refresh_token_sessions`) with canonical roles `OWNER`, `ADMIN`, `EDITOR`, and `VIEWER`, enforcing strictly at most one `OWNER` at the PostgreSQL index and transaction-locking layers.
- **Deliberate CLI Bootstrap Only:** The first `OWNER` is created strictly via the explicit `--bootstrap-owner` CLI (`npm run auth:bootstrap-owner` / `npm run auth:bootstrap-owner:prod`) — never automatically during startup, via HTTP endpoints, or via SQL migrations.
- **No RBAC User-Management UI in v1:** Multi-user management UI remains deferred to v2+; granular CMS permissions for non-`OWNER` roles (`ADMIN`, `EDITOR`, `VIEWER`) remain an explicit open decision prior to Task 6.
- **Approved Cryptographic & Session Controls (Task 4):** Argon2id password hashing (Node.js 24 built-in `node:crypto.argon2`, zero native npm addons), 15-minute HS256 access JWTs (`jose`), 7-day opaque cookie-only `HttpOnly` refresh tokens with rotation, token-family tracking, concurrency-safe locking, and family-wide reuse revocation, explicit CSRF origin/Fetch Metadata checks, and collision-safe bounded in-memory login rate limiting (see [docs/SECURITY.md](./docs/SECURITY.md)).

### 1.10. Admin CMS Content & Publishing Scope for v1 (Q11 — Confirmed)
- **Full Structured CMS Across All 6 Confirmed v1 Sections:** Manage site content without editing source code via a structured content editor (**no** arbitrary drag-and-drop page builder):
  - Projects & Project Categories (`Project` has `0..1` optional primary `Project Category` defining project direction for catalog filtering, linked many-to-many with `0..N` optional `Skill` items for concrete stack/tools, plus `0..N` `Project Asset` images/short videos, `0..N` `Project Presentation` items, and external GitHub/Live Demo links).
  - `About` content (bio/summary, Experience, Skills & Technologies).
  - `Education` entries (`Education Entry` records typed as `Degree`, `Course`, `Certification`, or `Award`, each with `0..N` attached `Supporting Document` PDFs).
  - Primary `CV` (PDF upload/replacement).
  - `Contact` links (`GitHub`, `LinkedIn`, `Email`) + Contact Messages inbox.
  - Basic Site Settings & public SEO metadata defaults.
- **Publishing Lifecycle & `Publication Status` Rules (Q11 & D2):**
  - `Publication Status` (`Draft` / `Published`) applies strictly to standalone collection records: **`Project`**, **`Education Entry`**, and **`Experience Entry`**.
  - `Draft` records are completely hidden from public visitors (excluded from catalogs/lists and `sitemap.xml`; direct public URLs return `404`) and are accessible only to the authenticated `Owner` via CMS.
  - `Published` records are publicly accessible.
  - Attached/nested materials (`Supporting Document`, project presentations, and other related media files) inherit their parent record's `Publication Status` and do **not** have an independent publication status.
  - Auxiliary lookup entities (`Skill`, `Project Category`, etc.) do **not** have a separate `Publication Status` in v1.
  - Singleton sections and settings (`Home`, `About`, `CV`, `Contact Links`, `Site Settings`) update directly with no separate draft-versioning system.

### 1.11. Built-In Analytics for v1 (Q12 — Confirmed)
- **Lightweight Privacy-Friendly Analytics in CMS (v1):** Include a compact local analytics module accessible from the Admin CMS dashboard, with no external analytics services required.
- **Tracked Metrics:** Page views, individual project popularity, approximate unique visitors (cookie-free and without storing raw IPs, e.g., via daily rotating salted hashes), traffic sources (`Referer` when available), and time-series visit trends across periods.
- **Operational Guardrails:** Basic bot/crawler filtering and bounded DB growth (e.g., aggregated daily rollups / retention limits) to protect smartphone storage.

### 1.12. Visual Design, Interactive Effects & Performance Standards for v1 (Q13 — Confirmed)
- **Overall Vision:** Visually impressive, distinctive, immersive modern interactive portfolio that serves as an advanced frontend showcase for both recruiters and experienced developers — **not** a minimal conventional template, and **not** a generic theme marketplace or abstract visual-effects framework.
- **Core Design Foundation:**
  - One coherent, professionally crafted visual identity across all six public sections.
  - **Light and Dark themes** built on CSS-variable design tokens.
  - **Mobile-first** responsive design with strong typography, readability, navigation, and content hierarchy.
- **Desired Visual Atmosphere & Advanced Effects (Illustrative Direction, Not Rigid Spec):**
  - Space-inspired atmosphere emphasizing depth, movement, layered compositions, and choreographed scroll storytelling.
  - Explicitly desired techniques (to evaluate and apply where they genuinely elevate UX): **parallax scrolling**, **GSAP / scroll-driven choreographed animations**, **scroll-triggered multi-directional panel reveals**, **animated orbital layouts** (e.g., Projects cards choreographed into an orbital composition on scroll), **floating elements/panels**, **glassmorphism / glass panels** where appropriate, **subtle particles and atmospheric effects**, and **smooth navigation/UI micro-interactions**.
- **Frontend Tools & Skills Policy (No Premature Stack Lock-In):**
  - Do not artificially restrict animations to basic CSS; evaluate mature, well-maintained animation/visual libraries (e.g., GSAP + relevant plugins, framework-appropriate motion libraries) and relevant frontend design Skills once architecture/stack selection begins.
  - Prefer established libraries over building custom animation engines; do **not** assume React or any specific frontend framework is already decided.
- **Performance, Usability & Accessibility Guardrails:**
  - Optimize animations for smooth performance; avoid unnecessary JS work and excessive re-rendering.
  - Strictly respect `prefers-reduced-motion` with a full, readable, accessible reduced-motion experience (all content remains accessible even if animations are disabled).
  - Purposeful mobile adaptations (do not blindly shrink heavy desktop effects onto small mobile screens).
  - Use progressive enhancement, graceful fallbacks, and monitor Core Web Vitals and loading speed.

### 1.13. Language & Internationalization Scope for v1 (Q14 — Confirmed)
- **English Only in v1:** English is the sole public language in v1. Do **not** build multi-language database translation tables or a CMS translation-management UI in v1.
- **Non-Blocking Extensibility:** The architecture must **not** create obstacles for adding future languages in v2+ (e.g., keep static UI copy externalized in structured dictionaries rather than scattered hardcoded strings, and keep routing, SEO metadata, and data schemas clean so locale-specific URLs, `hreflang`, and translated content can be added later without rebuilding the application).

### 1.14. Service Architecture Boundaries for v1 (Q15 — Confirmed)
- **Modular Monolith in v1:** Build v1 as a single cohesive application organized into clean internal domain modules (e.g., Public Catalog, Media Storage, Auth & Admin CMS, Contact Inbox, Built-In Analytics, Local Logging).
- **No Microservices in v1:** None of the four legacy exploratory microservices (`AI Integration`, `Document Processing`, `Notification`, `Search`) are included in v1, keeping runtime overhead, memory usage, and operational complexity well-suited to the non-root Realme GT Neo 3 Termux environment and straightforward to migrate to a Linux server/mini-PC. Clean internal module boundaries preserve the option to extract an independent service in v2+ only if a real requirement justifies it.

### 1.15. Approved Technology Stack & Runtime Model for v1 (S1 — Confirmed)
- **Approved Core Stack (Option A):**
  - **Runtime & Language:** Node.js `24` LTS + TypeScript (strict mode).
  - **Backend & REST API:** Fastify `5` (single-process modular monolith; `@fastify/cookie`, `@fastify/helmet`, `jose` HS256 JWTs, Node.js `24` built-in `node:crypto.argon2` Argon2id password hashing, structured local rotating logging via Pino / `pino-roll` with secret & URL query redaction, Zod validation, `file-type` MIME validation in Task 5).
  - **Public SSR & Interactive UI:** Astro `7` integrated into Fastify via the official **`@astrojs/node` middleware adapter** for public SSR pages (configured with `passthroughImageService()` so Astro never requires the native `sharp` binary in Termux production) + **React `19`** for interactive islands and the Admin CMS interface.
  - **Database & ORM:** PostgreSQL `18` (running natively on Realme GT Neo 3 in production; any local PostgreSQL setup on the Windows development PC is a dev-only choice — Docker is **not** required) + **Drizzle ORM** with **`pg`** (pure JS/TS production runtime, zero native Rust binaries on Android ARM64).
  - **Styling & Design System:** **Modern CSS, CSS Modules, and CSS-variable design tokens** (Tailwind CSS v4 must **not** be introduced as a mandatory dependency).
  - **Animations:** **GSAP `3`** under its current free commercial-use license — select **only** the plugins genuinely required by the implemented design (with `gsap.matchMedia()` for responsive breakpoints and `prefers-reduced-motion`).
  - **Project Presentations (S2 — Confirmed):** **PDF only in v1** via standard browser PDF viewing (no `Reveal.js`, no Markdown/HTML presentation uploads, no iframe-based interactive rendering, no custom PDF viewer, no server-side conversion; `allowDownload` controls downloading the original uploaded PDF file; no premature v2+ abstractions or dependencies).
- **Mandatory Architectural Conditions (S1 & Autonomous Deployment Clarification):**
  1. **Official Astro Integration:** Integrate Astro into Fastify strictly through the official `@astrojs/node` middleware adapter; avoid a custom integration layer unless a documented technical limitation requires one.
  2. **Single-Process Modular Monolith:** Keep the entire application in **one Node.js production process** — no microservices and no second application server.
  3. **Development/Build vs. Autonomous Production Boundary:** Building frontend/application assets on the Windows development machine is an implementation choice, **not** a runtime dependency. All required production output must be self-contained, deployable to, and autonomously executable on the Realme GT Neo 3 under native Termux without the PC and without Docker.
  4. **Mandatory On-Device Production Run Verification:** Before implementation is considered complete, verify that the actual production build runs autonomously on the Realme GT Neo 3 under Termux without requiring incompatible native binaries on Android `arm64-v8a` (including avoiding native runtime image processors such as `sharp` via Astro's `passthroughImageService()`).
  5. **Build-Time vs. Runtime Separation:** Explicitly distinguish build-time native dependencies (on Windows) from production runtime dependencies (on Termux); a native build dependency on Windows is not automatically a production compatibility blocker.
  6. **No Mandatory Tailwind v4:** Stick to Modern CSS, CSS Modules, and design tokens.
  7. **Lean GSAP Plugin Selection:** Include only the GSAP plugins actually needed by the design.
  8. **Pinned & Compatibility-Verified Versions:** Pin and document exact dependency versions when preparing the implementation environment; never assume packages are compatible solely because individual versions are current.
  9. **PC-Independent Recovery & Linux Portability Without Docker:** Startup/recovery scripts and environment configuration must allow the phone to resume autonomously after a restart without the PC, and allow future migration to a conventional Linux server or mini-PC using standard Node.js + PostgreSQL + Nginx tooling without requiring Docker.

### 1.16. Approved Development-Time Agent Skills (S3 — Confirmed & Installed)
- **Approved Option B (8 Additional Local Skills Installed in `.agents/skills/`):**
  - `greensock/gsap-skills` (MIT): `gsap-core`, `gsap-scrolltrigger`, `gsap-plugins`, `gsap-performance`, `gsap-react` — used selectively for animation implementation and optimization.
  - `addyosmani/web-quality-skills` (MIT): `web-quality-audit` — used selectively for accessibility, SEO, and performance reviews.
  - `mattpocock/skills` (MIT): `tdd` (critical business logic and regression-sensitive behavior) and `code-review` (reviewing completed logical changes against specification and standards).
- **Upstream Integrity & Runtime Boundary:** All upstream skill files and licenses are preserved unmodified (12 total local project skills alongside `grill-me`, `grilling`, `grill-with-docs`, `domain-modeling`, verified with zero naming conflicts). These skills are **development-time agent instructions only** and must never become production dependencies or require installation/execution on the Realme GT Neo 3 phone.

### 1.17. Approved Development-Time Lifecycle Hook (S4 — Confirmed & Configured)
- **Approved Option A (`PreToolUse` on `run_command` only):** Configured in [`.agents/hooks.json`](./.agents/hooks.json) backed by [`.agents/hooks/git-secret-guard.mjs`](./.agents/hooks/git-secret-guard.mjs) and documented in [`.agents/hooks/README.md`](./.agents/hooks/README.md).
- **Protected Operations:** Blocks accidental `git push`, destructive `git reset --hard` and `git clean -fd` (including flag permutations), and staging recognized secret files (`.env*` except safe templates, private keys, credential/token data files) without rewriting commands and while preserving normal Git workflows (`git status`, `git diff`, `git log`, safe `git add`, local `git commit`, dry-run cleans).
- **Explicit Exclusions & Boundary:** No `PostToolUse`, `PreInvocation`, or `Stop` hooks, and no post-edit typecheck/lint hooks. Strictly development-time on the Windows machine — never a production dependency or executed on the Realme GT Neo 3 phone.

### 1.18. Approved MCP Servers, Plugins & Subagents (S5 — Confirmed)
- **Approved Option A (No Additional Third-Party Plugins):** Do not install or connect additional third-party plugins at this stage.
- **Active Development Tooling:** Use the existing **Context7 MCP** server, native Antigravity **`browser`** and **`research`** subagents, globally available `gemini-frontend-design` / `skill-auditor`, and the 12 approved local project Agent Skills.
- **Deferred Optional Plugin:** Chrome DevTools Plugin may be reconsidered later when dedicated Lighthouse 13+ and performance-trace auditing becomes necessary.
- **Production Boundary:** None of these development-time tools, plugins, or subagents are runtime dependencies on the Realme GT Neo 3 phone.

---

## 2. Preliminary Technical Research — Realme GT Neo 3 (Android 14 / Termux)

> This section records preliminary technical research only. Nothing in this section represents an approved architectural or operational decision.

### 2.1. Verified Technical Findings (From Public Documentation & Package Ecosystem)
- **Native Termux (`aarch64`) packages available without root:** `Node.js`, `Nginx` (listening on unprivileged ports `>1024`), `PostgreSQL`, `SQLite`, `cloudflared` (Cloudflare Tunnel), `termux-services` (`runit`), and `Termux:Boot` (must match signing source with Termux, e.g., F-Droid).
- **MongoDB incompatibility with native Termux:** MongoDB is not in official Termux repositories because it requires GNU `glibc` rather than Android's Bionic `libc`. Running MongoDB on the phone requires an emulation layer (`proot-distro` Ubuntu ARM64, with extra overhead and no `systemd`) or an external database service.
- **No Docker without root / custom kernel:** Standard Docker daemon does not run on non-rooted Android/Termux; processes on the phone must run natively (e.g., managed via `termux-services`), while Docker/standard Linux configs can still be maintained separately for future Linux/mini-PC portability.
- **Android 14 / Realme UI 5.0 background limits:** Android 14's Phantom Process Killer (32 child-process limit) and Realme UI battery optimizations terminate background daemons by default. These can be mitigated without root via Developer Options ("Disable child process restrictions") or ADB (`settings_enable_monitor_phantom_procs false`), unrestricted battery settings, Auto-launch, Recents lock, and `termux-wake-lock`.
- **Reboot recovery constraint:** Android 14 file-based encryption delays `Termux:Boot` execution after a reboot until the device is manually unlocked once.
- **Cloudflare Tunnel (`cloudflared`) DNS caveat & Free Plan limits:** Go binaries on non-rooted Android can hit local resolver lookup errors (`[::1]:53`), typically mitigated via updated Termux packages, `resolv-conf` + `termux-chroot`, or explicit upstream DNS configuration. A permanent custom URL via Cloudflare Tunnel requires a domain on Cloudflare DNS. On **Cloudflare's Free Plan**, HTTP upload/request body size is capped at **100 MB per request** (larger single uploads return `413`), and cacheable file size is capped at 512 MB. There is no fixed monthly bandwidth GB cap, **but** Cloudflare's CDN Terms of Service prohibit disproportionate video/large non-HTML streaming over public proxied hostnames (dedicated products like Stream are required for heavy media streaming). For a low-traffic personal portfolio with short, strictly size-capped MP4/WebM demo clips (e.g., <=15–25 MB each), enforcing tight per-file size and total storage quotas mitigates both home Wi-Fi upload saturation and Cloudflare ToS risk.
- **Browser-friendly presentation & PDF formats (preliminary evaluation, no server-side conversion, no custom PDF viewer):**
  - **PDF (`application/pdf`):** Universal baseline; served with `Content-Disposition: inline` and displayed using standard browser PDF viewing (no custom viewer library). Note: standard browser PDF UI varies across desktop and mobile browsers (e.g., some mobile browsers prompt to open embedded PDFs, and desktop browser toolbars may expose native browser controls outside the website's own UI).
  - **Interactive HTML presentations:** Feasible without server-side conversion, **with a critical security boundary** — raw HTML/JS uploaded via CMS must be served inside an isolated `<iframe sandbox="allow-scripts">` (strictly **without** `allow-same-origin` or on an isolated sandboxed context) to prevent Same-Origin XSS against Admin CMS cookies/sessions.
  - **Structured Markdown slide decks (e.g., lightweight browser slide deck format):** Lightweight text stored in DB/filesystem, zero raw-HTML XSS risk, inherits site Light/Dark theming cleanly.
- **Database vs. Local Media Storage Separation:** On the dedicated Realme GT Neo 3 (256 GB UFS total — exact available free space to be verified during post-interview phone audit), storing media files on the local filesystem under a dedicated quota-controlled directory while keeping only lightweight metadata in a Termux-native DB (`PostgreSQL` or `SQLite`, both with no arbitrary cloud-tier row/MB limits) separates DB performance from media disk usage cleanly.
- **Battery & 24/7 power:** Realme GT Neo 3 on Android 14 provides software *Smart/Wise Charging* rather than a native hardware Bypass Charging toggle; continuous 24/7 charging introduces long-term battery wear/swelling risks that must be managed physically (or via kernel charge-limit tools such as ACC if rooted).
- **Bootloader unlock & root restrictions:** Unlocking the Realme GT Neo 3 bootloader on Android 14 (Realme UI 5.0) via Realme's Deep Testing app frequently fails on Global/EU/RU firmware builds (commonly restricted to CN/IN ROMs, where workarounds require risky firmware downgrade/region switching). Non-root Termux already supports Node.js, PostgreSQL, SQLite, Nginx (`>1024`), `cloudflared`, `termux-services`, and ADB-based Phantom Process Killer mitigation.

### 2.2. Verified Read-Only Phone Environment Inventory (Informational Only)

Completed read-only via ADB (`run-as com.termux`, without root access). **Strict constraints:** the phone infrastructure has already been thoroughly tested (including performance and load testing) — do **not** repeat infrastructure validation or performance tests, and do **not** install, update, remove, reconfigure, restart, or modify anything on the phone. Root is not required; existing Cloudflare Tunnel stays untouched.

#### Device & Android Environment (Verified)
- **Device / OS:** Realme GT Neo 3, Android 14
- **CPU / SoC:** `arm64-v8a`, MediaTek Dimensity 8100
- **Memory:** ~11.2 GiB RAM (~5.8 GiB available at inspection); ~7.5 GiB Swap (~5.6 GiB available)
- **Storage (`df -h /data`):** 225 GB total, 50 GB used, **175 GB available**

#### Verified Installed Termux Packages (`run-as com.termux`, Non-Root)
- **Node.js:** `24.22.3` (`npm`: `12.2.2`)
- **PostgreSQL:** `18.6-1`
- **Nginx:** `1.31.8`
- **Cloudflared:** `2026.11.0`
- **Python:** `3.14.10`
- **OpenJDK 21:** `21.0.13-2` | **OpenJDK 25:** `25.0.5-2` | **Maven:** `3.10.0`
- **Git:** `2.56.1` | **OpenSSH:** `10.6p2` | **curl:** `8.23.0` | **Clang/LLVM:** `21.1.8-3`

#### Execution & Process Observations (Non-Conclusive Environmental Notes)
- Directly launched via ADB successfully: `node`, `python`, `java`, `git`, `nginx`, `psql`, `cloudflared`.
- `npm` could not launch Node and `mvn` reported missing/incorrect `JAVA_HOME` in the direct ADB shell context — these are ADB-context `PATH`/`JAVA_HOME` limitations and do **not** indicate that `npm` or `mvn` are broken inside a normal Termux session.
- A read-only process query for `nginx`, `postgres`, `cloudflared`, `node`, and `java` returned no matches — this is **inconclusive** regarding service availability and must **not** be interpreted as broken or stopped infrastructure.

---

## 3. Remaining Implementation-Stage Technical Items

V.A.L.E.R.A. Forge preparation is complete (`Q1–Q17`, `D1–D6`, `S1–S5`, read-only phone inventory), and **Tasks 1–4** (core modular monolith, PostgreSQL + Drizzle ORM layer with migrations `0000` and `0001`, living trackers in [TASKS.md](./TASKS.md) / [FEATURES.md](./FEATURES.md) / [BUGS.md](./BUGS.md), [docs/DATABASE_MIGRATIONS.md](./docs/DATABASE_MIGRATIONS.md), [docs/SECURITY.md](./docs/SECURITY.md), safe GitHub remote integration, and Owner Authentication/Security Hardening) are implemented and verified. The following implementation-stage items remain tracked for upcoming tasks:

- **Exact Dependency Pinning & Compatibility Check (S1 #8):** Tasks 1–4 baseline packages are pinned and verified in `package.json` (`fastify@5.12.10`, `@fastify/middie@9.4.1`, `@fastify/static@11.0.0`, `@fastify/cookie@11.1.6`, `@fastify/helmet@13.2.1`, `jose@6.3.1`, `drizzle-orm@0.45.4`, `pg@8.23.1`, `pino@10.4.0`, `pino-roll@4.0.0`, `zod@4.6.7`, `react@19.3.1`, `react-dom@19.3.1` in production `dependencies` with `0` native binaries and `0` prod vulnerabilities under `npm ci --omit=dev`; `astro@7.5.3`, `@astrojs/node@11.2.2`, `@astrojs/react@7.1.11`, `@astrojs/check@0.9.12`, `drizzle-kit@0.31.11`, `@types/pg@8.23.1`, `typescript@6.0.3`, `@types/node@24.19.5`, `vitest@5.1.2`, `tsx@4.23.16` in build/dev `devDependencies`). Upcoming task packages (`gsap@3.15.1`, `file-type@22.4.0`, `@fastify/multipart`) will be pinned when their respective tasks begin.
- **Incremental Schema Evolution:** Follow [docs/DATABASE_MIGRATIONS.md](./docs/DATABASE_MIGRATIONS.md) when adding upcoming v1 schema migrations (e.g., lightweight cookie-free analytics in Task 9).
- **Public SEO & Search Visibility Implementation & Audit (`F-SEO-01`–`F-SEO-08`):** Implement and verify crawling/indexing controls (`noindex` for admin/technical routes), clean canonical URL structure, titles/metadata, dynamic `sitemap.xml` (published content only) & `robots.txt`, Schema.org structured data, Open Graph previews, accessibility & Core Web Vitals (using `web-quality-audit`), Astro SSR rendering performance, and non-blocking international SEO readiness (`hreflang` / localized routing extensible for v2+ per Q14).
- **On-Device Production Run Verification (S1 #4):** Verify that the actual compiled production build runs autonomously on the Realme GT Neo 3 under non-root Termux (Node `24.22.3` including OpenSSL `crypto.argon2` availability + PostgreSQL `18.6`) with zero incompatible native Android `arm64-v8a` runtime binaries before v1 is considered complete.
- **Optional Future Enhancement — Free Permanent Hostname / Domain:** Cloudflare Tunnel runs without requiring a paid domain; a free permanent hostname may be configured later via `PUBLIC_SITE_URL`.

---

## 4. Disposition of Legacy Reference Specification

Every portfolio item from [Developer Portfolio- promt (2).md](./Developer%20Portfolio-%20promt%20%282%29.md) has been critically reviewed and resolved:

| Legacy Item | v1 Disposition | Decision Reference |
| :--- | :--- | :--- |
| Universal AI Development Toolkit | **Excluded** (ignored per owner instruction) | Project kickoff |
| Academic strict MERN / MongoDB requirement | **Dropped** (replaced by approved S1 stack: Fastify 5 + Astro 7 + React 19 + PostgreSQL 18 + Drizzle ORM) | Q1, S1 |
| Public sections (Home, Projects + Details, About w/ Skills & Experience, Education, CV, Contact) | **Confirmed for v1** | Q5 |
| Publications / Blog (CMS discrepancy) | **Excluded from v1** (possible v2+) | Q5 |
| Images, short MP4/WebM videos, PDF presentations (no server-side conversion) | **Confirmed for v1** (strict quotas, inline viewing; PDF-only presentations in v1, interactive formats deferred to v2+) | Q6, Q8, S2 |
| Downloadable CVs & project materials | **Revised:** view-only in browser (no download buttons); per-presentation toggle in CMS (default off) | Q6, Q8, Q16 |
| Multi-CV Catalog | **Deferred to v2+** (single primary PDF CV in v1, extensible model) | Q7 |
| Contact links & CMS Contact Messages inbox | **Confirmed for v1** (`Message Status`: `New`/`Read`/`Replied`/`Archived` + built-in local anti-spam; no external SMTP/CAPTCHA) | Q9, D5 |
| Multi-user RBAC (`Owner` + `Editor`) | **Deferred to v2+** (single `Owner` in v1, extensible model) | Q10 |
| Structured CMS for all 6 v1 sections (no drag-and-drop builder) | **Confirmed for v1** (`Publication Status` `Draft`/`Published` on `Project`, `Education Entry`, `Experience Entry`; direct updates on singletons) | Q11, D2 |
| Built-in Analytics in CMS | **Confirmed for v1** (lightweight, cookie-free, bounded storage) | Q12 |
| Swappable Design Concepts / theme marketplace | **Dropped** (one cohesive space-inspired Light/Dark identity) | Q13 |
| Advanced visual effects (Parallax, GSAP/scroll, Orbital layouts, Floating panels, Glassmorphism, Particles) | **Confirmed direction for v1** (using mature libraries + performance/a11y/reduced-motion guardrails) | Q13 |
| Multi-language CMS & translations | **Deferred to v2+** (English-only v1, non-blocking architecture) | Q14 |
| Public SEO (titles, meta, URLs, Open Graph, sitemap, robots, noindex admin) | **Confirmed for v1** (CV PDF itself need not be indexed) | Q8 |
| Exploratory Microservices (AI, Doc Processing, Notification, Search) | **Excluded from v1** (modular monolith with clean internal boundaries) | Q15 |
| Realme GT Neo 3 (Android 14 / Termux) + Linux portability | **Confirmed for v1** (dedicated device, non-root baseline, Cloudflare Tunnel, local rotating logs) | Q2.1–Q2.4 |

---

## 5. Confirmed Success Criteria for v1 (Q17 — Confirmed)

1. **Public Portfolio Quality & Audience Fit:** All 6 public sections (`Home`, `Projects` + `Project Details`, `About` with Skills & Experience, `Education`, `CV`, `Contact`) are live in English with intuitive navigation serving HR/recruiters (Priority A), technical specialists/employers (Priority B), and potential clients (Secondary C).
2. **Media & Native Browser Viewing:** Images, short local MP4/WebM demo videos, original PDF CV, Education PDF certificates/diplomas, and project presentations display cleanly directly in the browser under strict size/MIME/storage limits, respecting the view-only download policy (and per-presentation `allowDownload` toggle).
3. **Immersive Visual Showcase & Usability:** Delivers a distinctive, space-inspired Light/Dark interactive experience with smooth choreographed effects, Mobile-First responsiveness, strong Core Web Vitals, and full `prefers-reduced-motion` accessibility.
4. **Self-Contained Admin CMS:** Single authenticated `Owner` can create, edit, draft/publish/unpublish, and delete all v1 content without code edits, manage Contact Messages (with built-in anti-spam), and view lightweight privacy-friendly built-in analytics.
5. **Production Operation on Realme GT Neo 3 & Portability:** Runs reliably as a modular monolith in non-root Termux on the dedicated Realme GT Neo 3 behind existing Cloudflare Tunnel (hiding home IP, zero paid services), maintains local rotating logs without leaking secrets, passes public SEO checks on indexable routes, and stays cleanly portable to a conventional Linux server or mini-PC.
