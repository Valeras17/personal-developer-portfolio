# Security & Authentication Architecture (`docs/security/AUTH_AND_SECURITY.md`)

> **Last Updated:** 2026-12-28  
> **Implementation Modules:** [src/server/modules/auth/](../../src/server/modules/auth/) · [src/server/modules/media/](../../src/server/modules/media/) · [src/server/modules/cms/](../../src/server/modules/cms/) · [src/server/modules/contact/](../../src/server/modules/contact/) · [src/server/cli/bootstrap-owner.ts](../../src/server/cli/bootstrap-owner.ts) · [drizzle/0001_add_auth_and_sessions.sql](../../drizzle/0001_add_auth_and_sessions.sql)  
> **Canonical References:** [PROJECT_SPEC.md](../../PROJECT_SPEC.md) · [GLOSSARY.md](../../GLOSSARY.md) · [MIGRATIONS.md](../database/MIGRATIONS.md) · [ADR 0001](../adr/0001-realme-gt-neo-3-termux-primary-server.md) · [ADR 0002](../adr/0002-view-only-media-and-native-browser-pdf.md)

This document records the implemented authentication architecture, private media storage security controls, cryptographic parameters, session lifecycle, CSRF defenses, login rate limiting, `OWNER` bootstrap procedure, secret handling, and known operational security boundaries for `personal-developer-portfolio`.

---

## 1. Authentication Architecture Overview

Authentication runs inside the single-process Fastify 5 modular monolith with zero external auth services, zero Redis dependencies, and zero native third-party `.node` runtime addons:

- **HTTP Endpoints (`/api/auth`):**
  - `POST /api/auth/login` — Validates credentials, applies bounded IP + account rate limiting, verifies Argon2id password hash, creates a refresh-token family, sets the `HttpOnly` refresh cookie, and returns a short-lived HS256 access JWT + public user profile.
  - `POST /api/auth/refresh` — Enforces CSRF origin/Fetch Metadata checks and cookie-only token delivery, rotates the opaque refresh token under pessimistic PostgreSQL locking, detects token reuse (revoking the full family), sets the rotated cookie, and issues a new 15-minute access JWT.
  - `POST /api/auth/logout` — Enforces CSRF origin/Fetch Metadata checks and cookie-only delivery, revokes the associated refresh-token family, clears the cookie with matching attributes, and returns a safe `200` response even when already invalid/logged out.
  - `GET /api/auth/me` — Validates the Bearer HS256 JWT strictly, re-checks active user status and authoritative roles in PostgreSQL, and returns safe public identity only (`id`, `email`, `displayName`, `roles`).
- **Response Hardening:**
  - All `/api/auth/*` responses set `Cache-Control: no-store` and `Pragma: no-cache`.
  - Global `@fastify/helmet@13.2.1` sets `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN` (preserving same-origin inline PDF display per ADR 0002), `Referrer-Policy: strict-origin-when-cross-origin`, `Cross-Origin-Opener-Policy`, `Cross-Origin-Resource-Policy`, and `Strict-Transport-Security` in `NODE_ENV=production`.
  - Strict nonce-based `Content-Security-Policy` is deferred to Tasks 8–9 once final Astro 7 SSR islands and GSAP 3 assets are finalized.

---

## 2. Role Model, Single-OWNER Invariant & Authorization Boundaries

### Canonical Roles (`roles` / `role_name` Enum)
Four canonical roles exist in PostgreSQL (`roles` catalog table, populated by migration `0001` with **zero user accounts or passwords**):
- `OWNER` — Sole portfolio owner (strictly at most one user in the entire database).
- `ADMIN`
- `EDITOR`
- `VIEWER`

### Concurrency-Safe Single-OWNER Invariant (3 Defense Layers)
The single-`OWNER` rule is enforced against concurrent transactions at three layers:
1. **Database Engine Partial Unique Index (`user_roles_single_owner_uidx`):**
   ```sql
   CREATE UNIQUE INDEX "user_roles_single_owner_uidx"
     ON "user_roles" ("role_name")
     WHERE "role_name" = 'OWNER';
   ```
   PostgreSQL enforces this atomically across all transactions; any concurrent or direct SQL attempt to assign `OWNER` to a second user fails with unique constraint violation `23505`, while multiple `ADMIN`, `EDITOR`, and `VIEWER` accounts remain permitted.
2. **Transaction-Scoped Advisory Lock:** `bootstrapOwnerAccount()` executes `SELECT pg_advisory_xact_lock(783412901)` before checking or inserting.
3. **Exclusive Row Lock:** `SELECT name FROM roles WHERE name = 'OWNER' FOR UPDATE` serializes role assignment cleanly before creating a `users` row so a losing concurrent bootstrap fails cleanly without inserting an orphaned user.

### Authoritative v1 Role Permission Matrix (`src/server/modules/auth/permissions.ts`)
- Client-supplied roles or permissions are **never** trusted, and frontend UI visibility is strictly secondary to backend enforcement.
- `createRequireAuth()` verifies the HS256 JWT and re-verifies in PostgreSQL that the user is active and still holds every role claimed in the JWT.
- `requirePermission(permission)` enforces server-side capabilities across all `/api/admin/*` CMS, media, and inbox routes:

| Role | CMS Read (`cms:read`) | Create / Edit (`cms:write`) | Publish / Unpublish (`cms:publish`) | Delete Content (`cms:delete`) | Site Profile (`profile:write`) | Primary CV Upload / Replace (`cv:write`) | Media Preview (`media:read`) | Project / Edu Media (`media:write`) | Delete Media (`media:delete`) | Inbox Read (`inbox:read`) | Inbox Status (`inbox:write`) | Delete Messages (`inbox:delete`) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **`OWNER`** | Yes | Yes | Yes | Yes | Yes | Yes | Yes | Yes | Yes | Yes | Yes | Yes |
| **`ADMIN`** | Yes | Yes | Yes | Yes | Yes | Yes | Yes | Yes | Yes | Yes | Yes | Yes |
| **`EDITOR`** | Yes | Yes *(Drafts & edits only)* | **No (`403`)** | **No (`403`)** | **No (`403`)** | **No (`403`)** | Yes | Yes | **No (`403`)** | Yes | Yes | **No (`403`)** |
| **`VIEWER`** | Yes | **No (`403`)** | **No (`403`)** | **No (`403`)** | **No (`403`)** | **No (`403`)** | Yes | **No (`403`)** | **No (`403`)** | Yes | **No (`403`)** | **No (`403`)** |

- Attempting to create a `Project`, `Education Entry`, or `Experience Entry` with `publicationStatus: "published"`, or passing `publicationStatus` on `PATCH`, requires `cms:publish` (`403 Forbidden` for `EDITOR`).
- Modifying `Site Profile` (`PUT /api/admin/site-profile`) requires `profile:write` and uploading/replacing `Primary CV` (`PUT /api/admin/media/primary-cv`) requires `cv:write` (`OWNER` and `ADMIN` only; `403 Forbidden` for `EDITOR` and `VIEWER`).
- Additional user management, account creation, and role-assignment UI remain deferred to v2+.

---

## 3. Password Hashing (Argon2id & Termux Compatibility)

- **Implementation:** Node.js `>= 24.7.0` built-in asynchronous `node:crypto.argon2("argon2id", ...)` ([src/server/modules/auth/password.ts](../../src/server/modules/auth/password.ts)), running off the main event loop on Node's libuv worker pool.
  - **Zero third-party npm packages, zero native `.node`/`.gyp` addons, zero WASM overhead.**
  - Startup self-check (`assertArgon2idSupported()`) executes when auth is enabled so an OpenSSL build lacking Argon2 (`ERR_CRYPTO_ARGON2_NOT_SUPPORTED`) fails fast on boot instead of returning misleading `401` errors.
  - Verified against the official **RFC 9106 Section 5.3 Argon2id v1.3 (`v=19`)** test vector and a fixed Known-Answer Test (KAT) PHC string in [tests/auth.unit.test.ts](../../tests/auth.unit.test.ts) on local Windows Node `24.22.1` (OpenSSL `3.5.9`).
- **Parameters (OWASP-Aligned & Mobile-Safe):**
  - Variant: `argon2id`, version `19` (`0x13`)
  - Memory cost: `19,456` KiB (`19 MiB`)
  - Time cost (passes): `2`
  - Parallelism: `1` lane
  - Salt length: `16` bytes (`crypto.randomBytes(16)`)
  - Derived key tag length: `32` bytes
  - Storage encoding: standard PHC string `$argon2id$v=19$m=19456,t=2,p=1$<b64nopad_salt>$<b64nopad_hash>` (enforced in DB via `CHECK (password_hash LIKE '$argon2id$v=19$%')`).
- **Verification Hardening:**
  - Strict PHC parser enforcing safe bounds (`memory` `8..262144` KiB, `passes` `1..16`, `parallelism` `1..16`, salt/tag `16..64` bytes) to prevent DoS from malformed hashes.
  - Maximum accepted plaintext password length: `1024` UTF-8 bytes; minimum `OWNER` password length at bootstrap: `12` characters.
  - Constant-time comparison via `crypto.timingSafeEqual`.
  - Runtime crypto/OpenSSL errors propagate cleanly as `500` errors (never swallowed as wrong-password `401` lockouts).
  - Unknown-email / inactive-user logins execute `runDummyPasswordVerification()` against a precomputed synthetic PHC hash so timing stays consistent (`1x` Argon2id even on cold start).
- **Deployment Compatibility Status (Realme GT Neo 3 / Termux — Unverified On-Device):**
  - Per official Node.js 24 documentation, `node:crypto.argon2` was introduced in **Node.js `24.7.0`** and requires OpenSSL `>= 3.2.0` (otherwise throwing `ERR_CRYPTO_ARGON2_NOT_SUPPORTED`).
  - Locally verified on Windows Node `24.22.1` (OpenSSL `3.5.9`). The Realme GT Neo 3 inventory (`PROJECT_SPEC.md` Section 2.2) recorded Termux Node `24.22.3`, which dynamically links against Termux's `openssl` package, **but live execution of `node:crypto.argon2` on the Android Termux device has NOT yet been tested**. Actual Android compatibility remains unverified until the dedicated deployment verification task (Task 11).
  - **Fallback Investigation Status (Unresolved, Not Implemented):** Package metadata confirms `@noble/hashes@2.5.1` exports a pure-JS (non-WASM) `./argon2.js` subpath (`argon2id`, MIT, `node >= 20.19.0`), outputting raw `Uint8Array` and running on the JS main thread unless wrapped in `worker_threads`. Neither `@noble/hashes` nor WASM alternatives (`hash-wasm`) have been integrated or benchmarked on ARM64 in this repository; selecting and benchmarking a fallback remains an unresolved investigation to pursue only if live Termux testing in Task 11 ever reveals missing OpenSSL Argon2 support. Standard PHC encoding ensures any future compatible Argon2id backend would not require database schema changes.

---

## 4. Access Tokens (HS256 JWT)

Implemented in [src/server/modules/auth/jwt.ts](../../src/server/modules/auth/jwt.ts) using pure-JS zero-dependency `jose@6.3.1`:

- **Algorithm & Header:** Exclusively `alg: "HS256"` and `typ: "JWT"`. Unsecured (`none`) and alternate algorithms (`HS384`, `HS512`, `RS256`, etc.) are strictly rejected.
- **Lifetime:** Exactly `15` minutes (`900` seconds). Tokens with `exp - iat > 900` or future-dated `iat` are rejected (`clockTolerance: 0`).
- **Mandatory Validated Claims:**
  - `iss` — Must match `JWT_ISSUER` (default `personal-developer-portfolio`).
  - `aud` — Must match `JWT_AUDIENCE` (default `personal-developer-portfolio-api`).
  - `sub` — Valid UUID of the authenticated user.
  - `jti` — Unique per-token UUID (`crypto.randomUUID()`).
  - `iat` & `exp` — Integer UNIX timestamps (`maxTokenAge: 900`).
  - `roles` — Non-empty, deduplicated array containing only canonical `RoleName` values (`OWNER`, `ADMIN`, `EDITOR`, `VIEWER`).
- **Transport:** Accepted exclusively from `Authorization: Bearer <token>` on authenticated API routes (never from query strings or request bodies).

---

## 5. Refresh Tokens, Families, Rotation & Reuse Detection

Implemented in [src/server/modules/auth/tokens.ts](../../src/server/modules/auth/tokens.ts) and [src/server/modules/auth/service.ts](../../src/server/modules/auth/service.ts):

- **Token Generation & Storage:**
  - Opaque `256`-bit random tokens (`crypto.randomBytes(32).toString("base64url")`).
  - Lifetime: `7` days (`604,800` seconds) per issued/rotated token.
  - PostgreSQL stores **only** the `64`-character lowercase hex SHA-256 digest (`refresh_token_sessions.token_hash`), never the raw token.
- **Cookie-Only Delivery:**
  - Cookie name: `portfolio_refresh_token`
  - Attributes on set: `HttpOnly`, `Secure` (enabled when `NODE_ENV=production`), `SameSite=Strict`, `Path=/api/auth`, `Max-Age=604800`.
  - Attributes on clear (`logout` or invalid/reused refresh): identical `{ httpOnly: true, secure: isProduction, sameSite: "strict", path: "/api/auth" }`.
  - Refresh tokens are **never** returned in JSON response bodies.
  - `POST /api/auth/refresh` and `POST /api/auth/logout` reject (`400`) requests passing `refreshToken` / `refresh_token` in JSON bodies or query strings and ignore `Authorization` headers.
- **Lifecycle, Concurrency Locking & Reuse Detection:**
  1. Login creates a new `family_id` with one `status = 'active'` row.
  2. `POST /api/auth/refresh` looks up `family_id` by `token_hash`, starts a PostgreSQL transaction, acquires `SELECT pg_advisory_xact_lock(hashtextextended(family_id, 0))`, and locks the presented session row with `FOR UPDATE`.
  3. **Active valid token:** Marks current row `status = 'rotated'`, inserts exactly one new `status = 'active'` child row in the same `family_id` (`parent_session_id = parent.id`), records `replaced_by_session_id`, commits, and issues a new JWT + rotated cookie. DB partial unique index `refresh_token_sessions_one_active_per_family_uidx` independently guarantees at most one active token per family.
  4. **Reuse detection (`rotated` or previously `reuse_detected`):** Immediately revokes **all** sessions in the affected `family_id` (`status = 'revoked'`, `revocation_reason = 'reuse_detected'`), commits the revocation before returning `401`, clears the refresh cookie, and logs a sanitized warning (`event: "refresh_token_reuse_detected"`, never logging token values). Retrying a normally logged-out or expired token fails with `401` cleanly without overwriting historical `rotated` rows or emitting false reuse alerts.
  5. **Concurrent refresh race:** Two simultaneous requests presenting the same active token serialize under the family advisory lock. The first rotates to a child token; the second immediately sees `status = 'rotated'`, revokes the entire family (including the newly issued child), and returns `401` — preventing multiple valid descendants.
  6. **Logout:** Acquires the family advisory lock, revokes all non-revoked sessions in the family (`revocation_reason = 'logout'`), clears the cookie, and returns `200` safely even if no valid cookie was presented.

---

## 6. CSRF Protection

Cookie-authenticated state-changing endpoints (`POST /api/auth/refresh`, `POST /api/auth/logout`) enforce explicit same-origin request validation in [src/server/modules/auth/csrf.ts](../../src/server/modules/auth/csrf.ts) in addition to `SameSite=Strict` cookies:

- **Trusted Origin:** Strict `scheme://host[:port]` derived from `PUBLIC_SITE_URL`.
- **Checks Applied (Fail-Closed -> `403 Forbidden`):**
  1. Duplicate `Origin`, `Referer`, `Sec-Fetch-Site`, or `Sec-Fetch-Mode` headers (inspected directly on Node's `rawHeaders` as well as parsed headers) are rejected.
  2. If `Sec-Fetch-Site` is present, it **must** equal `"same-origin"` (`cross-site`, `same-site`, `none`, or empty values are rejected).
  3. If `Sec-Fetch-Mode` is present, it **must** match the strict allowlist (`"cors"` or `"same-origin"`; `"navigate"`, `"no-cors"`, `"websocket"`, etc. are rejected).
  4. Both `Origin` and `Referer` missing -> **rejected** (fail-closed).
  5. If `Origin` is present, it must parse as an exact HTTP(S) origin equal to the trusted origin (`"null"`, trailing `/`, paths, embedded userinfo, malformed URLs, and prefix spoofing are rejected).
  6. If `Referer` is present, its parsed origin (without embedded userinfo) must equal the trusted origin.
  7. If both `Origin` and `Referer` are present, **both** must match the trusted origin.

---

## 7. Login Rate Limiting & Proxy IP Trust

Implemented in [src/server/modules/auth/rate-limiter.ts](../../src/server/modules/auth/rate-limiter.ts) and executed atomically **before** PostgreSQL lookup or Argon2id password verification on `POST /api/auth/login`:

- **Anti-Spoofing Reverse Proxy Trust (`TRUST_PROXY`):** Wildcard `TRUST_PROXY=true` is explicitly rejected in [src/server/config/env.ts](../../src/server/config/env.ts) because trusting every `X-Forwarded-For` hop allows attackers to forge arbitrary client IPs. Accepted modes are `false` (default direct dev), `loopback` (recommended behind local Nginx / `cloudflared` on `127.0.0.1` / `::1`), `hops:<n>`, or explicit proxy IPs/CIDRs.
- **TOCTOU-Safe Atomic Reservation & Concurrency Cap:** `acquireAttempt(clientIp, email)` synchronously reserves an in-flight slot on both IP and normalized-account buckets (and a global in-flight Argon2id concurrency cap of `4`) before any `await`, blocking concurrent login bursts from bypassing failure thresholds or exhausting Node's libuv worker pool. `abort()` releases the slot without counting a failure on `5xx` errors; `commitSuccess()` resets **only** the authenticated account bucket without wiping aggregate IP failures accumulated against other accounts.
- **Dual Isolated Dimensions & Two-Tier Bounded Storage:** Separate exact-key stores track client IP (`AUTH_LOGIN_RATE_LIMIT_MAX_IP`, default `10` per `15` min) and normalized account identity (`AUTH_LOGIN_RATE_LIMIT_MAX_ACCOUNT`, default `5` per `15` min) with zero key collisions and `O(1)` head-based expiration pruning. Single-failure (`failures === 1`) probes reside in a bounded FIFO probe tier (`<= maxEntries`) so 1-hit fake-email floods cannot lock out the legitimate `OWNER`; multi-failure/active entries (`failures >= 2` or `inFlight > 0`) promote into a protected tier (`<= maxEntries`) whose unexpired counters are **never evicted or reset**.
- **No Account Enumeration:** Both IP and account lockouts return an identical `429 Too Many Requests` response with `Retry-After` seconds; invalid password vs. unknown email returns an identical `401` message.
- **Known Limitations:** State is held in process memory (no Redis). Counters reset when the Node.js process restarts, and limits apply per process instance (appropriate for the single-process modular monolith; would require shared storage if horizontally scaled in the future).

---

## 8. OWNER Bootstrap Procedure (`--bootstrap-owner`)

The first `OWNER` account is **never** created automatically at server startup, via HTTP endpoints, or via SQL migrations/seeds.

### Prerequisites
1. PostgreSQL is running and `DATABASE_URL` is configured in the server-local `.env` file.
2. All Drizzle SQL migrations have been applied (`npm run db:migrate` in dev, `npm run db:migrate:prod` in prod).
3. You are attached to an interactive terminal (TTY) so passwords are read in hidden raw mode without echoing or appearing in shell history.

### Exact Commands
- **Windows Development:**
  ```powershell
  npm run auth:bootstrap-owner
  ```
- **Production (Termux / Linux — pure JS, no `tsx`):**
  ```bash
  npm run auth:bootstrap-owner:prod
  # Equivalent direct invocation:
  node dist/server/cli/bootstrap-owner.js --bootstrap-owner
  ```
- Optional non-secret flags `--email <addr>` and `--name <displayName>` may be provided; `--password` / `-p` flags are **explicitly rejected** to prevent shell-history secret exposure.
- Re-running the command when an `OWNER` already exists safely fails with exit code `1` and makes no database changes.

---

## 9. Secret Management & Log Hygiene

- **Required Secrets:** `JWT_ACCESS_SECRET` (minimum `32` non-whitespace characters; placeholder strings and low-diversity strings `< 10` distinct characters are rejected in `NODE_ENV=production`) and `DATABASE_URL` live exclusively in the gitignored server-local `.env` file (see [.env.example](../../.env.example)).
- **Generate a strong secret:**
  ```bash
  node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
  ```
- **Log Redaction ([src/server/logging/logger.ts](../../src/server/logging/logger.ts)):**
  - Pino automatically redacts `req.headers.authorization`, `req.headers.cookie`, `res.headers["set-cookie"]`, `err.params`, `err.path`, `err.dest`, `password`, `passwordHash`, `password_hash`, `token`, `tokenHash`, `token_hash`, `secret`, `jwtAccessSecret`, `accessToken`, `access_token`, `refreshToken`, `refresh_token`, `sessionId`, `databaseUrl`, `connectionString`, `storageKey`, `storagePath`, `filePath`, `tempPath`, `MEDIA_STORAGE_DIR`, and nested wildcard variants.
  - `sanitizeErrorForLogging()` / `sanitizeErrorMessage()` strips `DrizzleQueryError` SQL parameter dumps (`err.params`, `err.query`, `Failed query: ...\nparams: ...`) and scrubs resolved `MEDIA_STORAGE_DIR` paths plus `err.path`/`err.dest` from Pino logs and CLI `stderr` while preserving safe PostgreSQL error codes and constraint names.
  - `sanitizeUrlForLogging()` strips embedded URL userinfo, redacts `#fragments`, handles both `&` and `;` query separators plus partial percent-encoding, and redacts sensitive query-parameter values (`token`, `password`, `passwd`, `pwd`, `pass`, `secret`, `key`, `jwt`, `session`, `auth`, `cookie`, `bearer`, `credential`, `sig`) before logging `req.url`.

---

## 10. Private Media Storage, Validation & Viewing Policy

Implemented in [src/server/modules/media/](../../src/server/modules/media/) using 100% pure-JS runtime dependencies (`@fastify/multipart@10.1.10`, `file-type@22.4.0`, `range-parser@2.0.0`, `content-disposition@3.1.0`) and Node.js 24 built-ins, enforcing [ADR 0002](../adr/0002-view-only-media-and-native-browser-pdf.md) and `Q6–Q8`/`Q16`:

### Private Filesystem Containment & Path Safety
- **Private Storage Root (`MEDIA_STORAGE_DIR`):** Stored strictly outside public web and Astro build directories (default `./storage/media`). `PrivateMediaStorage` rejects startup if `MEDIA_STORAGE_DIR` resolves inside `src/web`, `dist/web`, or `public`.
- **Opaque Server-Generated Keys:** Uploaded files are never stored using client-provided paths or filenames. Files are written under `<bucket>/<uuid>.<canonicalExt>` (`project-assets`, `project-presentations`, `supporting-documents`, `primary-cv`), validated against a strict UUID allowlist regex (`isValidStorageKey()`). `storageKey` is stripped from all API responses.
- **Symlink & Traversal Protection:** Both reads and deletes enforce `lstat` checks (rejecting symlinks and non-regular files on the target and bucket directory) plus `fs.realpath` containment checks inside `MEDIA_STORAGE_DIR`.
- **Streaming Limits, Cleanup & Quotas:**
  - Incoming multipart uploads (`files: 1`, `fields: 15`, `parts: 20`) stream directly to isolated `tmp/<uuid>.part` files (`0600` on POSIX) through a byte-limiting transform capped by `MEDIA_MAX_IMAGE_BYTES` (`10 MiB`), `MEDIA_MAX_VIDEO_BYTES` (`25 MiB`, capped `<= 90 MiB` below Cloudflare Free's `100 MB` request ceiling), and `MEDIA_MAX_PDF_BYTES` (`15 MiB`). Empty uploads, limit breaches, mid-stream aborts, and validation rejections always unlink `.part` files in `catch`/`finally`.
  - Synchronous per-process upload concurrency semaphore (`MEDIA_MAX_CONCURRENT_UPLOADS`, default `3`) returns `429` before reading excess multipart bodies.
  - Aggregate storage across `project_assets`, `project_presentations`, `supporting_documents`, and `primary_cv` is enforced transactionally under PostgreSQL advisory lock `pg_advisory_xact_lock(783412902)` against `MEDIA_MAX_TOTAL_BYTES` (default `500 MiB`).
- **DB/Filesystem Consistency:**
  - Uploads insert DB metadata first inside a PostgreSQL transaction and promote `tmp/<uuid>.part` -> `<bucket>/<uuid>.<ext>` before `COMMIT`; any DB constraint error or filesystem commit failure rolls back cleanly without orphan files or rows.
  - `Primary CV` replacement unlinks the superseded disk file only **after** DB commit succeeds; `DELETE` operations execute DB delete + `deleteStoredFile()` inside one transaction so filesystem permission/safety failures roll back the DB delete cleanly.
  - **Cascading Parent Deletion (`src/server/modules/cms/service.ts`):** `deleteProject()` and `deleteEducationEntry()` acquire `pg_advisory_xact_lock(783412902)` (serializing against concurrent uploads), collect all associated child `storageKey`s (`project_assets` + `project_presentations`, or `supporting_documents`) inside the transaction before deleting the parent row, commit the DB transaction, and safely unlink every collected file from disk post-commit.

### Content Validation, Active-Content Blocking & EXIF Stripping
- **Strict Format Allowlist:** Only `image/jpeg`, `image/png`, `image/webp`, `video/mp4`, `video/webm`, and `application/pdf` are permitted. `SVG`, `HTML`, `XML`, `JavaScript`, `GIF`, Office documents, and unknown binaries are rejected (`415`).
- **Signature & Anti-Spoofing Checks:** Leading-byte active-markup inspection + `file-type@22.4.0` magic-byte detection + declared MIME consistency + filename extension consistency catch spoofed `Content-Type` headers, mismatched extensions, and HTML/PDF polyglots.
- **Lossless Raster Image Metadata Stripping ([sanitize-image.ts](../../src/server/modules/media/sanitize-image.ts)):** Pure-JS structural framing validates JPEG, PNG, and WebP containers, extracts `width`/`height`, removes trailing appended bytes after `IEND`/RIFF end, and losslessly strips `APP1` (EXIF/XMP), `APP12`, `APP13` (IPTC), `COM` from JPEG, `eXIf`/`tEXt`/`zTXt`/`iTXt`/`tIME` from PNG, and `EXIF`/`XMP ` from WebP (clearing `VP8X` flags and updating RIFF length) without native `sharp` binaries.
- **PDF Safety Checks:** Requires byte-0 `%PDF-1.x`/`%PDF-2.x` header, trailing `%%EOF` marker, and rejects active `/JavaScript`, `/JS`, and `/Launch` tokens (including PDF `#XX` hex-escaped names such as `/J#61vaScript`).

### Access Control, Viewing Policy, Contact Anti-Spam & Admin UI Hygiene
- **Authorization (Confirmed v1 Matrix):** All `/api/admin/media/*` routes enforce Bearer JWT + server-side permissions: `media:read` (`OWNER`, `ADMIN`, `EDITOR`, `VIEWER`) for draft/admin previews, `media:write` (`OWNER`, `ADMIN`, `EDITOR`) for project/education uploads and presentation policy updates, `cv:write` (`OWNER`, `ADMIN` only) for `Primary CV` upload/replacement, and `media:delete` (`OWNER`, `ADMIN` only) for deletions.
- **Draft Isolation (IDOR Prevention):** Public `/api/media/*` routes strictly join parent `Publication Status = 'published'`. Assets, presentations, and supporting documents belonging to `Draft` parents return `404` identically to nonexistent UUIDs. Admin preview routes (`/api/admin/media/*`) return `Cache-Control: private, no-store` and `X-Robots-Tag: noindex, nofollow`.
- **Admin CMS UI (`/admin`) Session & Preview Hygiene:** Access JWTs live strictly in React heap memory (never `localStorage`/`sessionStorage`), refreshing transparently via the `HttpOnly` cookie on `401`. Protected draft/CV previews in the React 19 UI are fetched with `Authorization: Bearer` headers into revocable in-memory `Blob` URLs (never placing tokens in URLs or DOM attributes). `/admin` emits both `<meta name="robots" content="noindex, nofollow">` and HTTP `X-Robots-Tag: noindex, nofollow` + `Cache-Control: private, no-store`.
- **Public Contact Form Anti-Spam (`POST /api/contact`):** Protected by strict Zod validation, a hidden `website` honeypot field (silently returning `202 Accepted` without DB insertion when populated), and a collision-free, non-evicting, memory-bounded per-IP `ContactRateLimiter` (default `5` requests per `15` min per trusted `request.ip`, returning `429` + `Retry-After`).
- **View-Only & `allowDownload` Enforcement ([ADR 0002](../adr/0002-view-only-media-and-native-browser-pdf.md)):**
  - Images, videos, `Supporting Documents`, and `Primary CV` are served strictly with `Content-Disposition: inline` (RFC 6266 via `content-disposition@3.1.0`) and have no download endpoints. `GET /api/media/primary-cv` also sets `X-Robots-Tag: noindex, nofollow` (`Q8`).
  - `Project Presentations` default to `allowDownload = false`. `GET /api/media/project-presentations/:id/download` returns `403 Forbidden` unless `allowDownload = true` on a `Published` project, in which case it serves `Content-Disposition: attachment` with `Cache-Control: private, no-store`.
- **Video HTTP `Range` Streaming:** Short `MP4`/`WebM` project assets advertise `Accept-Ranges: bytes`, parse byte ranges via `range-parser@2.0.0`, stream exact `206 Partial Content` byte slices, and reject unsatisfiable, malformed, or multi-range requests cleanly with `416` + `Content-Range: bytes */<size>` before setting binary `Content-Type` headers.
- **Hardened Media Response Headers:** All `200`/`206` media responses emit `X-Content-Type-Options: nosniff`, `Cache-Control: private, no-cache` (or `private, no-store` for downloads/admin), and strict per-type CSP (`default-src 'none'; frame-ancestors 'self'; object-src 'self'` for PDFs; `default-src 'none'; sandbox` for images and videos).

---

## 11. Operational Security Limitations & Deferred Hardening

| Area | Current v1 Boundary / Limitation | Planned Resolution |
| :--- | :--- | :--- |
| **In-memory rate limiters & upload concurrency cap** | Login (`LoginRateLimiter`), contact (`ContactRateLimiter`), and active-upload slots reset on process restart; single-process scope only | Acceptable for single-process smartphone/Linux monolith; revisit only if multi-instance scaling is ever needed |
| **Access JWT statelessness (15 min)** | Compromised JWT remains valid up to 15 min unless user is deactivated or roles change in DB (checked on `requireAuth`) | Short 15-min TTL + DB user/role check on every protected request |
| **Content-Security-Policy (CSP)** | Media responses emit strict per-type CSP; global `@fastify/helmet` currently sets `contentSecurityPolicy: false` so Astro 7 inline island hydration scripts are not broken | Add strict nonce/hash CSP for HTML pages in Tasks 8–9 once final public UI/GSAP scripts are settled |
| **Termux OpenSSL Argon2id & media filesystem check** | Verified locally on Windows Node `24.22.1` / OpenSSL `3.5.9`; Android Termux Node `24.22.3` (`node:crypto.argon2` and `MEDIA_STORAGE_DIR` POSIX `0700`/`0600` permissions) has **not** been tested live on-device yet | Mandatory on-device verification in Task 11 (`S1 #4`); investigate pure-JS/WASM Argon2 fallback only if on-device check fails |
| **Pure-JS PDF active-content scanning** | Scans uncompressed and `#XX`-escaped PDF tokens (`/JavaScript`, `/JS`, `/Launch`), but does not decompress FlateDecode `/ObjStm` object streams or run ClamAV (`Q2.1`/`ADR 0001`) | Defense-in-depth via `OWNER`-only upload trust + `X-Content-Type-Options: nosniff` + strict PDF CSP (`default-src 'none'; frame-ancestors 'self'; object-src 'self'`) |
| **Lossless JPEG EXIF stripping** | Removes `APP1` without re-encoding pixels (avoiding native `sharp`), so photos relying on EXIF Orientation tags are not auto-rotated | Documented v1 trade-off: pre-orient camera photos before upload if needed |
| **Sliding 7-day refresh window** | Each refresh issues a 7-day child token with no absolute family ceiling yet | Evaluate optional absolute family max lifetime (e.g., 30 days) in a future hardening pass |
| **Expired refresh-session row cleanup** | Expired/revoked rows remain in `refresh_token_sessions` for auditability until pruned | Add periodic retention pruning policy in Task 10 maintenance jobs |
