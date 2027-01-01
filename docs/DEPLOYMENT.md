# Deployment & Environment Guide

This document records the verified Windows development setup and the real **Realme GT Neo 3 (Android 14 / Termux)** production environment.

## Table of Contents

- [1. Windows 10 Development Environment (Verified)](#1-windows-10-development-environment-verified)
- [2. Production Host: Realme GT Neo 3 (Android 14 / Termux)](#2-production-host-realme-gt-neo-3-android-14--termux)
- [3. PostgreSQL 18 Security Configuration (Applied & Verified)](#3-postgresql-18-security-configuration-applied--verified)
- [4. Nginx Reverse Proxy & Cloudflare Tunnel](#4-nginx-reverse-proxy--cloudflare-tunnel)
- [5. Termux Server Control Menu (`~/portfolio.sh`)](#5-termux-server-control-menu-portfoliosh)
- [6. Cross-Platform Build & Deploy Policy](#6-cross-platform-build--deploy-policy)
- [7. First-Time Owner Account Bootstrap (TOTP 2FA & Recovery Codes)](#7-first-time-owner-account-bootstrap-totp-2fa--recovery-codes)
- [8. Local Media Storage, Limits & Operations](#8-local-media-storage-limits--operations)
- [9. Optional MongoDB Atlas Configuration (Isolated Cloud Demo)](#9-optional-mongodb-atlas-configuration-isolated-cloud-demo)
- [10. Known Android 14 Limitation — Phantom Process Killer](#10-known-android-14-limitation--phantom-process-killer)

---

## 1. Windows 10 Development Environment (Verified)

| Component      | Verified Version / Status                                     |
| -------------- | ------------------------------------------------------------- |
| OS             | Windows 10 Pro (Build 19045, x64)                             |
| Node.js / npm  | Node `24.22.1` (nvm4w), npm `11.19.1`                         |
| Docker Desktop | Docker `29.10.2`, Compose `v5.8.1` (Linux containers running) |
| Git            | `2.49.0`, Git Credential Manager `2.6.1`, GitHub `Valeras17`  |
| ADB            | Platform-tools `37.0.1` connected to `RCFU5L7D6LNF6LKB`       |
| ARTEMIS MCP    | Active (`C:\dev\artemis`), 5/5 required checks passing        |

### Local Database (Docker Compose)

```bash
docker compose up -d
```

Runs PostgreSQL `18-alpine` bound strictly to `127.0.0.1:${POSTGRES_PORT:-5435}:5432` (default `5435` avoids collisions with any pre-installed host PostgreSQL on `5432`/`5433`) with credentials matching `.env` (copied from `.env.example`).

---

## 2. Production Host: Realme GT Neo 3 (Android 14 / Termux)

| Parameter         | Verified Value                                                                                                     |
| ----------------- | ------------------------------------------------------------------------------------------------------------------ |
| Device            | Realme RMX3560 (GT Neo 3), serial `RCFU5L7D6LNF6LKB`                                                               |
| Android / ABI     | Android 14 (SDK 34), `arm64-v8a`, 8 cores, 11.7 GB RAM, ~175 GB free storage                                       |
| Termux            | `com.termux` `0.118.3` (debuggable — supports `adb shell run-as com.termux`), `com.termux.boot` `0.8.1`            |
| Installed Runtime | `nodejs-lts` `24.22.3` (ABI 137), `npm` `12.2.2`, `postgresql` `18.6`, `nginx` `1.31.8`, `cloudflared` `2026.11.0` |
| Extra Tools       | `git` `2.56.1`, `clang` `21.1.8`                                                                                   |
| Battery Policy    | `com.termux` and `com.termux.boot` whitelisted in `deviceidle`; `RUN_ANY_IN_BACKGROUND: allow`                     |

### Phone Directory Layout

```text
/data/data/com.termux/files/home/
├── portfolio.sh               # Master server controller (symlinked at $PREFIX/bin/portfolio)
├── .bashrc                    # Invokes `portfolio menu` only in interactive TTY shells
├── .termux/boot/
│   └── portfolio_boot.sh      # Optional boot startup via Termux:Boot
├── .portfolio_run/            # PID files & active tunnel URL
└── portfolio/
    ├── app/                   # Deployed production artifacts (apps/api, apps/web standalone, packages/shared)
    ├── config/.env            # Production secrets & DATABASE_URL (chmod 600, never in Git)
    └── data/
        ├── media/             # Persistent local uploads (MEDIA_STORAGE_DIR)
        └── logs/              # Per-service logs (postgres.log, api.log, web.log, cloudflared.log)
```

---

## 3. PostgreSQL 18 Security Configuration (Applied & Verified)

- **Data directory:** `$PREFIX/var/lib/postgresql`
- **Network binding:** `listen_addresses = '127.0.0.1'`, `port = 5432` (never publicly exposed).
- **Authentication (`pg_hba.conf`):**
  - `local all u0_a388 peer` (Termux local administrative access)
  - `local all all scram-sha-256`
  - `host all all 127.0.0.1/32 scram-sha-256`
  - `host all all ::1/128 scram-sha-256`
- **Application credentials:** Non-superuser role `portfolio_app`, owner of database `portfolio_db`, password generated via CSPRNG and stored exclusively in `~/portfolio/config/.env` (`chmod 600`). Verified that passwordless TCP connections are rejected and `SCRAM-SHA-256` connections succeed.

---

## 4. Nginx Reverse Proxy & Cloudflare Tunnel

### Nginx (`$PREFIX/etc/nginx/conf.d/portfolio.conf`)

Listens on `127.0.0.1:8081` with `client_max_body_size 64M`:

- `/api/` -> `http://127.0.0.1:4000` (forwards `X-Forwarded-For`, `X-Forwarded-Proto`, `X-Forwarded-Host`)
- `/media/` -> `http://127.0.0.1:4000` (passes `Range` and `If-Range` headers with `proxy_buffering off`)
- `/` -> `http://127.0.0.1:3000`

### Production Cookie & Proxy Environment Settings (`~/portfolio/config/.env`)

- `NODE_ENV=production` — enforces `COOKIE_SECURE=true` (setting `COOKIE_SECURE=false` in production fails fast at startup), `SESSION_SECRET >= 32` chars, and `CSRF_SECRET >= 32` chars.
- `TRUST_PROXY_HOPS=2` — behind Cloudflare Tunnel + local Termux Nginx so Express resolves client IP safely without trusting arbitrary client-forged `X-Forwarded-For` hops (use `0` in direct local dev and `1` behind a single local reverse proxy).
- `COOKIE_SAMESITE=lax`, `SESSION_COOKIE_NAME=portfolio_session`, `SESSION_TTL_HOURS=24`.
- **Rate limiting note:** Auth rate limiters use in-memory process-local counters (no Redis in MVP), which suits the single-process Termux deployment; counters reset if Express restarts.

### Cloudflare Tunnel (`cloudflared`)

- Currently configured for Quick Tunnel (`cloudflared tunnel --url http://127.0.0.1:8081`), producing a temporary `https://*.trycloudflare.com` URL on each start. Because Next.js and Express share one origin behind Nginx, session cookies and CSRF `Origin` checks work seamlessly on dynamic `*.trycloudflare.com` origins as well as future custom domains.
- **Future custom domain support:** `portfolio.sh` already checks for `CLOUDFLARE_TUNNEL_TOKEN` in `~/portfolio/config/.env` to switch seamlessly to a persistent Named Tunnel without modifying application code.

---

## 5. Termux Server Control Menu (`~/portfolio.sh`)

Opening an interactive Termux terminal displays:

```text
================================
       PORTFOLIO SERVER
================================

1. Start all services
2. Stop all services

Select an option:
```

> **Historical note:** The menu snippet above reflects the initial T7.3 controller layout; `scripts/deployment/portfolio.sh` was subsequently extended in Stage 8C to include explicit `3. Status` and `0. Do not start / Exit to Termux shell` options (`[0-3]`).

- **Start order:** `PostgreSQL (5432)` -> `Express API (4000)` -> `Next.js App (3000)` -> `Nginx Proxy (8081)` -> `Cloudflare Tunnel` (with per-step dependency assertions, readiness probes, fail-fast early-exit detection, wake lock, sequential `ALREADY RUNNING` checks, and an exclusive `flock` concurrency lock on `~/.portfolio_run/controller.lock`).
- **Stop order:** Reverse order (`Tunnel` -> `Nginx` -> `Next.js` -> `Express API` -> `PostgreSQL`). Sends graceful `SIGTERM` strictly to verified controller-owned PIDs (`node`/`next-server`/`cloudflared`), waits for full process exit and port release before stopping upstream dependencies, cleans stale PID files, and releases wake lock.
- **Process secret isolation:** Each service starts in an isolated subshell — only Express API loads full `~/portfolio/config/.env`; Next.js receives only `NODE_ENV`, `PORT`, `HOSTNAME`, `INTERNAL_API_URL`, and `PUBLIC_SITE_URL` (plus `PUBLIC_SITE_URL_FILE`); `cloudflared` receives only `$TUNNEL_TOKEN` when Named Tunnel mode is enabled (never CLI `--token` args and never database/session/TOTP secrets).
- **Non-interactive CLI:** `portfolio start | stop | restart | status | menu` (`status` displays the active tunnel URL only when `Cloudflare Tunnel` is `HEALTHY`).

---

## 6. Cross-Platform Build & Deploy Policy

Next.js 16 SWC compiler binaries are not published for Android ARM64, and Next.js 16.5.3 Turbopack standalone tracing still bundles host `sharp` (`@img/sharp-win32-x64`) on self-hosted Windows builds even with `images: { unoptimized: true }`.

- **Always build on Windows:** `npm run build` produces:
  - `packages/shared/dist/` (pure JS)
  - `apps/api/dist/` (pure JS) + `apps/api/drizzle/` (SQL migrations)
  - `apps/web/.next/standalone/` + `.next/static/` + `public/` (standalone server)
- **Never copy Windows `node_modules` or native binaries to Android.** Deploy exclusively via `scripts/deployment/deploy-to-phone.ps1`, which enforces:
  1. **Fail-fast ADB targeting:** Auto-selects the attached phone only when exactly one authorized device is connected; requires explicit `-DeviceSerial <serial>` when multiple devices are attached.
  2. **Two-stage pure-JS bundle (`manifests/` + `runtime-artifacts/`):**
     - `manifests/` holds root `package.json`, `package-lock.json`, and workspace manifests (`packages/shared/package.json`, `apps/api/package.json`, `apps/web/package.json`) so Termux `npm ci --omit=dev --workspace=@portfolio/api --workspace=@portfolio/shared --no-audit --no-fund` installs native Android ARM64 backend dependencies cleanly without Next.js, devDependencies, or `sharp`.
     - `runtime-artifacts/` holds `packages/shared/dist`, `apps/api/dist`, `apps/api/drizzle`, and `apps/web` (`package.json`, `server.js`, `.next` + `.next/static`, `public`, and standalone pure-JS `apps/web/node_modules` stripped of `sharp`, `@img`, `@next/swc-*`, and `@next/safe-image-optimization*`). Swapping `runtime-artifacts/` **after** `npm ci` prevents npm workspace cleanup from deleting `apps/web/node_modules`.
  3. **Fail-fast binary & secret hygiene gate:** Rejects any staged `.node`, `.dll`, `.exe`, `.so`, `.dylib`, `.pdb`, `.lib`, `.a`, `.wasm`, forbidden native packages (`sharp`, `@img`, `@node-rs`, `*win32*`, `*msvc*`), root/API Windows `node_modules`, or secret files (`.env`, `*.key`, `*.pem`).
  4. **GNU tar packaging & bit-exact ADB transfer:** Packages with Windows `tar --format=gnutar -czf` (avoids `LIBARCHIVE.creationtime` warnings on Termux GNU `tar 1.35`), transfers via `adb push` + `cat /data/local/tmp/... | run-as com.termux` pipe, verifies matching SHA-256 on the phone, removes `/data/local/tmp/` immediately, and extracts with `tar --warning=no-unknown-keyword --no-same-owner --no-same-permissions`.
  5. **Native Android ARM64 dependency preservation:** Compares `deploy-meta.json` (`backendManifestsSha256`) and runs a live `@node-rs/argon2` ARM64 `hash()` + `verify()` smoke check; when manifests are unchanged and ARM64 Argon2id passes (and `-ForceReinstallDeps` is not set), existing `~/portfolio/app/node_modules` is preserved untouched across code-only deployments.
  6. **Config & data protection + live-swap guard:** Never modifies `~/portfolio/config/.env`, `~/portfolio/data/media`, `~/portfolio/data/logs`, PostgreSQL data, or Nginx config (verifies `.env` stat before/after deploy). Refuses to hot-swap while Express API or Next.js is running unless `-RestartServices` is explicitly passed.

### Deploy Script Usage (`scripts/deployment/deploy-to-phone.ps1`)

```powershell
# Preview build, binary-hygiene gate, archive creation, and read-only phone preflight (no changes to phone)
.\scripts\deployment\deploy-to-phone.ps1 -DryRun

# Package & verify deployment archive locally without requiring a connected phone
.\scripts\deployment\deploy-to-phone.ps1 -PackageOnly

# Deploy to Realme GT Neo 3 (preserves ARM64 backend node_modules when lockfile/manifests are unchanged)
.\scripts\deployment\deploy-to-phone.ps1 -DeviceSerial RCFU5L7D6LNF6LKB

# Deploy and stop/start running services via ~/portfolio.sh
.\scripts\deployment\deploy-to-phone.ps1 -DeviceSerial RCFU5L7D6LNF6LKB -RestartServices

# Force clean native Termux reinstall of backend ARM64 dependencies
.\scripts\deployment\deploy-to-phone.ps1 -DeviceSerial RCFU5L7D6LNF6LKB -ForceReinstallDeps
```

> **Production env status (verified 2026-12-31 in `T7.2`):** `~/portfolio/config/.env` (`chmod 600`, owned by `u0_a388`) contains `NODE_ENV=production`, `PORT`, `HOST`, `DATABASE_URL`, `DATA_DIR`, `MEDIA_STORAGE_DIR`, `TRUST_PROXY_HOPS=2`, `COOKIE_SECURE=auto`, `COOKIE_SAMESITE=lax`, `SESSION_COOKIE_NAME=portfolio_session`, `SESSION_TTL_HOURS=24`, `TOTP_ISSUER`, `PUBLIC_SITE_URL=http://127.0.0.1:8081` (overridden at runtime via `PUBLIC_SITE_URL_FILE` under Quick Tunnel; set to a permanent domain once configured), on-device CSPRNG `SESSION_SECRET`, `CSRF_SECRET`, and `TOTP_ENCRYPTION_KEY`, plus `MONGODB_URI` (configured in `T7.4`). Never print or commit secret values.

---

## 7. First-Time Owner Account Bootstrap (TOTP 2FA & Recovery Codes)

The portfolio supports a **single Owner account** initialized once via the interactive bootstrap CLI (`apps/api/src/cli/bootstrap-owner.ts`). Public registration is disabled.

### Prerequisites & Required Environment Variables

Set the following in local `.env` (development) or `~/portfolio/config/.env` (`chmod 600` on Realme GT Neo 3 production — never commit to Git):

- `DATABASE_URL` — PostgreSQL connection string (`127.0.0.1:5435` for Docker dev; `127.0.0.1:5432` for Termux production).
- `TOTP_ENCRYPTION_KEY` — exact 64-character hex string (32 random bytes for AES-256-GCM). **Never hardcode or rotate without re-encrypting stored secrets; never let the app auto-generate a temporary key.**
- `TOTP_ISSUER` (optional, default `"Personal Developer Portfolio"`).

Generate a cryptographically random 32-byte encryption key directly on the target host without saving it in shell history or Git:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### Running the Bootstrap CLI

Ensure SQL migrations have been applied first (`npm run db:migrate --workspace=@portfolio/api`, or `npm run db:migrate:prod --workspace=@portfolio/api` on the phone).

- **Local development (Windows / Docker PG 18):**

  ```bash
  npm run owner:bootstrap --workspace=@portfolio/api
  ```

- **Production compiled build (Termux / Linux — run directly inside an interactive Termux TTY on the phone so password, TOTP key, and recovery codes never pass through ADB logs or AI chat):**

  ```bash
  export PREFIX="/data/data/com.termux/files/usr"
  pg_isready -h 127.0.0.1 -p 5432 >/dev/null 2>&1 || pg_ctl -D "$PREFIX/var/lib/postgresql" -l "$HOME/portfolio/data/logs/postgres.log" start
  set -a && . "$HOME/portfolio/config/.env" && set +a
  cd "$HOME/portfolio/app" && npm run owner:bootstrap:prod --workspace=@portfolio/api
  ```

> **Security rules enforced by the CLI:**
>
> - Never pass `--password` or `-p` as CLI flags (the script explicitly refuses password arguments to prevent shell history and process-list leaks).
> - Enter the password interactively in the masked TTY prompt (minimum 12 characters, uppercase, lowercase, digit, and symbol).
> - If an Owner already exists, the CLI immediately refuses to create a second account.

### Completing TOTP Enrollment & Saving Recovery Codes

On success, the CLI prints the following **exactly once**:

1. **TOTP Provisioning URI (`otpauth://totp/...`) and Manual Base32 Key:** Add a new TOTP entry in your authenticator app (Google Authenticator, Aegis, Bitwarden, 1Password, etc.) by entering the Base32 key or scanning a locally generated QR of the URI.
2. **10 One-Time Recovery Codes (`XXXX-XXXX-XXXX`):** Store them immediately in an offline password manager or printed vault. Only HMAC-SHA256 hashes are stored in PostgreSQL; plaintext codes cannot be recovered later.

### Handling Failed or Interrupted Bootstrap

- Owner creation and all 10 recovery code inserts execute inside a single PostgreSQL transaction guarded by an advisory lock.
- If the script fails or is interrupted (`Ctrl+C`) before completion, PostgreSQL rolls back the transaction cleanly so no partial Owner record remains. Fix the configuration/input error and re-run the CLI safely.
- Clear your terminal scrollback after copying the TOTP key and recovery codes, and never redirect bootstrap output into Git-tracked files or shared logs.

### Rotating Compromised TOTP Secret & Recovery Codes

If the TOTP provisioning URI, manual Base32 key, or recovery codes are ever exposed or lost, rotate 2FA credentials in place using the dedicated interactive CLI (`apps/api/src/cli/reset-owner-2fa.ts`). It preserves the existing Owner ID, username, email, and Argon2id password hash while atomically replacing `totp_secret_encrypted`, deleting all prior `owner_recovery_codes`, inserting 10 fresh hashed codes, and revoking all active `sessions`.

- **Production compiled build (run directly in an interactive local Termux TTY — refuses non-TTY stdin/stdout so secrets can never be piped to logs or chat):**

  ```bash
  export PREFIX="/data/data/com.termux/files/usr"
  pg_isready -h 127.0.0.1 -p 5432 >/dev/null 2>&1 || pg_ctl -D "$PREFIX/var/lib/postgresql" -l "$HOME/portfolio/data/logs/postgres.log" start
  set -a && . "$HOME/portfolio/config/.env" && set +a
  cd "$HOME/portfolio/app" && npm run owner:reset-2fa:prod --workspace=@portfolio/api
  ```

- **Local development:** `npm run owner:reset-2fa --workspace=@portfolio/api`
- Remove the old entry from your authenticator app, enroll the newly printed Base32 key / `otpauth://` URI, save the 10 new recovery codes offline, and run `clear` immediately.

---

## 8. Local Media Storage, Limits & Operations

- **Storage root (`MEDIA_STORAGE_DIR`):**
  - Development (Windows): `./.local-data/media` (gitignored).
  - Production (Termux on Realme GT Neo 3): `~/portfolio/data/media` (owned by Termux UID `u0_a388`, created automatically with `.tmp/`, `image/`, `video/`, `document/`, `cv/` subdirectories without overwriting existing files).
- **Supported file types & configurable limits (`.env`):**
  - Images (`image/jpeg`, `image/png`, `image/webp`): `MAX_IMAGE_SIZE_MB=10` (SVG is rejected).
  - Documents & CV (`application/pdf`): `MAX_DOCUMENT_SIZE_MB=20`.
  - Short demo videos (`video/mp4`, `video/webm`): `MAX_VIDEO_SIZE_MB=50` (keep `client_max_body_size 64M` in Termux Nginx `portfolio.conf` above the video cap to cover multipart framing overhead).
- **Temporary upload handling:** `multer` streams incoming multipart bodies to `MEDIA_STORAGE_DIR/.tmp` and unlinks temporary files on completion or error. Placing `.tmp` inside `MEDIA_STORAGE_DIR` keeps temporary and final files on the same filesystem so `fs.link` promotion is atomic and exclusive (with `COPYFILE_EXCL` / `wx` fallback when cross-device or blocked by Android SELinux).
- **Delivery & HTTP Range:** Nginx proxies `/media/` to Express `127.0.0.1:4000` with `Range`, `If-Range`, and `proxy_buffering off`. Single byte ranges (`206` / `416`) are enabled for videos; non-video assets stream full `200 OK` responses (`Accept-Ranges: none`).
- **Platform notes (Windows vs Termux/Android):**
  - Windows NTFS restricts symlink creation for unprivileged accounts, whereas Termux runs on Android Linux ext4/F2FS; `LocalMediaStorageService` explicitly uses `lstat` + `realpath` root checks on both platforms to block symlink escapes.
  - Back up `~/portfolio/data/media` alongside PostgreSQL dumps (`pg_dump`) before any major phone maintenance or migration so filesystem binaries and `media_assets` metadata stay consistent.

---

## 9. Optional MongoDB Atlas Configuration (Isolated Cloud Demo)

MongoDB Atlas is **strictly optional** and isolated to the administrative Cloud Database Demo (`/api/admin/cloud-demo/*`). Core portfolio features use PostgreSQL 18 exclusively.

- **Optional environment variables (`.env` / `~/portfolio/config/.env`, never commit real URIs):**
  - `MONGODB_URI` — MongoDB Atlas SRV connection string (leave blank to disable the cloud demo cleanly).
  - `MONGODB_DB_NAME` — Target database name (default `portfolio_demo`).
  - `MONGODB_SERVER_SELECTION_TIMEOUT_MS` — Server selection timeout in ms (default `5000`).
  - `MONGODB_CONNECT_TIMEOUT_MS` — Socket connect timeout in ms (default `5000`).
  - `MONGODB_MAX_POOL_SIZE` — Maximum connection pool size (default `5`, kept lean for mobile/Termux RAM).
- **When credentials are absent (`MONGODB_URI=`):**
  - The API starts immediately without attempting any MongoDB network calls.
  - `GET /api/health` reports `dependencies.mongodbAtlas: "not_configured"` with overall `status: "ok"`.
  - `GET /api/admin/cloud-demo/status` reports `{ enabled: false, available: false, status: "disabled" }`; CRUD requests return `503 CLOUD_DEMO_DISABLED` without touching PostgreSQL.
- **When Atlas is unreachable or credentials fail:**
  - API startup and all PostgreSQL-backed endpoints remain 100% unaffected.
  - `GET /api/admin/cloud-demo/status` returns `status: "unavailable"` without exposing URIs, credentials, or driver stack traces; CRUD endpoints return `503 CLOUD_DEMO_UNAVAILABLE`.
  - Once network connectivity to Atlas returns, the next status/CRUD request reconnects automatically without restarting the API process.
- **Android ARM64 compatibility:** The official `mongodb` Node.js driver relies on pure-JS dependencies (`bson`, `@mongodb-js/saslprep`, `mongodb-connection-string-url`) with all native compression/KMS add-ons strictly optional, so `npm ci --omit=dev` works cleanly on Termux ARM64.

---

## 10. Known Android 14 Limitation — Phantom Process Killer

- **Verified Evidence:** `dumpsys activity settings` shows `max_phantom_processes=32`; `dumpsys activity processes` tracks Termux child processes as `PhantomProcessRecord`; historical `postgres.log` showed abrupt postmaster exits.
- **OS Restriction:** Realme UI (Android 14) denies `adb shell settings put global settings_enable_monitor_phantom_procs false` without `WRITE_SECURE_SETTINGS`.
- **Recommended Safe Action (Phone UI):** On the Realme GT Neo 3, open **Settings -> Additional Settings -> Developer options -> Disable child process restrictions** and enable it. This is the official, reversible Android 14 setting to keep background Termux services (PostgreSQL, Node, Nginx, cloudflared) alive reliably.
