# Known Bugs & Defect Log

**Last Verified:** 2027-01-02  
**Testing Scope:** Phase 0 environment audit, PostgreSQL security hardening, GitHub repository cleanup, Phase 3–7 verification, Realme GT Neo 3 production upload diagnostics, Phase 8 Stage 8B bug fixes + Playwright E2E suite, Phase 8 Stage 8C live deployment + Lighthouse 13.9.1 / contrast / Agentic Browsing audits, and Phase 8 Stage 8D fixes + visual polish + local compiled Lighthouse verification.

## Table of Contents

- [Current Status & Summary](#current-status--summary)
- [Open / Pending Live Verification Defects (Fixed Locally in Stage 8D)](#open--pending-live-verification-defects-fixed-locally-in-stage-8d)
- [Resolved Application & Environment Issues](#resolved-application--environment-issues)
- [Environment Limitations (Non-Application)](#environment-limitations-non-application)

---

## Current Status & Summary

**`BUG-006..BUG-010` are fixed and verified locally in Stage 8D (pending live Realme GT Neo 3 re-verification in Stage 8E).** ARTEMIS real-device mobile verification awaits screen unlock (`LIM-004`).

| ID      | Area                         | Severity | Summary                                                             | Status                             |
| ------- | ---------------------------- | -------- | ------------------------------------------------------------------- | ---------------------------------- |
| BUG-006 | Web / Best Practices         | Medium   | Missing favicon causes HTTP `404` and Lighthouse BP `96`            | Fixed Locally (Stage 8E verify)    |
| BUG-007 | Web / SEO (`/cv`)            | Medium   | Missing `<meta name="description">` in `<head>` on `/cv` (SEO `54`) | Fixed Locally (Stage 8E verify)    |
| BUG-008 | Web / Performance (`/cv`)    | Medium   | Main-frame Desktop `CLS = 0.090` (total `0.211`) from skeleton swap | Fixed Locally (main-frame `0.000`) |
| BUG-009 | Web & Media / Performance    | Medium   | Unsized lazy images, short cache, missing LCP priority              | Fixed Locally (Stage 8E verify)    |
| BUG-010 | Web / A11y & UI Polish       | Low      | Border contrast, hardcoded CSS colors, sticky header, CTA copy      | Fixed Locally (Stage 8E verify)    |
| BUG-001 | Media Storage / Termux       | High     | `fs.link()` `EACCES` on Android 14 broke uploads                    | Resolved & Verified                |
| BUG-002 | Projects / Media Cleanup     | High     | Project delete leaked disk files and skipped in-use guard           | Resolved & Verified                |
| BUG-003 | Content / Profile Validation | Medium   | Profile/SEO endpoints skipped `media.kind` validation               | Resolved & Verified                |
| BUG-004 | Web / Resume `/cv`           | Medium   | Embedded PDF viewer lacked Download & Open fallback links           | Resolved & Verified                |
| BUG-005 | Web & API / SEO Origin       | Medium   | Static `metadataBase` emitted loopback URLs under Quick Tunnel      | Resolved & Verified Live           |
| ENV-001 | Termux PostgreSQL            | High     | Legacy `pg_hba.conf` allowed passwordless `trust` auth              | Resolved & Verified                |
| ENV-002 | Termux Deployment            | Medium   | Legacy phone deploy contained Windows `sharp-win32-x64` binary      | Resolved & Verified                |
| ENV-003 | Termux `nginx -t`            | Low      | Empty 0-byte `nginx.pid` reported false `STALE_PID`                 | Resolved & Verified                |

---

## Open / Pending Live Verification Defects (Fixed Locally in Stage 8D)

### BUG-006 — Missing favicon (`icon.svg` / `favicon.ico`)

- **Area:** Web / Best Practices
- **Severity:** Medium
- **Status:** Fixed Locally (Pending Live Phone Verification in Stage 8E)
- **Description:** Neither `icon.svg` nor `favicon.ico` existed in `apps/web/src/app` or `apps/web/public`, causing HTTP `404` on `/favicon.ico` and failing Lighthouse `errors-in-console` across all 10 Stage 8C runs (capping Best Practices at `96`).
- **Resolution (Stage 8D):** Added 2-color blueprint `apps/web/src/app/icon.svg` and matching 32×32 PNG-in-ICO `apps/web/src/app/favicon.ico`. Verified both return HTTP `200` locally and all 8 local compiled Lighthouse runs score **Best Practices `100`** with `errors-in-console = 1` (`0` errors).

### BUG-007 — Missing meta description in `<head>` on `/cv`

- **Area:** Web / SEO (`/cv`)
- **Severity:** Medium
- **Status:** Fixed Locally (Pending Live Phone Verification in Stage 8E)
- **Description:** Next.js 16 streaming metadata combined with `cv/loading.tsx` flushed `<head>` before `generateMetadata()` resolved, leaving `<meta name="description">` out of `<head>` (Lighthouse SEO `54` on `/cv`, and affecting initial `<head>` on `/about` too).
- **Resolution (Stage 8D):** Enabled `htmlLimitedBots: /.*/` in `apps/web/next.config.ts` so full `<head>` metadata renders blocking inside `<head>` for browsers, Lighthouse, and crawlers, enriched `/cv` `generateMetadata()` description, and added metadata assertions in `cv.test.tsx`. Verified locally: `cvHeadHasMetaDesc=true` and **SEO `100`** on all 8 local compiled Lighthouse runs.

### BUG-008 — Desktop Cumulative Layout Shift on `/cv`

- **Area:** Web / Performance (`/cv`)
- **Severity:** Medium
- **Status:** Fixed Locally (Pending Live Phone Verification in Stage 8E)
- **Description:** `/cv` triggered Desktop `CLS = 0.211` in Stage 8C (`0.090` main-frame shift from the mismatched `cv/loading.tsx` skeleton header + `0.121` internal shift inside Chromium's embedded PDF viewer `<iframe>`).
- **Resolution (Stage 8D):** Removed mismatched `apps/web/src/app/(public)/cv/loading.tsx` (matching `/projects` and `/projects/[slug]`) and added explicit `min-height` on `.cv-viewer` in `globals.css`. Local Lighthouse confirmed **`cumulativeLayoutShiftMainFrame = 0.000`** (`0` app layout shift, Desktop Performance improved `89 -> 96`, Mobile `93 -> 100` with `CLS = 0.041`). The remaining `0.121` Desktop total CLS originates strictly inside Chromium's own PDF viewer `<iframe>` plugin (`body` attribution, `mainFrame CLS = 0`).

### BUG-009 — Unsized, lazy-loaded, short-cached project images

- **Area:** Web & Media / Performance (`/projects`, `/projects/[slug]`)
- **Severity:** Medium
- **Status:** Fixed Locally (Pending Live Phone Verification in Stage 8E)
- **Description:** Project images lacked explicit `width`/`height` attributes (`unsized-images`), primary above-the-fold images used `loading="lazy"` without `fetchPriority="high"` (`lcp-discovery-insight`), media `Cache-Control` was `max-age=3600` (`cache-insight`), and raw 5.4 MB (`4000×3000`) uploads inflated live Quick Tunnel LCP.
- **Resolution (Stage 8D):** Added `width={1280} height={720}` and eager/`fetchPriority="high"` priority for index `0` images across `/`, `/projects`, and `/projects/[slug]` (keeping `loading="lazy"` + `decoding="async"` below the fold). Updated public `Cache-Control` in `apps/api/src/modules/media/media.controller.ts` to `public, max-age=2592000, immutable` (keeping `private, no-store` strictly for non-public/draft/owner-only media) and updated `media.integration.test.ts`. Verified `unsized-images = 1` and **Performance `100`** locally on `/`, `/projects`, and `/contact`. _(Note: image-file resizing/compression remains an operator upload consideration or post-MVP Backlog item since `sharp` is excluded on Android ARM64.)_

### BUG-010 — Accessibility & UI polish items from Stage 8C audit

- **Area:** Web / Accessibility & UI Polish (`tokens.css`, `globals.css`, `/contact`, `/about`, `/projects/[slug]`)
- **Severity:** Low
- **Status:** Fixed Locally (Pending Live Phone Verification in Stage 8E)
- **Description:** `--color-border-strong` (`#94a3b8`) scored below WCAG 1.4.11 `3.0:1`, `globals.css` had 6 hardcoded color literals outside `tokens.css`, focused `/contact` inputs lacked sticky-header `scroll-margin-top`, `/about` CTA read `"Download resume"` instead of `"View resume"`, and `<video>` rendered without a caption/meta bar when `caption` was empty.
- **Resolution (Stage 8D):** Darkened `--color-border-strong` to `#64748b` (`4.76:1` on `#ffffff`, `4.55:1` on `#f8fafc`, `4.30:1` on `#eff4f9`), extracted all hardcoded literals into semantic tokens (`0` hardcoded colors left in `globals.css`), added `scroll-margin-top: var(--scroll-offset)` (`5.5rem`), unified `/about` CTA to `"View resume"` (`/cv`) and updated `pages.test.tsx`, added a Blueprint caption + tabular file-size bar on all `<video>` cards, and applied subtle Blueprint Light hero drafting grid / metadata card / hover / empty-state polish. `check_contrast.py` confirmed **27/27 body-text pairs PASS AA (`>= 4.5:1`)** and **3/3 border pairs PASS (`>= 3.0:1`)**.

---

## Resolved Application & Environment Issues

### BUG-001 — Media upload `fs.link()` `EACCES` on Termux / Android 14

- **Area:** Media Storage / Termux
- **Severity:** High
- **Status:** Resolved & Verified (2026-12-31)
- **Description:** `POST /api/admin/media/cv` (and all media uploads) returned HTTP `500` on Realme GT Neo 3 (Android 14 / Termux) because SELinux denies `fs.link()` with `EACCES`, and the prior fallback only caught `EXDEV`/`EPERM`/`ENOTSUP` (and its `FileHandle.createWriteStream({ autoClose: false })` + `close()` path hung on Node 24).
- **Resolution:** Updated `LocalMediaStorageService.promoteTempFile()` in `apps/api/src/modules/media/storage.service.ts` to also fall back on `EACCES`/`ENOSYS` using atomic `fs.copyFile(..., COPYFILE_EXCL)`, preserving exclusive non-overwrite (`StorageKeyExistsError`) and error propagation. Added regression unit tests in `media-primitives.test.ts` and verified live on Android 14 Node `24.22.3`.

### BUG-002 — Orphaned media files and missing in-use guard on project delete

- **Area:** Projects / Media Cleanup
- **Severity:** High
- **Status:** Resolved & Verified (2027-01-01)
- **Description:** `ProjectsService.deleteProject(id)` deleted the `projects` row (cascading `media_assets` via PostgreSQL `ON DELETE CASCADE`) without removing physical files from `MEDIA_STORAGE_DIR` (leaking up to 50 MB videos on disk) and without blocking deletion when attached media was assigned as `site_profile.og_image_media_id` or `active_cv_media_id`.
- **Resolution:** Added `ProjectMediaFileCleaner` DI to `ProjectsService` (`apps/api/src/modules/projects/projects.service.ts`, wired in `apps/api/src/app.ts`). Inside `db.transaction`, `deleteProject()` collects attached `storage_key` values and throws `409 MEDIA_IN_USE` if any asset is active as OG image or CV; physical files are unlinked strictly after the DB transaction commits. Added live PG 18 + temp disk regression test in `projects.integration.test.ts` and Playwright E2E check.

### BUG-003 — Missing `media.kind` validation on profile/SEO endpoints

- **Area:** Content / Profile Validation
- **Severity:** Medium
- **Status:** Resolved & Verified (2027-01-01)
- **Description:** `ContentService.ensureMediaIdsExist()` checked only UUID existence in `media_assets` without verifying `kind === "image"` for `ogImageMediaId` or `kind === "cv"` for `activeCvMediaId`, allowing mismatched media kinds via direct API calls.
- **Resolution:** Replaced `ensureMediaIdsExist()` with `validateProfileMediaReferences()` in `apps/api/src/modules/content/content.service.ts`, returning `400 INVALID_MEDIA_KIND` on mismatch across `PUT /api/admin/profile`, `PATCH /api/admin/profile`, and `PATCH /api/admin/seo`. Added live PG 18 regression test in `content.integration.test.ts`.

### BUG-004 — `/cv` lacked downloadable PDF fallback controls

- **Area:** Web / Resume `/cv`
- **Severity:** Medium
- **Status:** Resolved & Verified (2027-01-01)
- **Description:** `/cv` rendered only an embedded `<iframe>` PDF viewer with no downloadable fallback link, conflicting with the MVP downloadable-CV requirement and degrading usability on mobile browsers that do not render PDFs inline.
- **Resolution:** Added accessible `Download PDF` (`/media/:id?download=1` with `download` attribute) and `Open in new tab` (`/media/:id`, `target="_blank" rel="noopener noreferrer"`) controls (`>= 44px` touch targets using existing `.btn-primary`/`.btn-secondary` tokens) above the preview in `apps/web/src/app/(public)/cv/page.tsx`. Updated `cv.test.tsx`, verified in Playwright E2E, and verified live on Realme GT Neo 3 via `curl.exe` (HTTP `200`, `application/pdf`, `Content-Disposition: attachment`).

### BUG-005 — Static `metadataBase` emitted loopback URLs under Quick Tunnel

- **Area:** Web & API / SEO Origin
- **Severity:** Medium
- **Status:** Resolved & Verified Live (2027-01-01)
- **Description:** `RootLayout` exported a static `metadata` object evaluating `metadataBase` once at module load, and `PUBLIC_SITE_URL=http://127.0.0.1:8081` on Termux emitted loopback canonical/OG/JSON-LD/`sitemap.xml`/`robots.txt` URLs under Cloudflare Quick Tunnel.
- **Resolution:** Switched `apps/web/src/app/layout.tsx` to `dynamic = "force-dynamic"` + `generateMetadata()`. Updated `apps/web/src/lib/site-config.ts` and `ContentService` (`PUBLIC_SITE_URL_FILE` in `apps/api/src/config/env.ts` & `apps/api/src/app.ts`) to read runtime `PUBLIC_SITE_URL` per request and fall back to the active Quick Tunnel URL file when `PUBLIC_SITE_URL` is unset or loopback (never trusting incoming `Host` headers). Extracted pure `apps/web/src/lib/format.ts` so `node:fs` never enters client bundles. Exported `PUBLIC_SITE_URL_FILE="$TUNNEL_URL_FILE"` in `scripts/deployment/portfolio.sh` and synced to Realme GT Neo 3. Added runtime unit tests in `site-config.test.ts` and `seo-routes.test.ts`. Verified live across `/sitemap.xml`, `/robots.txt`, canonical, and `og:url` on `https://chargers-advocacy-enlarge-allowance.trycloudflare.com` (zero loopback URLs).

### ENV-001 — Legacy Termux PostgreSQL `trust` auth

- **Area:** Termux PostgreSQL
- **Severity:** High
- **Status:** Resolved & Verified (2026-12-30)
- **Description:** Legacy `pg_hba.conf` allowed passwordless `trust` auth on `127.0.0.1/32` and `::1/128`.
- **Resolution:** Replaced with `scram-sha-256` on TCP loopback and `peer` on local Unix socket; created non-superuser `portfolio_app` role with CSPRNG password in `~/portfolio/config/.env` (`chmod 600`). Verified rejected without password and accepted with password.

### ENV-002 — Legacy Windows native binary on phone

- **Area:** Termux Deployment
- **Severity:** Medium
- **Status:** Resolved & Verified (2026-12-30)
- **Description:** Legacy phone deployment contained Windows native binary `sharp-win32-x64` inside `node_modules` and obsolete Spring Boot/Vite artifacts consuming ~381 MB.
- **Resolution:** Backed up to Windows (`termux_backup.tar.gz` + `pg_dumpall.sql`), verified archives, cleaned obsolete files, and established Windows-build -> pure-JS/ARM64-deploy strategy.

### ENV-003 — Empty `nginx.pid` after `nginx -t`

- **Area:** Termux `nginx -t`
- **Severity:** Low
- **Status:** Resolved & Verified (2026-12-30)
- **Description:** `nginx -t` created an empty 0-byte `$PREFIX/tmp/nginx.pid`, causing `portfolio status` to report `STALE_PID`.
- **Resolution:** Updated `portfolio.sh` to check `[ -s "$NGINX_PID_FILE" ]` (non-empty file). Verified `portfolio status` reports `STOPPED`.

---

## Environment Limitations (Non-Application)

### LIM-001 — Android 14 Phantom Process Killer on Realme UI

`dumpsys activity settings` confirms `max_phantom_processes=32` is active and Termux child processes are tracked as `PhantomProcessRecord`. Realme ColorOS denies `adb shell settings put global settings_enable_monitor_phantom_procs false` (`SecurityException: WRITE_SECURE_SETTINGS`). Recommended user action in Android UI: _Settings -> Additional Settings -> Developer options -> Disable child process restrictions_ (documented in `docs/DEPLOYMENT.md`).

### LIM-002 — Host Chrome Remote Debugging Unavailable

Automated live Chrome inspection via Antigravity's built-in `browser` subagent could not connect on the Windows development host during Phase 5 (`T5.1`–`T5.5`) and Phase 8 Stage 8C because Chrome Remote Debugging was not enabled (`%LOCALAPPDATA%\Google\Chrome\User Data\DevToolsActivePort` absent). Stage 8C executed Agentic Browsing via Playwright Chromium `ariaSnapshot` exploratory walkthrough instead.

### LIM-003 — Cloudflare Quick Tunnel `X-Robots-Tag: none` & Managed `robots.txt`

`*.trycloudflare.com` Quick Tunnels automatically inject `X-Robots-Tag: none` on every response (failing Lighthouse `is-crawlable` and capping SEO at `66–69` on public routes) and prepend `# BEGIN Cloudflare Managed content` blocking AI crawlers in `/robots.txt`. This is platform-level behavior — not an application bug — and will be resolved when migrating to a custom domain / Named Tunnel (Backlog v1.1 #1).

### LIM-004 — ARTEMIS Mobile QA Pending Device Unlock (Stage 8C)

`mobile_diagnose(device_serial="RCFU5L7D6LNF6LKB")` reported `is_locked: true` (`verdict: "blocked"`) across all three checks during Stage 8C. Per security policy, no lock-screen bypass was attempted; ARTEMIS real-device Chrome verification awaits user screen unlock.
