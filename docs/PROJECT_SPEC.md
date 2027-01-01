# Product & Visual Specification — Personal Developer Portfolio

**Status:** Approved MVP Specification (Phases 1 & 2 Complete)  
**Target Stack:** Next.js 16 (App Router, React 19, TypeScript) · Express 5 (Node.js 24, TypeScript) · PostgreSQL 18 (Drizzle ORM) · MongoDB Atlas (isolated cloud demo) · Local Filesystem Media · Nginx Reverse Proxy · Cloudflare Tunnel on Realme GT Neo 3 (Android 14 / Termux)

## Table of Contents

- [1. Product Purpose & Audience](#1-product-purpose--audience)
- [2. MVP Feature Scope](#2-mvp-feature-scope)
  - [2.1 Public Website (`/`)](#21-public-website-)
  - [2.2 Administrative Panel (`/admin`)](#22-administrative-panel-admin)
  - [2.3 Explicitly Excluded from MVP](#23-explicitly-excluded-from-mvp)
- [3. Core User Workflows](#3-core-user-workflows)
- [4. Functional & Non-Functional Requirements](#4-functional--non-functional-requirements)
  - [4.1 Functional Requirements](#41-functional-requirements)
  - [4.2 Non-Functional Requirements](#42-non-functional-requirements)
- [5. Visual & UI/UX Specification (Phase 2)](#5-visual--uiux-specification-phase-2)
  - [5.1 Design Research & Critique Summary](#51-design-research--critique-summary)
  - [5.2 Design Tokens](#52-design-tokens)
  - [5.3 Typography & Copy Rules](#53-typography--copy-rules)
  - [5.4 Responsive Breakpoints (Mobile-First)](#54-responsive-breakpoints-mobile-first)
  - [5.5 Page Layout Blueprints](#55-page-layout-blueprints)
  - [5.6 Interaction & Accessibility Conventions](#56-interaction--accessibility-conventions)
- [6. Acceptance Criteria & Definition of Done Alignment](#6-acceptance-criteria--definition-of-done-alignment)

---

## 1. Product Purpose & Audience

Deliver a polished, fast, secure, English-language personal portfolio website for a Full-Stack web developer, suitable for public presentation to:

1. **Technical recruiters and hiring managers** evaluating real production craftsmanship, project depth, and downloadable CV/resume.
2. **Fellow software engineers** reviewing architecture, code quality, demos, and live system capabilities.
3. **Course instructor** grading the final individual Full-Stack assignment:
   - Task 1 (70%): Full-Stack application and specification.
   - Task 2 (20%): GitHub repository and local run instructions.
   - Task 3 (10%): Comprehensive QA across 5 mandatory categories.
   - Bonus (up to 10 points): Live production deployment.

The application runs end-to-end on real hardware (Realme GT Neo 3 via Termux) while remaining portable to any standard Linux host without Android-specific business-logic coupling.

---

## 2. MVP Feature Scope

### 2.1 Public Website (`/`)

All public content is authored in English, server-rendered or statically rendered where appropriate for SEO, and responsive from `360px` mobile screens upward.

1. **Home (`/`)**
   - Clear developer introduction, professional headline, and concise personal summary.
   - Featured projects showcase linking to individual detail pages.
   - High-level skills overview.
   - Clear contact call to action and CV/Resume access.
2. **About (`/about`)**
   - Developer profile, background, engineering focus, and technical interests.
   - Downloadable CV/Resume entry point.
3. **Skills (`/skills`)**
   - Structured skill categories (e.g., Frontend, Backend, Databases, Infrastructure & Tooling) with technologies and tools managed via the admin panel.
4. **Projects Gallery (`/projects`) & Project Detail (`/projects/[slug]`)**
   - Filterable/browsable published project gallery with project summaries, key technologies, and preview visuals.
   - Individual SEO-indexable project detail pages featuring:
     - Project title, summary, status/date, and technologies used.
     - Purpose, engineering challenges, and implementation details.
     - Image gallery (screenshots and photographs).
     - Short local demonstration videos served with HTTP `Range` support for smooth browser playback and seeking.
     - Downloadable or viewable PDF presentations and approved project documents.
     - External links to GitHub repository and live demonstration when available.
5. **Contact (`/contact`)**
   - Public contact information and professional links (GitHub, LinkedIn, email, etc.).
   - Functional contact form (name, email, subject, message) with strict server-side Zod validation, rate limiting, and persistence in PostgreSQL.
   - Clear validation feedback and confirmation states.
6. **CV / Resume (`/cv` or direct download via `/media/cv/...`)**
   - Publicly accessible downloadable resume file (PDF) managed by the Owner in the admin panel.

### 2.2 Administrative Panel (`/admin`)

Protected single-owner administrative interface separated cleanly from public visitor routes. There is **no public registration** and **no multi-role RBAC** in the MVP.

#### Owner Authentication & Security

- Login with username/email + password (verified against Argon2id hash).
- Mandatory TOTP two-factor authentication (RFC 6238 via `otplib`) with QR setup during initial bootstrap/enrollment.
- Single-use recovery codes (stored as Argon2id/SHA-256 hashes, consumed upon use).
- Server-side sessions stored in PostgreSQL (`HttpOnly`, `Secure` behind HTTPS proxy, `SameSite=Lax` cookies).
- CSRF protection on state-changing requests.
- Authentication rate limiting and clean session termination on logout.

#### Editable Portfolio Content

- **Profile & About:** Display name, headline, short summary, full bio, location, availability, contact details, social links.
- **Homepage & SEO Metadata:** Hero headline/subheadline, featured project selection/ordering, default site title/description/OG metadata.
- **Skills:** Create, edit, reorder, categorize, and delete skills.
- **CV / Resume:** Upload, replace, view, and remove the active PDF resume.
- **Projects CRUD:** Create, edit, publish/unpublish (draft/published status), feature/unfeature, reorder, and delete projects with slug management.
- **Project Media Management:** Upload, reorder, update alt text/captions, replace, and delete project images, short demonstration videos, and PDF/approved documents stored locally on disk with metadata in PostgreSQL.
- **Contact Messages Inbox:** List, read, mark read/unread, and delete visitor contact submissions.
- **Isolated Cloud Database Demo (MongoDB Atlas):** Dedicated administrative panel section demonstrating live CRUD operations (create, list, update, delete diagnostic/demo entries) against a dedicated MongoDB Atlas collection. When `MONGODB_URI` is absent or Atlas is unreachable, the UI clearly reports an unavailable state while the rest of the portfolio operates normally without degradation.

### 2.3 Explicitly Excluded from MVP

Tracked in `docs/BACKLOG.md`:

- Public user registration or additional editor/admin roles.
- Full CMS or visual drag-and-drop page builder.
- Microservices, Redis, Kubernetes, message queues, or background worker clusters.
- Gemini API / AI chatbot inside the website.
- External media hosting (Cloudflare R2/Stream, S3, YouTube embeds required for demos).
- Automated cross-database synchronization between PostgreSQL and MongoDB Atlas.
- Multi-language UI (architecture remains clean for future i18n without implementing multiple locales now).
- Custom backup subsystem inside the app.

---

## 3. Core User Workflows

1. **Visitor discovers portfolio & evaluates work:** Lands on `/` -> scans headline and featured projects -> opens `/projects/[slug]` -> views screenshots, seeks through a local demo video, downloads/opens PDF presentation -> clicks GitHub link -> downloads CV -> submits inquiry on `/contact` -> receives confirmation.
2. **Owner logs in securely:** Navigates to `/admin/login` -> enters email/username + password -> completes TOTP 6-digit verification (or uses a one-time recovery code) -> receives authenticated session -> accesses `/admin` dashboard.
3. **Owner publishes a new project with media:** Opens `/admin/projects` -> creates draft project -> uploads screenshots, demo MP4 video, and PDF deck -> adds alt texts and orders media -> marks project as `published` (and optionally `featured`) -> verifies it immediately appears on `/projects` and `/projects/[slug]`.
4. **Owner reviews contact inquiry:** Opens `/admin/messages` -> reads stored inquiry -> marks as read or deletes spam.
5. **Owner demonstrates MongoDB Atlas integration:** Opens `/admin/cloud-demo` -> verifies live Atlas connection status -> creates a demo note in Atlas -> reloads to confirm persistence -> updates and deletes the note.

---

## 4. Functional & Non-Functional Requirements

### 4.1 Functional Requirements

- **FR-01:** Clear separation between `apps/web` (Next.js App Router) and `apps/api` (Express REST API), sharing validation schemas and DTO types via `packages/shared`.
- **FR-02:** All primary portfolio data, sessions, contact messages, and media metadata are persisted in PostgreSQL 18 via versioned Drizzle SQL migrations.
- **FR-03:** MongoDB Atlas integration performs genuine CRUD against a dedicated collection and degrades gracefully without affecting PostgreSQL-backed features.
- **FR-04:** Local file uploads validate MIME types via magic bytes (not file extensions alone), generate safe UUID filenames, enforce configurable size limits (images `<= 10 MB`, documents `<= 20 MB`, short videos `<= 50 MB`), prevent path traversal, and store files in configurable `MEDIA_STORAGE_DIR` outside Git.
- **FR-05:** Local video delivery supports HTTP `Range` (`206 Partial Content`, `Accept-Ranges: bytes`, `Content-Range`) so browsers can stream and seek short videos through Nginx and Cloudflare Tunnel.
- **FR-06:** Server-side Zod validation enforces all input boundaries; frontend validation is strictly for UX.

### 4.2 Non-Functional Requirements

- **NFR-01 Performance:** Mobile-first responsive rendering; target Lighthouse Performance `>= 85` on desktop and mobile; lean client JavaScript bundles using React Server Components by default.
- **NFR-02 Security:** Argon2id password hashing, TOTP 2FA + hashed recovery codes, PostgreSQL-backed `HttpOnly` session cookies, CSRF protection, `helmet` security headers, rate limiting on auth and contact endpoints, parameterized Drizzle queries (SQL injection prevention), output sanitization/React escaping (XSS prevention), zero stack traces returned to clients, and PostgreSQL/Express bound strictly to `127.0.0.1`.
- **NFR-03 Accessibility (WCAG 2.1 AA):** Full keyboard navigation, visible `:focus-visible` outlines, color contrast `>= 4.5:1` for normal text and `>= 3:1` for large text/UI controls, semantic landmarks (`header`, `nav`, `main`, `footer`), proper `h1`–`h3` hierarchy, explicit form labels and `aria-describedby` error messages, descriptive `alt` text on images, and `prefers-reduced-motion` support.
- **NFR-04 Technical SEO:** SSR/SSG for public pages, unique `<title>` and `<meta name="description">` per route, canonical URLs derived from configurable `PUBLIC_SITE_URL`, Open Graph tags, Schema.org JSON-LD (`Person`, `WebSite`, `CreativeWork`/`SoftwareSourceCode`), dynamic `/sitemap.xml`, `/robots.txt`, and clean URL slugs.
- **NFR-05 Operability & Portability:** Build on Windows, deploy platform-independent JS artifacts to Realme GT Neo 3 (Termux, ARM64); single Termux start/stop control menu (`portfolio.sh`); no Android-specific code inside `apps/web` or `apps/api`.

---

## 5. Visual & UI/UX Specification (Phase 2)

### 5.1 Design Research & Critique Summary

Guided by the `frontend-design`, `gemini-frontend-design`, and `web-design-guidelines` skills, the visual identity deliberately avoids generic AI portfolio tropes (warm cream + terracotta, dark slate + neon purple/green, 50/50 hero splits with 3-column KPI strips, ALL-CAPS eyebrow labels, decorative `01`/`02` numbering, and nested SaaS card cages).

**Chosen Visual Direction — Architectural Blueprint Light:** A crisp, bright, high-contrast engineering aesthetic modeled after architectural drafting sheets and precision industrial manuals. Whitespace, 1px structural hairlines, disciplined geometric typography, and generous media frames let the developer's projects and technical writing speak without decorative clutter.

### 5.2 Design Tokens

```css
:root {
  /* Palette (WCAG AA verified) */
  --color-bg: #f8fafc; /* Cool Alabaster page canvas */
  --color-surface: #ffffff; /* Elevated sheet, form, media frame */
  --color-surface-subtle: #eff4f9; /* Alternating section band & table header */
  --color-border: #d6e0eb; /* 1px architectural hairline */
  --color-border-strong: #94a3b8; /* Interactive input/focus border */
  --color-ink: #0f172a; /* Primary text (~17.5:1 on bg) */
  --color-ink-muted: #475569; /* Secondary text (~7.1:1 on bg) */
  --color-accent: #1d4ed8; /* Blueprint Cobalt (~6.5:1 on white/bg) */
  --color-accent-hover: #1e40af; /* Deep Cobalt hover state */
  --color-accent-soft: #dbeafe; /* Subtle active navigation highlight */
  --color-success: #15803d; /* Verified/healthy state */
  --color-warning: #b45309; /* Degraded/unavailable state */
  --color-danger: #b91c1c; /* Destructive/error state */

  /* Typography */
  --font-display: "Space Grotesk", system-ui, -apple-system, sans-serif;
  --font-body: "IBM Plex Sans", system-ui, -apple-system, sans-serif;

  /* 3-step body scale (+ exempt hero H1 and navbar wordmark) */
  --text-hero: clamp(2.75rem, 7vw, 5.25rem);
  --text-section: clamp(1.75rem, 3vw, 2.25rem);
  --text-body: 1rem; /* 16px, line-height 1.65 */
  --text-sm: 0.875rem; /* 14px metadata, labels, nav */
  --text-table: 0.8125rem; /* 13px compact admin tables only */

  /* Spacing scale (8px architectural grid) */
  --space-1: 0.25rem; /* 4px */
  --space-2: 0.5rem; /* 8px */
  --space-3: 0.75rem; /* 12px */
  --space-4: 1rem; /* 16px */
  --space-6: 1.5rem; /* 24px */
  --space-8: 2rem; /* 32px */
  --space-12: 3rem; /* 48px */
  --space-16: 4rem; /* 64px */
  --space-24: 6rem; /* 96px */

  /* Geometry & Motion */
  --radius-sm: 4px;
  --radius-md: 8px;
  --container-max: 72rem; /* 1152px */
  --prose-max: 65ch;
  --ease-out: cubic-bezier(0.22, 1, 0.36, 1);
  --duration-fast: 160ms;
  --duration-normal: 220ms;
}
```

### 5.3 Typography & Copy Rules

- **Two font families maximum:** `Space Grotesk` (headings & brand wordmark) + `IBM Plex Sans` (body prose, forms, UI controls, using `font-variant-numeric: tabular-nums` for dates, file sizes, and counts). Loaded via `next/font/google` with `display: "swap"`.
- **Sentence case everywhere** for headings, buttons, navigation links, and table headers. No ALL-CAPS eyebrow labels or decorative category pills.
- **Active, concrete microcopy:** Button labels state the exact action (`Save project`, `Upload video`, `Send message`, `Download resume`). Errors state what failed and how to resolve it.
- **Consistent body sizing:** Consecutive paragraphs and bullet lists share `--text-body` (`1rem`), max measure `65ch`.

### 5.4 Responsive Breakpoints (Mobile-First)

- **Base (`< 640px`):** Single-column layout, `16px` horizontal padding, touch targets `>= 44×44px`, compact mobile header with accessible slide-down/drawer navigation menu.
- **`sm` (`640px+`):** Two-column grids for compact skill groups and media thumbnails, `24px` page gutters.
- **`md` (`768px+`):** Single-line desktop navigation bar (brand wordmark left, clean links right), asymmetric editorial splits for project showcases and about layout.
- **`lg` (`1024px+`):** Full `1152px` architectural grid, wide featured-project showcase stage, persistent left sidebar in `/admin`.

### 5.5 Page Layout Blueprints

- **Navigation Header:** Single compact row (`height: 64px`), prominent brand wordmark (`Space Grotesk`, 700), concise links (`Projects`, `About`, `Skills`, `Contact`, `Resume`). Transparent at `y = 0` over `--color-bg`; transitions to subtle `1px solid var(--color-border)` bottom border + backdrop surface on scroll. Skip-to-content link as first focusable element.
- **Home (`/`):** Full-width architectural headline (`h1`) anchored left on clean paper canvas (no 50/50 split, no KPI bar), one concise summary line (`<= 25` words), single primary CTA (`View projects`), followed immediately by a wide lead project showcase frame. Below the fold: selected projects in an asymmetric alternating editorial rhythm, grouped skills matrix with hairline dividers (no card soup), and a crisp contact section.
- **Projects Gallery (`/projects`):** Direct page title (`h1`), segmented/tab technology filter control (non-button-wall style), and 2-column responsive gallery with 16:9 media thumbnails, title, plain-text technology list, and concise outcome summary.
- **Project Detail (`/projects/[slug]`):** Full-width header with title, summary, external repository/live links, and metadata row -> large primary media stage (screenshot gallery + native HTML5 `<video controls preload="metadata">` player for local demos) -> structured narrative (`Purpose`, `Challenges`, `Implementation`) constrained to `65ch` -> downloadable/viewable PDF document list.
- **Contact (`/contact`):** Clean two-column desktop (stacked mobile) split: direct links & availability on left, accessible validated form with inline field errors on right.
- **Admin Panel (`/admin`):** Opens directly into the workspace (zero hero banner). Fixed/collapsible left navigation sidebar (`Overview`, `Profile & SEO`, `Projects`, `Skills`, `CV / Resume`, `Messages`, `Cloud Demo`, `Sign out`) and focused white content sheet (`--color-surface`) with hairline borders, clear primary save actions, and unambiguous upload/validation feedback.

### 5.6 Interaction & Accessibility Conventions

- Explicit CSS transitions only (`color`, `background-color`, `border-color`, `transform`, `opacity`) — never `transition: all`.
- `@media (prefers-reduced-motion: reduce)` disables all non-essential transitions and transforms.
- Focus rings (`2px solid var(--color-accent); outline-offset: 2px`) visible on every interactive control via `:focus-visible`.
- Status indicators always pair color with clear text labels (never color alone).

---

## 6. Acceptance Criteria & Definition of Done Alignment

1. **Phase 1–3 Milestone:** Complete specification, visual spec, modular monorepo foundation (`apps/web`, `apps/api`, `packages/shared`), `AGENTS.md`, required `docs/`, passing lint/typecheck/build/foundation tests, and clean Git history pushed to `Valeras17/personal-developer-portfolio`.
2. **Product DoD:** Every public page, admin CRUD workflow, Argon2id + TOTP 2FA + recovery code flow, local media upload + HTTP `Range` video playback, PostgreSQL storage, isolated MongoDB Atlas live CRUD, SEO metadata/sitemap/robots, production build, Termux start/stop menu, and live public Cloudflare Tunnel access verified on Realme GT Neo 3.
3. **Course Assignment DoD:** Detailed specification, documented AI process with shareable conversation links, clean public GitHub repo with verified local run instructions, `docs/QA_REPORT.md` covering all 5 mandatory categories (Performance, Accessibility, Best Practices, SEO, Agentic Browsing), screenshots, and demonstration video.
