# Deployment & Environment Guide

This document records the verified Windows development setup and the real **Realme GT Neo 3 (Android 14 / Termux)** production environment.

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

| Parameter         | Verified Value                                                                                                                                                        |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Device            | Realme RMX3560 (GT Neo 3), serial `RCFU5L7D6LNF6LKB`                                                                                                                  |
| Android / ABI     | Android 14 (SDK 34), `arm64-v8a`, 8 cores, 11.7 GB RAM, ~175 GB free storage                                                                                          |
| Termux            | `com.termux` `0.118.3` (debuggable build — supports `adb shell run-as com.termux`), `com.termux.boot` `0.8.1`                                                         |
| Installed Runtime | `nodejs-lts` `24.22.3` (`android arm64`, ABI 137), `npm` `12.2.2`, `postgresql` `18.6`, `nginx` `1.31.8`, `cloudflared` `2026.11.0`, `git` `2.56.1`, `clang` `21.1.8` |
| Battery Policy    | `com.termux` and `com.termux.boot` whitelisted in `deviceidle`; `RUN_ANY_IN_BACKGROUND: allow`                                                                        |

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
- **Network binding:** `listen_addresses = '127.0.0.1'`, `port = 5432` (never publicly exposed)
- **Authentication (`pg_hba.conf`):**
  - `local all u0_a388 peer` (Termux local administrative access)
  - `local all all scram-sha-256`
  - `host all all 127.0.0.1/32 scram-sha-256`
  - `host all all ::1/128 scram-sha-256`
- **Application credentials:** Non-superuser role `portfolio_app`, owner of database `portfolio_db`, password generated via CSPRNG and stored exclusively in `~/portfolio/config/.env` (`chmod 600`). Verified that passwordless TCP connections are rejected and `SCRAM-SHA-256` connections succeed.

---

## 4. Nginx Reverse Proxy & Cloudflare Tunnel

- **Nginx (`$PREFIX/etc/nginx/conf.d/portfolio.conf`):** Listens on `127.0.0.1:8081`, `client_max_body_size 64M`:
  - `/api/` -> `http://127.0.0.1:4000`
  - `/media/` -> `http://127.0.0.1:4000` (passes `Range` and `If-Range` headers with `proxy_buffering off`)
  - `/` -> `http://127.0.0.1:3000`
- **Cloudflare Tunnel (`cloudflared`):** Currently configured for Quick Tunnel (`cloudflared tunnel --url http://127.0.0.1:8081`), producing a temporary `https://*.trycloudflare.com` URL on each start.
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

- **Start order:** `PostgreSQL (5432)` -> `Express API (4000)` -> `Next.js App (3000)` -> `Nginx Proxy (8081)` -> `Cloudflare Tunnel` (with readiness probes, wake lock, and duplicate-start prevention).
- **Stop order:** Reverse order (`Tunnel` -> `Nginx` -> `Next.js` -> `Express API` -> `PostgreSQL`), graceful `SIGTERM`, controller-owned PIDs only, releases wake lock.
- **Non-interactive CLI:** `portfolio start | stop | restart | status | menu`.

---

## 6. Cross-Platform Build & Deploy Policy

- Next.js 16 SWC compiler binaries are not published for Android ARM64.
- **Always build on Windows:** `npm run build` produces:
  - `packages/shared/dist/` (pure JS)
  - `apps/api/dist/` (pure JS)
  - `apps/web/.next/standalone/` + `.next/static/` + `public/` (pure JS standalone server)
- **Never copy Windows `node_modules` to Android.** Deploy built JS artifacts + `package.json` / `package-lock.json` via `scripts/deployment/deploy-to-phone.ps1` (Phase 7) and run `npm ci --omit=dev --workspace=@portfolio/api` natively inside Termux so ARM64 binaries (such as `@node-rs/argon2-android-arm64`) match Android Node 24.

---

## 7. Known Android 14 Limitation — Phantom Process Killer

- **Verified Evidence:** `dumpsys activity settings` shows `max_phantom_processes=32`; `dumpsys activity processes` tracks Termux child processes as `PhantomProcessRecord`; historical `postgres.log` showed abrupt postmaster exits.
- **OS Restriction:** Realme UI (Android 14) denies `adb shell settings put global settings_enable_monitor_phantom_procs false` without `WRITE_SECURE_SETTINGS`.
- **Recommended Safe Action (Phone UI):** On the Realme GT Neo 3, open **Settings -> Additional Settings -> Developer options -> Disable child process restrictions** and enable it. This is the official, reversible Android 14 setting to keep background Termux services (PostgreSQL, Node, Nginx, cloudflared) alive reliably.
