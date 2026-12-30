# Known Bugs & Defect Log

**Last Verified:** 2026-12-30  
**Testing Scope:** Phase 0 environment audit, PostgreSQL security hardening, GitHub repository cleanup, and Phase 3 foundation verification.

## Current Status

**No open application bugs.**

---

## Resolved Environment Issues (Phase 0 / Pre-Phase 4)

| ID      | Area              | Severity | Description                                                                                                                                                | Resolution                                                                                                                                                                                                                                                | Status                           |
| ------- | ----------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| ENV-001 | Termux PostgreSQL | High     | Legacy `pg_hba.conf` allowed passwordless `trust` auth on `127.0.0.1/32` and `::1/128`.                                                                    | Replaced with `scram-sha-256` on TCP loopback and `peer` on local Unix socket; created non-superuser `portfolio_app` role with CSPRNG password in `~/portfolio/config/.env` (`chmod 600`). Verified rejected without password and accepted with password. | Resolved & Verified (2026-12-30) |
| ENV-002 | Termux Deployment | Medium   | Legacy phone deployment contained Windows native binary `sharp-win32-x64` inside `node_modules` and obsolete Spring Boot/Vite artifacts consuming ~381 MB. | Backed up to Windows (`termux_backup.tar.gz` + `pg_dumpall.sql`), verified archives, cleaned obsolete files, and established Windows-build -> pure-JS/ARM64-deploy strategy.                                                                              | Resolved & Verified (2026-12-30) |
| ENV-003 | Termux `nginx -t` | Low      | `nginx -t` created an empty 0-byte `$PREFIX/tmp/nginx.pid`, causing `portfolio status` to report `STALE_PID`.                                              | Updated `portfolio.sh` to check `[ -s "$NGINX_PID_FILE" ]` (non-empty file). Verified `portfolio status` reports `STOPPED`.                                                                                                                               | Resolved & Verified (2026-12-30) |

---

## Environment Limitations (Non-Application)

- **LIM-001 (Android 14 Phantom Process Killer on Realme UI):** `dumpsys activity settings` confirms `max_phantom_processes=32` is active and Termux child processes are tracked as `PhantomProcessRecord`. Realme ColorOS denies `adb shell settings put global settings_enable_monitor_phantom_procs false` (`SecurityException: WRITE_SECURE_SETTINGS`). Recommended user action in Android UI: _Settings -> Additional Settings -> Developer options -> Disable child process restrictions_ (documented in `docs/DEPLOYMENT.md`).
- **LIM-002 (Host Chrome Remote Debugging Unavailable During Phase 5, T5.1–T5.5):** Automated live Chrome inspection via DevTools could not connect on the Windows development host because Chrome Remote Debugging was not enabled (`%LOCALAPPDATA%\Google\Chrome\User Data\DevToolsActivePort` absent). Visual viewport inspection across mobile/tablet/desktop remains tracked for Chrome DevTools / Playwright / Lighthouse QA in Phase 8 (or once remote debugging is enabled on the host).
