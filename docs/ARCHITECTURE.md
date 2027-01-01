# System Architecture — Personal Developer Portfolio

**Architecture Style:** Modular Monolith (npm workspaces)  
**Target Environments:** Windows 10 + Docker (Development) · Realme GT Neo 3 / Android 14 / Termux (Production) · Linux Portable

---

## 1. High-Level Topology

```mermaid
flowchart LR
  Visitor["Visitor / Owner Browser"] --> CF["Cloudflare Tunnel (cloudflared)"]
  subgraph Host["Production Host: Realme GT Neo 3 (Termux) / Linux"]
    CF --> NG["Nginx Reverse Proxy 127.0.0.1:8081"]
    NG -->|"/"| WEB["Next.js 16 Standalone 127.0.0.1:3000"]
    NG -->|"/api/*"| API["Express 5 REST API 127.0.0.1:4000"]
    NG -->|"/media/*"| API
    WEB -->|"Server-side fetch (loopback)"| API
    API --> PG[("PostgreSQL 18 127.0.0.1:5432")]
    API --> FS["Local Filesystem (MEDIA_STORAGE_DIR)"]
  end
  API -.->|"Isolated optional module"| ATLAS[("MongoDB Atlas")]
```

### Single-Origin Routing Strategy

Nginx listens on `127.0.0.1:8081` as the single entry point exposed to Cloudflare Tunnel:

- `/api/*` -> `http://127.0.0.1:4000` (Express REST API)
- `/media/*` -> `http://127.0.0.1:4000` (Express local file streaming with `Range` support)
- `/*` -> `http://127.0.0.1:3000` (Next.js App Router public website and `/admin` UI)

Because frontend, API, and media share one public origin, browser requests are **same-origin** (no fragile cross-origin cookie/CORS hacks needed when Quick Tunnel rotates its `*.trycloudflare.com` hostname).

---

## 2. Repository & Package Boundaries

| Workspace                               | Responsibility                                                                                                                                                              | Constraints                                                                                                                                     |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/shared` (`@portfolio/shared`) | Shared DTO types, Zod schemas, shared constants (media limits, allowed MIME types, status enums).                                                                           | Pure TypeScript, zero runtime Node/DOM/DB side effects.                                                                                         |
| `apps/api` (`@portfolio/api`)           | Express 5 REST API, authentication & 2FA, Drizzle PostgreSQL layer, isolated MongoDB Atlas client, local media storage & Range streaming, input validation, error handling. | Compiles to pure JS (`dist/`); production deps strictly Android ARM64 compatible (`pg`, `drizzle-orm`, `mongodb`, `otplib`, `@node-rs/argon2`). |
| `apps/web` (`@portfolio/web`)           | Next.js 16 App Router SSR/SSG public portfolio, SEO (`metadata`, JSON-LD, `sitemap.xml`, `robots.txt`), and protected `/admin` UI consuming `/api/*`.                       | Built on Windows with `output: "standalone"`; never embeds database drivers or secrets.                                                         |

---

## 3. Backend Modular Structure & SOLID Design

Inside `apps/api/src/`:

```text
src/
├── config/          # Environment parsing & validation (Zod), immutable typed config
├── db/              # PostgreSQL pool, Drizzle instance, schema, programmatic migrator
├── infra/           # MongoDB Atlas optional client, filesystem storage adapter, logger
├── middleware/      # Security headers, rate limiting, auth/session guard, CSRF, error handler
├── modules/
│   ├── health/      # GET /api/health (liveness & DB/Atlas readiness summary)
│   ├── auth/        # Owner login, TOTP 2FA, recovery codes, sessions, logout
│   ├── content/     # Public & Owner profile, about, skills, SEO settings (T4.4)
│   ├── projects/    # Public catalog/detail (published-only) + Owner CRUD & media linking (T4.4)
│   ├── media/       # Secure uploads, magic-byte validation, metadata, Range streaming, CV
│   ├── contact/     # Public contact form submission (rate-limited + honeypot) + Owner inbox CRUD (T4.6)
│   └── cloud-demo/  # Isolated MongoDB Atlas status & CRUD demonstration module (T4.7)
├── app.ts           # Express application factory (testable via Supertest without listening)
└── server.ts        # Process bootstrap, graceful shutdown on SIGTERM/SIGINT
```

### Practical SOLID Application

- **Single Responsibility (SRP):** Routes handle HTTP wiring; controllers extract/serialize HTTP payloads; services encapsulate domain rules; repositories encapsulate Drizzle/MongoDB queries.
- **Open/Closed (OCP):** Media validators and storage adapters accept configurable MIME/size policies without rewriting upload routes; domain modules mount cleanly on Express routers.
- **Liskov Substitution (LSP):** Repository and storage interfaces allow substituting mock/in-memory implementations in unit tests without altering service behavior.
- **Interface Segregation (ISP):** Separate read-only public query interfaces from administrative mutation services.
- **Dependency Inversion (DIP):** Services depend on repository/storage contracts injected during app composition (`createApp(deps)`), making Supertest and unit testing deterministic without global singletons.

---

## 3.1 Frontend Modular Structure (`apps/web/src/` — Completed in Phases 5 & 6)

```text
apps/web/src/
├── styles/
│   └── tokens.css           # Architectural Blueprint Light semantic CSS custom properties
├── lib/
│   ├── site-config.ts       # Validated PUBLIC_SITE_URL (http/https only) and INTERNAL_API_URL config
│   ├── seo.ts               # Central absolute canonical, public media URL, Open Graph & Twitter metadata builder
│   ├── json-ld.ts           # XSS-safe JSON-LD serializer & Schema.org builders (WebSite, Person, ProfilePage, CollectionPage, Project, BreadcrumbList)
│   ├── public-api.ts        # Server-only API client (cache: "no-store", React cache() dedupe, HEAD /media/:id, 5s timeout)
│   ├── contact-client.ts    # Same-origin browser submission client for POST /api/contact (400/429/network handling)
│   ├── navigation.ts        # Public navigation registry (all 6 public routes active)
│   ├── admin-api-client.ts  # Reusable same-origin browser AdminApiClient (credentials: "include", in-memory CSRF, 401 hooks, JSON/FormData)
│   ├── admin-content-api.ts # Typed AdminApiClient wrappers & validators for all admin modules (dashboard, profile, SEO, skills, CV, projects, media, messages, cloud-demo)
│   ├── admin-auth-server.ts # Server-side session verification forwarding request cookies to GET /api/auth/me (fail-closed)
│   └── admin-navigation.ts  # Admin workspace navigation registry (all 8 workspace routes active)
├── components/
│   ├── layout/              # Reusable Container (forwards ARIA/HTML attrs), SiteHeader, SiteFooter, SiteShell
│   ├── public/              # Server-rendered StateNotice (empty/unavailable), SocialLinksList, PageLoading
│   ├── projects/            # ProjectsFilterGallery (technology filter) & ProjectImageGallery (keyboard lightbox)
│   ├── contact/             # Accessible ContactForm reusing @portfolio/shared contactSubmissionSchema
│   ├── seo/                 # Typed JsonLdScript rendering escaped application/ld+json
│   └── admin/               # AdminAuthContext, AdminWorkspaceShell, AdminLoginForm, AdminDashboardView, AdminProfileSeoView, AdminSkillsView, AdminCvView, AdminProjectsView, AdminMediaView, AdminMessagesView, AdminCloudDemoView
└── app/
    ├── globals.css          # Base reset, typography, layout primitives, admin shell & form styles, responsive & reduced-motion CSS
    ├── layout.tsx           # RootLayout: next/font/google (Space Grotesk + IBM Plex Sans), default OG/Twitter/robots, SkipLink
    ├── sitemap.ts           # Dynamic /sitemap.xml (static routes, deliverable /cv, validated published projects, API-down fallback)
    ├── robots.ts            # Dynamic /robots.txt (Allow / & /media/; Disallow /admin & /api; absolute Sitemap URL)
    ├── (public)/
    │   ├── layout.tsx       # Public route group wrapping public routes in SiteShell with live profile title
    │   ├── error.tsx        # Safe error boundary without leaking raw errors or stack traces
    │   ├── page.tsx         # SSR Home (/) — /api/profile, /api/projects?featured=true, /api/skills + WebSite/Person JSON-LD
    │   ├── about/           # SSR About (/about) + ProfilePage JSON-LD + route-scoped loading.tsx
    │   ├── skills/          # SSR Skills (/skills) + route-scoped loading.tsx
    │   ├── projects/        # SSR Projects Gallery (/projects + CollectionPage JSON-LD) & Detail (/projects/[slug] + Project JSON-LD + not-found.tsx)
    │   ├── contact/         # SSR Contact (/contact) + validated ContactForm & route-scoped loading.tsx
    │   └── cv/              # SSR Resume/CV (/cv) backed by /api/profile + embedded responsive PDF viewer via /media/:id (noindex when absent)
    └── admin/
        ├── layout.tsx       # Shared noindex/nofollow metadata for all /admin/* routes
        ├── login/page.tsx   # SSR /admin/login (redirects authenticated sessions to /admin; renders 2-step AdminLoginForm)
        └── (workspace)/
            ├── layout.tsx   # Protected workspace layout: requireServerAdminSession() -> AdminWorkspaceShell
            ├── page.tsx     # Protected /admin Dashboard (re-verifies session -> AdminDashboardView)
            ├── profile/     # Protected /admin/profile (Profile, About & Default SEO management)
            ├── skills/      # Protected /admin/skills (Categorized Skills CRUD & reorder)
            ├── cv/          # Protected /admin/cv (PDF CV upload, active assignment & archived deletion)
            ├── projects/    # Protected /admin/projects (Projects CRUD & per-project media upload/reorder/alt-text)
            ├── media/       # Protected /admin/media (Media Manager library for images, videos, PDFs)
            ├── messages/    # Protected /admin/messages (Paginated Contact Messages inbox with read/unread & delete)
            ├── cloud-demo/  # Protected /admin/cloud-demo (Isolated MongoDB Atlas status & CRUD demonstration)
            └── error.tsx    # Safe admin error boundary without leaking internals
```

Using the `(public)` App Router route group keeps the public header/footer cleanly separated from the `/admin` workspace, while `/admin/(workspace)` separates the protected sidebar shell from `/admin/login`. All dynamic public routes, admin routes, `sitemap.ts`, and `robots.ts` use `export const dynamic = "force-dynamic"` with `cache: "no-store"` over loopback `INTERNAL_API_URL`, evaluating `PUBLIC_SITE_URL` at request time (never trusting incoming `Host` headers) so canonicals, Open Graph URLs, JSON-LD `@id`/URLs, `/sitemap.xml`, and `/robots.txt` stay accurate across dynamic Quick Tunnel hostnames and custom domains alike. Browser contact submissions and administrative requests target same-origin `/api/*` paths directly with `credentials: "include"`, preserving genuine browser `Origin` headers, HttpOnly cookies, and client IP rate limiting. Loading boundaries (`loading.tsx`) are scoped to non-404 public segments (`/about`, `/skills`, `/contact`, `/cv`) rather than wrapping `/projects/[slug]`, ensuring unknown or unpublished project slugs return a genuine HTTP `404` status alongside the segment `not-found.tsx` UI.

### 3.2 Administrative Session Protection & CSRF Strategy (Implemented & Verified in T6.1)

- **Authoritative Backend Boundary:** Express (`requireOwnerAuth`, `requireCsrf`, `originGuard`, and PostgreSQL `sessions`) remains the sole security authority. The frontend never stores session tokens or secrets in `localStorage`/`sessionStorage` and never reads `HttpOnly` cookies from JavaScript.
- **Server-Side Route Protection (`admin-auth-server.ts`):** Both `/admin/(workspace)/layout.tsx` and `/admin/(workspace)/page.tsx` execute `requireServerAdminSession()`, forwarding incoming request cookies (`await cookies()`) to `GET ${INTERNAL_API_URL}/api/auth/me` with `cache: "no-store"`. Unauthenticated, pre-auth-only, revoked, expired, or unverifiable requests receive an immediate server redirect (`307`) to `/admin/login` before any protected workspace HTML is rendered. Conversely, `/admin/login` checks `getCachedServerAdminSession()` and redirects already-authenticated owners directly to `/admin`.
- **Client-Side Auth State & 401 Recovery (`AdminAuthContext.tsx` / `AdminWorkspaceShell.tsx`):** Hydrates from the server-verified session (or validates `GET /api/auth/me` in a non-flashing loading state if mounted client-side), subscribes to `AdminApiClient` `401` events to clear state and redirect once to `/admin/login?reason=session_expired` without redirect loops, and only clears auth state on logout after `POST /api/auth/logout` succeeds (reporting errors visibly if logout fails).
- **Two-Step Login & CSRF Contract (`AdminLoginForm.tsx` / `admin-api-client.ts`):**
  - `POST /api/auth/login` (`{ identifier, password }`) and `POST /api/auth/verify-2fa` (`{ totpCode }` or `{ recoveryCode }`) run with `credentials: "include"` and no `X-CSRF-Token` (matching backend `originGuard` + short-lived `portfolio_preauth` cookie). Password acceptance alone transitions to step 2 without authenticating; after 2FA succeeds, the client explicitly confirms `GET /api/auth/me` before navigating to `/admin`.
  - Authenticated mutations (`POST /api/auth/logout` and `/api/admin/*` JSON or `FormData` writes) acquire a session-bound token via `GET /api/auth/csrf`, hold it strictly in memory, attach `X-CSRF-Token`, refresh and retry once on `403 CSRF_INVALID` (never retrying `403 ORIGIN_NOT_ALLOWED`), and clear the cached token on logout or `401`.
- **Admin Dashboard, Profile, SEO, Skills & CV Views (`T6.2`):**
  - `/admin` (`AdminDashboardView`) aggregates live status from `GET /api/admin/profile`, `GET /api/admin/projects`, `GET /api/admin/skills`, and `GET /api/admin/contact?limit=1` (rendering aggregate counts only; private contact content is never rendered on the dashboard) with partial-failure resilience.
  - `/admin/profile` (`AdminProfileSeoView`) edits Profile & About via `PUT /api/admin/profile` (`upsertProfileSchema`, preserving existing SEO/CV columns) and Default SEO via `PATCH /api/admin/seo` (`updateSeoSchema`), displaying server-controlled `canonicalBaseUrl` (`PUBLIC_SITE_URL`) strictly read-only and restricting Open Graph image selection to real image assets from `GET /api/admin/media?kind=image`.
  - `/admin/skills` (`AdminSkillsView`) manages categorized skills via `GET`/`POST /api/admin/skills`, `PATCH`/`DELETE /api/admin/skills/:id`, and `PUT /api/admin/skills/reorder`.
  - `/admin/cv` (`AdminCvView`) uploads PDF resumes via `POST /api/admin/media/cv` (`FormData` + CSRF), manages active assignment via `PATCH /api/admin/profile`, and deletes unassigned CV archives via `DELETE /api/admin/media/:id`. Because public pages render dynamically with `cache: "no-store"`, saved updates appear immediately on `/`, `/about`, `/skills`, and `/cv`.
- **Admin Projects CRUD & Media Manager UI (`T6.3`):**
  - `/admin/projects` (`AdminProjectsView`) manages full project lifecycle via `GET`/`POST /api/admin/projects`, `PATCH`/`DELETE /api/admin/projects/:id`, and atomic project media association/ordering via `PUT /api/admin/projects/:id/media` alongside inline direct uploads (`POST /api/admin/media/upload`) and alt-text/caption edits (`PATCH /api/admin/media/:id`). Draft projects remain strictly `404` for unauthenticated visitors while Owner previews work via authenticated `/media/:id`.
  - `/admin/media` (`AdminMediaView`) manages local images (JPG/PNG/WebP), short videos (MP4/WebM with native `<video controls preload="metadata">` HTTP `Range` preview), and PDF documents via `GET /api/admin/media`, `POST /api/admin/media/upload`, `PATCH /api/admin/media/:id`, and `DELETE /api/admin/media/:id` (protecting active CV and OG image assets from deletion per server `409 MEDIA_IN_USE`).
- **Admin Contact Inbox & Isolated MongoDB Atlas Cloud Demo (`T6.4`):**
  - `/admin/messages` (`AdminMessagesView`) renders the paginated visitor inbox via `GET /api/admin/contact`, `PATCH /api/admin/contact/:id` (read/unread toggle with CSRF), and `DELETE /api/admin/contact/:id` (confirmed delete with CSRF), rendering all visitor fields strictly as escaped React text.
  - `/admin/cloud-demo` (`AdminCloudDemoView`) displays live MongoDB Atlas connection state (`GET /api/admin/cloud-demo/status`) with graceful `disabled`/`unavailable` fallback and live reconnection without server restart; when connected, provides full CSRF-protected CRUD and exact-category filtering over `/api/admin/cloud-demo/entries` strictly isolated from PostgreSQL.

---

## 4. Database Responsibilities & Isolation

### 4.1 PostgreSQL 18 (Primary Database — Local on Phone / Docker in Dev)

- **Driver & ORM:** `pg` + `drizzle-orm/node-postgres` + `drizzle-kit` SQL migrations (`apps/api/src/db/schema.ts`, `apps/api/drizzle/0000_initial_schema.sql`, programmatic migrator in `apps/api/src/db/migrator.ts`).
- **Tables (implemented & verified in T4.1):**
  - `owner_users` (UUID PK, unique `username`/`email`, Argon2id `password_hash`, protected `totp_secret_encrypted`, `totp_enabled`, timestamps)
  - `owner_recovery_codes` (UUID PK, FK `owner_user_id -> owner_users.id ON DELETE CASCADE`, unique `code_hash`, `used_at`, `created_at`)
  - `sessions` (UUID PK, FK `owner_user_id -> owner_users.id ON DELETE CASCADE`, unique `token_hash`, `csrf_secret`, `two_factor_verified`, `ip_address`, `user_agent`, `expires_at`, `revoked_at`, `last_seen_at`, `created_at`)
  - `site_profile` (UUID PK, singleton enforced via `singleton_key = 'default'` CHECK + unique index, profile/about/contact/social JSONB/SEO defaults, nullable FKs `og_image_media_id` and `active_cv_media_id -> media_assets.id ON DELETE SET NULL`)
  - `skills` (UUID PK, unique `(category, name)`, `proficiency`, non-negative `sort_order`, timestamps)
  - `projects` (UUID PK, unique `slug`, title/summary/purpose/challenges/implementation, `technologies` JSONB, `repo_url`, `live_url`, `project_status` enum `draft|published`, `featured`, non-negative `sort_order`, `published_at`, timestamps)
  - `media_assets` (UUID PK, nullable FK `project_id -> projects.id ON DELETE CASCADE`, `media_kind` enum `image|video|document|cv`, unique `storage_key`, `original_filename`, `mime_type`, non-negative `size_bytes`, `alt_text`, `caption`, non-negative `sort_order`, timestamps)
  - `contact_messages` (UUID PK, `sender_name`, `sender_email`, `subject`, `message`, `is_read`, `read_at`, `created_at`)
- **Security:** Bound strictly to `127.0.0.1:5432`; production `pg_hba.conf` enforces `scram-sha-256` on loopback TCP and `peer` for local Termux socket admin; non-superuser application role `portfolio_app`.

### 4.2 MongoDB Atlas (Isolated Cloud Database Integration — Implemented & Verified in T4.7)

- **Purpose:** Satisfies the required additional cloud database demonstration with real CRUD operations in the admin panel (`/admin/cloud-demo`, API `/api/admin/cloud-demo/*`).
- **Connection Layer (`apps/api/src/infra/mongodb.service.ts`):**
  - Uses the official pure-JS `mongodb` Node.js driver (`ServerApiVersion.v1`, `strict: true`, `deprecationErrors: true`) with configurable bounded timeouts (`MONGODB_SERVER_SELECTION_TIMEOUT_MS=5000`, `MONGODB_CONNECT_TIMEOUT_MS=5000`, `MONGODB_MAX_POOL_SIZE=5`).
  - Lazy, non-blocking initialization deduplicates concurrent `connect()` calls and exposes four explicit states: `disabled`, `connecting`, `connected`, and `unavailable` (zero credentials, URIs, or driver stack traces ever exposed to API responses or logs).
  - Cleanly closes the `MongoClient` on graceful shutdown (`SIGTERM`/`SIGINT`) and automatically recovers on subsequent requests when Atlas returns without requiring a server restart.
- **Collection & Endpoints (`apps/api/src/modules/cloud-demo/`):**
  - Hardcoded server-side collection `portfolio_cloud_demo_entries` (`_id`, `title`, `category`, `notes`, `createdAt`, `updatedAt`); clients cannot supply collection names, database names, or MongoDB query operators.
  - Owner-only routes protected by `requireOwnerAuth` (and `requireCsrf` on mutations): `GET /api/admin/cloud-demo/status`, `GET /api/admin/cloud-demo/entries` (bounded pagination, exact-string `category` filter via `$eq`, deterministic sort `{ createdAt: -1, _id: -1 }`), `GET /api/admin/cloud-demo/entries/:id`, `POST /api/admin/cloud-demo/entries`, `PATCH /api/admin/cloud-demo/entries/:id`, `DELETE /api/admin/cloud-demo/entries/:id`.
- **Strict Isolation & Graceful Fallback:**
  - Zero foreign keys, dual writes, queues, or synchronization with PostgreSQL.
  - If `MONGODB_URI` is unset (`disabled`) or Atlas is unreachable (`unavailable`), `GET /api/admin/cloud-demo/status` returns `200` with accurate status metadata, `GET /api/health` remains `200 ok` with `mongodbAtlas: "not_configured" | "unavailable"`, CRUD endpoints return consistent `503` (`CLOUD_DEMO_DISABLED` / `CLOUD_DEMO_UNAVAILABLE`) with zero fallback writes to PostgreSQL, and all PostgreSQL-backed public and admin features remain 100% operational.

---

## 5. Local Media Storage & Streaming Boundaries (Implemented & Verified in T4.5)

- Binary files are stored exclusively on the local filesystem under `MEDIA_STORAGE_DIR` (`~/portfolio/data/media` on phone, `./.local-data/media` gitignored in dev), partitioned into `.tmp/`, `image/`, `video/`, `document/`, and `cv/` subdirectories.
- **Upload pipeline (`POST /api/admin/media/upload`, `POST /api/admin/media/cv`):**
  1. `requireOwnerAuth` and `requireCsrf` execute **before** multipart parsing so unauthenticated or CSRF-invalid requests never write to disk.
  2. `multer` v2 (`diskStorage`) streams incoming uploads directly into `MEDIA_STORAGE_DIR/.tmp` using random filenames (no full-file RAM buffering for videos) with busboy size caps (`MAX_IMAGE_SIZE_MB=10`, `MAX_DOCUMENT_SIZE_MB=20`, `MAX_VIDEO_SIZE_MB=50`).
  3. Server reads the first 64 bytes (`magic-bytes.ts`) to verify actual binary signatures (`image/jpeg`, `image/png`, `image/webp`, `video/mp4`, `video/webm`, `application/pdf` — SVG and executables are rejected) and checks declared MIME, file extension, requested kind, filename traversal safety, and per-category byte limits.
  4. `LocalMediaStorageService` (`storage.service.ts`) generates strict server-side storage keys (`<kind>/<uuid>.<ext>`) and promotes temp files exclusively (`fs.link` with `wx` stream-copy fallback) so existing files can never be overwritten. Temp files are always unlinked on success or failure.
  5. Metadata is saved in PostgreSQL `media_assets` (CV uploads atomically assign `site_profile.active_cv_media_id` inside a transaction while preserving prior CV assets). If DB persistence fails, the newly stored file is deleted automatically.
  6. Active CV (`site_profile.active_cv_media_id`) and OG image (`site_profile.og_image_media_id`) assets are protected against accidental deletion (`409 MEDIA_IN_USE`).
- **Delivery pipeline (`GET` / `HEAD /media/:id`):**
  - Resolves metadata by UUID and permits unauthenticated access strictly for published project media, active CV, and active OG image; draft project media and unassigned assets return `404` for visitors (authenticated Owner may preview with `Cache-Control: private, no-store`).
  - Validates storage key format, rejects symlinks (`lstat`), and confirms `fs.realpath` containment inside `MEDIA_STORAGE_DIR`.
  - Sets `X-Content-Type-Options: nosniff`, `ETag`, `Last-Modified`, and safe `Content-Disposition` (`inline`, or `attachment` with `?download=1`).
  - **Video HTTP Range (`http-range.ts`):** Video assets advertise `Accept-Ranges: bytes` and support single byte ranges (`206 Partial Content`, `Content-Range`, `Content-Length`, open-ended, suffix, `416 Range Not Satisfiable` with `Content-Range: bytes */<size>`, and RFC 9110 `If-Range` ETag/date matching) via streaming `fs.createReadStream` with `res.on("close")` stream destruction on client disconnect. Multiple comma-separated ranges (`multipart/byteranges`) are intentionally unsupported in MVP (`416`). Non-video assets return `Accept-Ranges: none` and always stream full `200 OK` responses.

---

## 6. Security Architecture Summary

- **Auth & Cryptographic Services (`apps/api/src/modules/auth/` — implemented & verified in T4.2):**
  - `PasswordService` (`password.service.ts`): Argon2id (`@node-rs/argon2`, `m=19456 KiB`, `t=3`, `p=1`, `outputLen=32`, 16-byte random salt) with strict password policy (12–128 chars, upper/lower/digit/symbol, no null bytes) and `needsRehash` inspection.
  - `SecretCipherService` (`secret-cipher.service.ts`): AES-256-GCM authenticated encryption (`v1:<iv>:<tag>:<ciphertext>`, 96-bit fresh random nonce, domain-separated AAD) keyed by `TOTP_ENCRYPTION_KEY` (strict 32-byte hex validation, fails closed on tampering or wrong/missing key).
  - `TotpService` (`totp.service.ts`): RFC 6238 TOTP via `otplib` v13 (160-bit Base32 secrets, `otpauth://totp/...` URIs, 6 digits, 30s period, ±30s clock-drift tolerance), persisting only AES-256-GCM ciphertext in `owner_users.totp_secret_encrypted`.
  - `RecoveryCodesService` (`recovery-codes.service.ts`): 10 unambiguous 12-char `XXXX-XXXX-XXXX` codes (60-bit entropy), stored exclusively as HKDF-derived HMAC-SHA256 hashes in `owner_recovery_codes`, verified in constant time, and consumed atomically via conditional PostgreSQL `UPDATE ... WHERE used_at IS NULL` inside a transaction to prevent concurrent reuse.
  - `owner-bootstrap.service.ts` + `apps/api/src/cli/bootstrap-owner.ts`: Atomic single-owner bootstrap serialized with `pg_advisory_xact_lock`, rejecting CLI password flags and displaying TOTP setup + recovery codes once.
- **Sessions, CSRF, Rate Limiting & HTTP Auth (`T4.3` — implemented & verified):**
  - `SessionService` (`session.service.ts`): PostgreSQL authoritative `sessions` store (no Redis or in-memory production store). 256-bit CSPRNG tokens hashed with HKDF-derived HMAC-SHA256 (`token_hash`), 256-bit `csrf_secret`, strict `two_factor_verified = true` enforcement, expiration & explicit revocation (`revokeSessionById`, `revokeAllOwnerSessions`), throttled `last_seen_at` writes (5-min threshold).
  - `PreAuthTokenService` (`preauth-token.service.ts`) + `AuthService` (`auth.service.ts`): Supports two-step (`POST /api/auth/login` -> `POST /api/auth/verify-2fa`) and single-step login with TOTP or atomic one-time recovery code; zero PostgreSQL `sessions` row created on password verification alone; constant-time dummy Argon2id verification prevents account-existence enumeration.
  - `CsrfService` (`csrf.service.ts`) + `createRequireCsrf` (`csrf.middleware.ts`): Session-bound `HMAC-SHA256` token (`GET /api/auth/csrf`, sent by frontend in `X-CSRF-Token` on `POST`/`PUT`/`PATCH`/`DELETE`), verified in constant time alongside defense-in-depth `Origin` validation (supports configured `PUBLIC_SITE_URL`/`ALLOWED_ORIGINS` and same-origin proxied `X-Forwarded-Host`).
  - `rate-limit.middleware.ts`: Dedicated `express-rate-limit` v8 tiers for `/api/auth/login`, `/api/auth/verify-2fa`, and session endpoints (`standardHeaders: "draft-8"`, HTTP `429` + `Retry-After`). State is process-local in memory — appropriate for the approved single-instance Realme GT Neo 3 deployment (resets on API process restart; multi-instance horizontal scaling is out of MVP scope).
  - Endpoints: `POST /api/auth/login`, `POST /api/auth/verify-2fa`, `GET /api/auth/me`, `GET /api/auth/csrf`, `POST /api/auth/logout` (all emit `Cache-Control: no-store`).
  - **Frontend integration contract:** Browser requests must use `credentials: "include"` (same-origin through Nginx/Next dev proxy). After login, fetch `GET /api/auth/csrf` and include `X-CSRF-Token: <token>` on every authenticated `POST`/`PUT`/`PATCH`/`DELETE` request (including `POST /api/auth/logout`).
- **CSRF:** Synchronizer token pattern (token bound to session, verified via `X-CSRF-Token` header on all `POST`/`PUT`/`PATCH`/`DELETE` admin routes).
- **Rate Limiting:** Dedicated `express-rate-limit` tiers for login/2FA (strict), public contact submission (`POST /api/contact`, default 5 requests / 15 min per IP via `RATE_LIMIT_CONTACT_*`, paired with `Origin` validation and an optional silent `website` honeypot field), and general API traffic. State is process-local in memory (appropriate for the single-instance deployment).
- **HTTP Headers:** `helmet` with explicit CSP-friendly defaults, `X-Frame-Options`, `Referrer-Policy`, `X-Content-Type-Options: nosniff`.
- **Error Handling:** Centralized Express error middleware maps Zod/domain errors to structured JSON `{ error: { code, message, details? } }` and logs stack traces server-side only.

---

## 7. Build & Android ARM64 Compatibility Strategy

Verified during Phase 0 via npm registry and Context7:

- **Next.js 16 SWC constraint:** `@next/swc-android-arm64` was discontinued after Next.js 13.2.4. Therefore, `apps/web` is built on Windows (`output: "standalone"`, `images: { unoptimized: true }` to avoid incompatible native `sharp` binaries on Android ARM64), and only the standalone pure-JS bundle + `.next/static` + `public` are deployed to Termux.
- **Express API:** Compiled from TypeScript to JS on Windows (`tsc`); production dependencies installed natively on Termux (`npm ci --omit=dev`) so ARM64-compatible packages (`@node-rs/argon2-android-arm64`, pure-JS `pg`, `drizzle-orm`, `mongodb`, `otplib`) match the Android Node 24 ABI (`modules=137`).
- **Dynamic Public URL:** `PUBLIC_SITE_URL` is injected via environment/runtime configuration so canonical URLs, Open Graph tags, `sitemap.xml`, and `robots.txt` work identically under Quick Tunnel (`*.trycloudflare.com`) now and a custom domain later without code changes.
