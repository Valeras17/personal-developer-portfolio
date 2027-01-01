# Comprehensive Quality Assurance Report (`docs/QA_REPORT.md`)

**Project:** Personal Developer Portfolio (Full-Stack MVP)  
**Repository:** `Valeras17/personal-developer-portfolio`  
**Phase / Milestone:** Phase 8 — Stage 8E Final Verification & Sign-Off (`T8.4`)  
**Report Date:** `2027-01-02`  
**Git Baseline Verified:** `main` @ `03698b3` (code commit `40fe950`, docs `03698b3`)  
**Live Production URL (Quick Tunnel):** `https://arthritis-planned-fold-cia.trycloudflare.com`  
**Phase 8 Release Decision:** **`CONDITIONAL GO`** (Phase 8 QA complete with `0` open application bugs; Phase 9 demonstration video and Phase 10 final README / fresh-clone verification remain pending)

## Table of Contents

- [1. Executive Summary & Cross-References](#1-executive-summary--cross-references)
- [2. Test Environments & Scope](#2-test-environments--scope)
- [3. Functional, Integration & E2E Testing Summary](#3-functional-integration--e2e-testing-summary)
- [4. Mandatory Graded QA Categories (5 Core Categories)](#4-mandatory-graded-qa-categories-5-core-categories)
  - [4.1 Category 1 — Performance](#41-category-1--performance)
  - [4.2 Category 2 — Accessibility](#42-category-2--accessibility)
  - [4.3 Category 3 — Best Practices](#43-category-3--best-practices)
  - [4.4 Category 4 — SEO](#44-category-4--seo)
  - [4.5 Category 5 — Agentic Browsing](#45-category-5--agentic-browsing)
- [5. Real-Device Mobile QA (Realme GT Neo 3)](#5-real-device-mobile-qa-realme-gt-neo-3)
- [6. Lighthouse Before / After Score Matrix (Stages 8C, 8D, 8E)](#6-lighthouse-before--after-score-matrix-stages-8c-8d-8e)
- [7. Defect Lifecycle Summary (`BUG-001`–`BUG-010`)](#7-defect-lifecycle-summary-bug-001bug-010)
- [8. Non-Application Environment Limitations](#8-non-application-environment-limitations)
- [9. Release Readiness & Next Steps](#9-release-readiness--next-steps)

---

## 1. Executive Summary & Cross-References

All five mandatory graded QA categories (**Performance**, **Accessibility**, **Best Practices**, **SEO**, and **Agentic Browsing**), full-stack automated functional/security testing, and real-device mobile verification on the connected **Realme GT Neo 3 (Android 14)** have been executed and verified against live evidence.

- **Automated Suites (`Unit_Test_Cycle_003`):** `169 / 169` executed tests passed (`100.0%`; `1` optional live MongoDB Atlas test skipped locally because `TEST_MONGODB_URI` is intentionally unset — live Atlas CRUD was verified on the phone in `T7.4`).
- **Combined Cycle 002 Execution (`QA_Cycle_002`):** `194 / 194` executed checks passed (`169` automated + `10` Stage 8E live Lighthouse runs + `1` WCAG contrast audit + `7` Agentic Browsing routes + `7` real-device Android Chrome routes).
- **Defects Resolved:** All **`10`** application defects (`BUG-001`–`BUG-010`) and **`3`** environment items (`ENV-001`–`ENV-003`) are resolved and verified (`0` open Critical, High, Medium, or Low bugs).
- **Live Production Health (`GET /api/health`):** HTTP `200`, `status: "ok"`, `postgres: "connected"` (live `SELECT 1` probe).

### Linked QA Artifacts

| Artifact                                                                                         | Role                                                         |
| ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------ |
| [docs/BUGS.md](BUGS.md)                                                                          | Authoritative defect log (`BUG-001`–`BUG-010`, `ENV`, `LIM`) |
| [QA_Cycle_001_Functional_And_E2E.xlsx](qa/reports/QA_Cycle_001_Functional_And_E2E.xlsx)          | Interim functional, security & E2E cycle workbook (Stage 8B) |
| [QA_Cycle_002_Phase8_Final_SignOff.xlsx](qa/reports/QA_Cycle_002_Phase8_Final_SignOff.xlsx)      | Final Phase 8 STP / RTM / STR / Release Go-No-Go workbook    |
| [Unit_Test_Cycle_001_Pre_QA_Baseline.md](qa/unit-tests/Unit_Test_Cycle_001_Pre_QA_Baseline.md)   | Pre-fix Vitest & PG 18 baseline (`155` passed, `1` skipped)  |
| [Unit_Test_Cycle_002_Post_Fix_And_E2E.md](qa/unit-tests/Unit_Test_Cycle_002_Post_Fix_And_E2E.md) | Post-`BUG-002..005` + Playwright E2E cycle (`165` passed)    |
| [Unit_Test_Cycle_003_Phase8_SignOff.md](qa/unit-tests/Unit_Test_Cycle_003_Phase8_SignOff.md)     | Final Phase 8 regression suite (`169` passed, `1` skipped)   |
| [03_STP_STR_Release_Template.xlsx](qa/templates/03_STP_STR_Release_Template.xlsx)                | Read-only master template (SHA-256 verified untouched)       |

> **Note on local evidence directories:** Raw Lighthouse JSON/HTML reports and screenshots are stored under gitignored `.local-data/qa-lighthouse/` and `.local-data/qa-screenshots/` to keep the Git repository lean. Exact relative paths are referenced throughout this report.

---

## 2. Test Environments & Scope

| Environment                 | Details                                                                                                                                                |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Local Host (Windows)**    | Windows 10 Pro (x64), Node.js `v24.22.1`, npm `11.19.1`, Vitest `4.1.12`, Playwright `1.66.1`, Lighthouse `13.9.1`, `ffmpeg`, `uv` + `openpyxl`        |
| **Local Test Database**     | Docker `postgres:18-alpine` (`portfolio_postgres_dev`), `127.0.0.1:5435/portfolio_test` + isolated `.local-data/e2e-media`                             |
| **Local Compiled Stack**    | Compiled `apps/api` + Next.js 16 standalone `apps/web` + streaming proxy on `http://127.0.0.1:3100` (used for Stage 8D clean SEO/LCP verification)     |
| **Live Production (Phone)** | Realme GT Neo 3 (`RMX3560`, serial `RCFU5L7D6LNF6LKB`, Android 14 / Termux), Node `24.22.3`, PostgreSQL `18.6`, Nginx `:8081`, Cloudflare Quick Tunnel |
| **Active Live URL**         | `https://arthritis-planned-fold-cia.trycloudflare.com` (previous Stage 8C URL: `https://chargers-advocacy-enlarge-allowance.trycloudflare.com`)        |

**In Scope:** Public website (`/`, `/about`, `/skills`, `/projects`, `/projects/[slug]`, `/cv`, `/contact`), Owner `/admin` authentication (Argon2id + TOTP 2FA + single-use recovery codes + CSRF + sessions), Admin CRUD & local media upload/streaming (HTTP `Range` `206`/`416`), isolated MongoDB Atlas Cloud Demo + graceful fallback, technical SEO (`/sitemap.xml`, `/robots.txt`, canonicals, OG, JSON-LD), and live Realme GT Neo 3 deployment.

**Out of Scope:** Public registration, RBAC, AI chatbot, R2/S3 media hosting, i18n, and Backlog v1.1 items documented in `docs/BACKLOG.md`.

---

## 3. Functional, Integration & E2E Testing Summary

| Test Category                   | Tool Used                           | Test Scenario                                                                                                             | Expected Result                                                                        | Actual Result                                                                        | Pass/Fail | Evidence / Reference                                                                                     | Issues Discovered                                             | Corrective Actions                                                                      | Final Verification                                             |
| ------------------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | --------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | --------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Shared Contracts & Validation   | Vitest `4.1.12`                     | Zod schemas, bounds, error messages across `packages/shared`.                                                             | `5/5` schema & boundary assertions pass.                                               | `5/5` passed (`0.71s`, exit `0`).                                                    | **Pass**  | `docs/qa/unit-tests/Unit_Test_Cycle_003_Phase8_SignOff.md` §4.1                                          | None                                                          | None required                                                                           | Exit `0` in Cycle 003                                          |
| Backend Unit & Live PG 18 API   | Vitest + Supertest + Docker PG `18` | Auth/2FA/recovery, sessions/CSRF, content/projects CRUD, `media` upload/Range, contact rate-limit, Atlas fallback, health | All executed unit & live DB integration tests pass with zero leaked errors/stack trace | `74/74` executed passed (`1` optional live-Atlas test skipped; `20.88s`, exit `0`).  | **Pass**  | `docs/qa/unit-tests/Unit_Test_Cycle_003_Phase8_SignOff.md` §4.2                                          | `BUG-001`, `BUG-002`, `BUG-003`, static `/api/health`         | Fixed SELinux fallback, orphan cleanup + `MEDIA_IN_USE`, `media.kind` check, `SELECT 1` | Live `/api/health` `postgres: "connected"` + Cycle 003 `74/74` |
| Frontend Unit & Component (RTL) | Vitest + React Testing Library      | Public pages, layouts, nav drawer, `/cv` metadata/buttons, `/contact`, all 8 `/admin` views, SEO helpers & routes         | All component/SSR/ARIA assertions pass.                                                | `85/85` passed across `21` files (`18.55s`, exit `0`).                               | **Pass**  | `docs/qa/unit-tests/Unit_Test_Cycle_003_Phase8_SignOff.md` §4.3                                          | `BUG-004`, `BUG-005`, `BUG-007`, `BUG-010` (`/about` CTA)     | Added `/cv` download/open + meta desc, runtime `metadataBase`, unified `"View resume"`  | Cycle 003 `85/85` passed                                       |
| Full-Stack Browser E2E          | Playwright `1.66.1` (Chromium)      | 5 end-to-end specs: 2FA/recovery, Admin CRUD + media cleanup, Public filter/lightbox/Range/CV, Contact triage, responsive | All `5` flows pass cleanly against isolated `portfolio_test` + temp media dir.         | `5/5` passed (`18.40s`, exit `0`); `10` screenshots captured.                        | **Pass**  | `.local-data/qa-screenshots/stage-8e-e2e/` (`desktop-*.png`, `mobile-*.png`); `Unit_Test_Cycle_003` §4.4 | None in final run (early runs validated `BUG-002..005` fixes) | N/A                                                                                     | `5/5` passed with `0` regressions                              |
| Live Deploy Hygiene & Endpoints | `deploy-to-phone.ps1` + `curl.exe`  | Pure-JS ARM64 deploy to Realme GT Neo 3 + live checks on `/api/health`, `/icon.svg`, `/favicon.ico`, `/cv`, `/media/:id`  | `0` native bins/secrets; all 5 services healthy; headers & endpoints match spec.       | `1741` pure-JS files, `0` native bins, `0` secrets, SHA-256 bit-exact, 5/5 `HEALTHY` | **Pass**  | Stage 8E deploy log + live `curl.exe` probes on `https://arthritis-planned-fold-cia.trycloudflare.com`   | `BUG-005`, `BUG-006`, `BUG-007`, `BUG-009`                    | Verified `PUBLIC_SITE_URL_FILE`, favicon `200`, `/cv` meta, 30d immutable media cache   | Verified live `2027-01-02`                                     |

---

## 4. Mandatory Graded QA Categories (5 Core Categories)

### 4.1 Category 1 — Performance

- **Test category:** Performance (Core Web Vitals: `LCP`, `CLS`, `TBT`, `FCP`, image sizing, and HTTP caching)
- **Tool used:** Lighthouse `13.9.1` CLI (Desktop & Mobile presets) against both live Realme GT Neo 3 Quick Tunnel URL and local compiled production stack (`http://127.0.0.1:3100`)
- **Test scenario:** Audit `/`, `/projects`, `/projects/test` (live only), `/cv`, and `/contact` on both Desktop and Mobile across Stage 8C (baseline), Stage 8D (local post-fix), and Stage 8E (final live phone verification).
- **Expected result:** Target Lighthouse Performance `>= 85` on standard pages (NFR-01), `CLS < 0.1` on application frames, explicit image dimensions (`unsized-images` pass), LCP image priority, and long-lived caching on immutable UUID public media.
- **Actual result:**
  - **Stage 8D local compiled (clean compressed PNG test assets):** **`100 / 100`** on `/`, `/projects`, `/contact` (Desktop & Mobile) and Mobile `/cv` (`Mobile LCP = 0.7–0.9 s`, `CLS = 0.000` on main routes); Desktop `/cv` **`96 / 100`** (`cumulativeLayoutShiftMainFrame = 0.000`; `0.121` shift strictly inside Chromium's built-in PDF viewer `<iframe>`).
  - **Stage 8E live Realme GT Neo 3 (Quick Tunnel):** `/`, `/contact`, and Mobile `/cv` scored **`100 / 100`** (`FCP 0.4–1.0 s`, `LCP 0.4–1.0 s`, `TBT 0–50 ms`); Desktop `/cv` improved `89 -> 96` (`mainFrame CLS = 0.000`; `0.124` inside PDF plugin). Live `/projects` & `/projects/test` scored Desktop `78` (`LCP 4.7–4.8 s`) and Mobile `75` (`LCP 28.0–28.1 s`) strictly because the live phone database still contains the user's uncompressed `5.4 MB` `4000×3000` JPEG test photo (`IMG_20200515_192617.jpg`) transferred over Cloudflare Quick Tunnel — **not** due to application code (`unsized-images = 1`, `loading="eager"`, `fetchPriority="high"`, `Cache-Control: public, max-age=2592000, immutable` are all verified live).
- **Pass/fail:** **Pass** (application code achieves `96–100` Perf, `mainFrame CLS = 0.000`, `0.9 s` local Mobile LCP; live `/projects` LCP is test-media weight, explicitly documented)
- **Evidence / screenshot reference:** `.local-data/qa-lighthouse/stage-8c/`, `.local-data/qa-lighthouse/stage-8d/`, `.local-data/qa-lighthouse/stage-8e/` (all raw `.report.json` & `.report.html` files)
- **Issues discovered:**
  - `BUG-008`: Desktop `/cv` main-frame `CLS = 0.090` (total `0.211`) caused by mismatched `cv/loading.tsx` skeleton header.
  - `BUG-009`: Missing `width`/`height` attributes (`unsized-images = 0.5`), lazy-loaded LCP images, and short `max-age=3600` media cache.
- **Corrective actions:**
  - Removed mismatched `apps/web/src/app/(public)/cv/loading.tsx` and reserved `.cv-viewer` `min-height` (`BUG-008`).
  - Added `width={1280} height={720}`, eager loading + `fetchPriority="high"` for primary above-the-fold images, and updated public media `Cache-Control` to `public, max-age=2592000, immutable` while keeping `private, no-store` for non-public/draft media (`BUG-009`).
- **Final verification:** Live Stage 8E confirmed `unsized-images = 1` across all 10 runs, `cumulativeLayoutShiftMainFrame = 0.000` across all 10 runs, Desktop `/cv` `89 -> 96` & Mobile `/cv` `93 -> 100`, and live `curl.exe` confirmed `Cache-Control: public, max-age=2592000, immutable` on `/media/b9d1a33b-2cb2-482f-b96c-0955cfd614b4`.

---

### 4.2 Category 2 — Accessibility

- **Test category:** Accessibility (WCAG 2.1 AA, keyboard navigation, color contrast, non-text UI boundaries, ARIA semantics)
- **Tool used:** Lighthouse `13.9.1` Accessibility audit, `web-design-studio/scripts/check_contrast.py` (Python contrast audit across `tokens.css` & `globals.css`), Vitest + RTL, and live Realme GT Neo 3 Chrome checks
- **Test scenario:** Run automated Accessibility checks across all 5 public routes (Desktop + Mobile), audit every CSS foreground/background text pair and border pair against WCAG AA (`>= 4.5:1` text, `>= 3.0:1` UI borders), inspect hardcoded colors outside `tokens.css`, and verify skip-link, `:focus-visible`, ARIA landmarks, and sticky-header focus scroll offset.
- **Expected result:** Lighthouse Accessibility `>= 95` (target `100`), `100%` of body-text pairs `>= 4.5:1`, non-text borders `>= 3.0:1`, `0` hardcoded colors outside `tokens.css`, and visible unobscured focus rings.
- **Actual result:**
  - Lighthouse Accessibility scored **`100 / 100`** on **all `10/10` live Stage 8E runs** and **all `8/8` Stage 8D local runs**.
  - `check_contrast.py` confirmed **`27 / 27` body-text pairs PASS WCAG AA (`>= 4.5:1`)** and **`3 / 3` `--color-border-strong` pairs PASS WCAG 1.4.11 (`>= 3.0:1`)** (`4.76:1` on `#ffffff`, `4.55:1` on `#f8fafc`, `4.30:1` on `#eff4f9`).
  - **`0`** hardcoded color literals remain in `apps/web/src/app/globals.css`.
  - Real-device `/contact` validation focus scrolled `Name *` cleanly below the sticky header (`scroll-margin-top: 5.5rem`).
- **Pass/fail:** **Pass** (`100 / 100` across all Lighthouse runs; `27/27` text & `3/3` border pairs pass)
- **Evidence / screenshot reference:** `.local-data/qa-lighthouse/stage-8e/`, `.local-data/qa-screenshots/stage-8d/`, `.local-data/qa-screenshots/stage-8e-artemis/10-contact-validation.png`
- **Issues discovered:** `BUG-010` — `--color-border-strong` (`#94a3b8`) fell below WCAG 1.4.11 `3.0:1`, `globals.css` contained `6` hardcoded literal colors, and focused controls lacked sticky-header `scroll-margin-top`.
- **Corrective actions:** Darkened `--color-border-strong` to `#64748b`, extracted all `6` literal colors into `tokens.css`, added `scroll-margin-top: var(--scroll-offset)` (`5.5rem`), and added Blueprint `<video>` caption/file-size metadata bar.
- **Final verification:** Verified via `check_contrast.py` (`27/27` text, `3/3` borders, `0` hardcoded literals), Stage 8E live Lighthouse (`A11y = 100` on 10/10 runs), and real-device screenshot `10-contact-validation.png`.

---

### 4.3 Category 3 — Best Practices

- **Test category:** Best Practices (console errors, favicon assets, HTTPS, security headers, caching hygiene, deploy bundle cleanliness)
- **Tool used:** Lighthouse `13.9.1` Best Practices audit, `curl.exe` HTTP header checks, Playwright console/pageerror listeners, and `deploy-to-phone.ps1` staging gate
- **Test scenario:** Verify zero runtime console errors, valid favicon delivery, Helmet/HSTS/CSP headers, protected unpublished media (`404` / `private, no-store`), and zero native Windows binaries or secrets in production artifacts.
- **Expected result:** Lighthouse Best Practices `100 / 100`, `errors-in-console = 1` (`0` errors), `/icon.svg` and `/favicon.ico` return HTTP `200`, and unpublished/missing media stays protected.
- **Actual result:**
  - Lighthouse Best Practices improved from **`96 / 100`** (all 10 Stage 8C runs) to **`100 / 100`** on **all `10/10` live Stage 8E runs** and **all `8/8` Stage 8D local runs** (`errors-in-console = 1`, zero errors).
  - Live `/icon.svg` returns `200 image/svg+xml` (`391 B`); `/favicon.ico` returns `200 image/x-icon` (`170 B`).
  - Missing media UUID returns `404 Not Found`; published `/media/:id` returns `Cache-Control: public, max-age=2592000, immutable`; non-public media retains `private, no-store`.
  - Deploy bundle contains `1,741` pure-JS files, `0` native binaries, and `0` secrets.
- **Pass/fail:** **Pass** (`100 / 100` live across all 10 runs)
- **Evidence / screenshot reference:** `.local-data/qa-lighthouse/stage-8e/` (`errors-in-console=1` across all 10 reports) + Stage 8E `curl.exe` live probes
- **Issues discovered:** `BUG-006` — Missing `icon.svg` / `favicon.ico` caused HTTP `404` and capped Stage 8C Best Practices at `96`.
- **Corrective actions:** Added 2-color blueprint `apps/web/src/app/icon.svg` and matching 32×32 PNG-in-ICO `apps/web/src/app/favicon.ico`.
- **Final verification:** Verified live on `https://arthritis-planned-fold-cia.trycloudflare.com` (`200` on both icon paths, `<link rel="icon">` tags in `<head>`, Lighthouse `BP = 100` on 10/10 live runs).

---

### 4.4 Category 4 — SEO

- **Test category:** Technical SEO (dynamic origin, canonicals, Open Graph, JSON-LD, meta descriptions, `/sitemap.xml`, `/robots.txt`)
- **Tool used:** Lighthouse `13.9.1` SEO audit (live + local compiled), `curl.exe` raw `<head>` / XML / robots inspection, and Vitest SEO unit suites
- **Test scenario:** Verify dynamic runtime `metadataBase` under Cloudflare Quick Tunnel (`BUG-005`), blocking `<meta name="description">` in `<head>` across all routes including `/cv` (`BUG-007`), valid `/sitemap.xml` and `/robots.txt`, and crawlability with and without Quick Tunnel headers.
- **Expected result:** `100 / 100` SEO on standard HTTP origin (no proxy `noindex`), zero loopback URLs in live canonical/OG/sitemap/robots, and `<meta name="description">` present inside raw `<head>` on every public page.
- **Actual result:**
  - **Stage 8D local compiled (without Quick Tunnel proxy header):** **`100 / 100`** on **all `8/8` runs** (`/`, `/projects`, `/cv`, `/contact`, Desktop & Mobile).
  - **Stage 8E live Realme GT Neo 3 (Quick Tunnel):** `meta-description = 1` passed on **all `10/10` runs** (`/cv` jumped from `54` -> `66`, matching `/` and `/contact`; `/projects` & `/projects/test` = `69`). Live `/cv` raw `<head>` emits `<meta name="description" content="View or download the current PDF resume for Valeriy Gordienko — Junior Full-Stack Developer — Java, TypeScript, React &amp; Node.js."/>`.
  - Live `/sitemap.xml`, `/robots.txt`, `<link rel="canonical">`, and `og:url` all emit `https://arthritis-planned-fold-cia.trycloudflare.com` with **zero** loopback URLs.
  - The sole failing audit on live runs is `is-crawlable = 0`, caused strictly by Cloudflare Quick Tunnel injecting `X-Robots-Tag: none` on `*.trycloudflare.com` responses (`LIM-003` — platform behavior, resolved once moved to a custom domain / Named Tunnel).
- **Pass/fail:** **Pass** (`100 / 100` local compiled; `BUG-005` & `BUG-007` verified live; `LIM-003` platform-only)
- **Evidence / screenshot reference:** `.local-data/qa-lighthouse/stage-8d/` (`SEO = 100` x8), `.local-data/qa-lighthouse/stage-8e/` (`meta-description = 1` x10), and Stage 8E `curl.exe` raw HTML/XML outputs
- **Issues discovered:**
  - `BUG-005`: Static `metadataBase` emitted `http://127.0.0.1:8081` loopback URLs under Quick Tunnel.
  - `BUG-007`: Next.js streaming metadata + `cv/loading.tsx` flushed `<head>` before `<meta name="description">` resolved on `/cv` (Stage 8C SEO `54`).
- **Corrective actions:**
  - Switched `RootLayout` to `force-dynamic` + runtime `generateMetadata()` reading `PUBLIC_SITE_URL_FILE` (`BUG-005`).
  - Enabled `htmlLimitedBots: /.*/` in `apps/web/next.config.ts`, enriched `/cv` `generateMetadata()`, and added regression tests in `cv.test.tsx` (`BUG-007`).
- **Final verification:** Verified live on `https://arthritis-planned-fold-cia.trycloudflare.com` (`BUG-005` zero loopback URLs, `BUG-007` raw `<head>` description & `meta-description = 1`) and locally (`SEO = 100` across 8/8 runs).

---

### 4.5 Category 5 — Agentic Browsing

> **Distinction from Playwright E2E:** Unlike deterministic Playwright E2E specs (which assert exact routes with pre-written locators and seeded database fixtures), **Agentic Browsing** explores the live deployed website as a first-time human recruiter using only the **semantic accessibility tree (`ariaSnapshot`)**, visible headings, landmark labels, and link/button names — with zero hardcoded CSS selectors or prior route assumptions.

- **Test category:** Agentic Browsing (AI-driven exploratory UX & semantic discoverability walkthrough)
- **Tool used:** Playwright Chromium `ariaSnapshot` exploratory walkthrough following `vercel-labs/agent-browser` principles (used after the built-in `browser` subagent hit host `LIM-002`: missing Chrome `DevToolsActivePort`)
- **Test scenario:** Visit the live portfolio (`https://chargers-advocacy-enlarge-allowance.trycloudflare.com` in Stage 8C) as a first-time technical recruiter and discover every core flow strictly via accessible roles and labels: Home -> About -> Skills -> Projects (toggle `next` filter chip) -> Project Detail (`/projects/test`: enlarge image lightbox, close with `Escape`, inspect `<video controls>` metadata & readyState) -> Resume (`/cv`: inspect PDF `<iframe>`, `Download PDF`, `Open in new tab`) -> Contact (submit empty form and inspect error feedback).
- **Expected result:** An autonomous browser agent can navigate every public flow using semantic landmarks and labels alone, with zero console errors, zero failed network requests, zero horizontal overflow, and consistent call-to-action terminology.
- **Actual result:**
  - All **`7` public routes** discovered and navigated cleanly with `0` console errors, `0` page errors, `0` failed requests, and `horizontalOverflow: false`.
  - Filter toggle (`ariaPressed: "true"`), lightbox open + `Escape` close (`lightboxClosedOnEscape: true`), video playback readiness (`readyState: 4`, `duration: 20.86 s`, `1280×720`, `error: null`), CV links (`Download PDF` + `Open in new tab`), and Contact empty validation (`10` alert/invalid states, stayed on `/contact`) all succeeded cleanly.
  - **Semantic UX discovery:** Agentic comparison noticed `/about` labeled its resume CTA `"Download resume"` while `/` and `/contact` used `"View resume"` for the exact same `/cv` destination — logged under `BUG-010`.
- **Pass/fail:** **Pass** (all 7 user journeys discoverable & functional with zero runtime errors)
- **Evidence / screenshot reference:** `.local-data/qa-screenshots/stage-8c-agentic/` (`01-home.png`–`07b-contact-validation.png` and `agentic-report.json`)
- **Issues discovered:** `BUG-010` (`/about` resume CTA copy inconsistency; missing `<video>` caption bar when `caption` empty).
- **Corrective actions:** Unified `/about` CTA to `"View resume"` (`/cv`), updated `pages.test.tsx`, and added the Blueprint caption + file-size bar beneath all `<video>` players (Stage 8D).
- **Final verification:** Re-verified unified `"View resume"` CTA live on real Android Chrome (`03-about-cta.jpg`) and Blueprint video caption bar (`08-video.png`) in Stage 8E, plus `pages.test.tsx` passing in Cycle 003.

---

## 5. Real-Device Mobile QA (Realme GT Neo 3)

- **Test category:** Real-Device Mobile QA (Android 14 / Google Chrome on target hardware)
- **Tool used:** **ARTEMIS Pro** (`trace_id: 394fdb44-9c43-48f0-aa16-cb3a15aad261`, recording `recording.mp4`) for flows 1–4 (`/`, Menu drawer, `/about`, `/skills`, `/projects`), followed by **ADB + UIAutomator2** (`screencap` + `uiautomator dump`) for flows 5–7 (`/projects/test`, `/cv`, `/contact`) after ARTEMIS Flash (`a6e61f77-98cb-428f-9662-b47e9abc1535`) hit the Gemini API free-tier daily quota (`20 req/day` on `gemini-3.6-flash`). All `12` screenshots were visually inspected.
- **Test scenario:** On the unlocked Realme GT Neo 3 (`RCFU5L7D6LNF6LKB`, `1080×2412`) in real Google Chrome (`com.android.chrome`), open live URL `https://arthritis-planned-fold-cia.trycloudflare.com` and verify:
  1. Home (`/`) hero, drafting grid, metadata sheet, buttons, zero overflow.
  2. Mobile navigation drawer (`Menu` / `Close`) showing all 6 links (`Home`, `Projects`, `About`, `Skills`, `Contact`, `Resume`).
  3. About (`/about`) biography wrapping and unified `"View resume"` CTA.
  4. Skills (`/skills`) clean render & zero overflow.
  5. Projects (`/projects`) card load and technology filter chips (`All (1)` / `next`).
  6. Project Detail (`/projects/test`): screenshot load, tap to open lightbox + tap `Close`, scroll to Demonstration video + Blueprint caption/filename bar, tap Play to verify live HTTP `Range 206` MP4 playback.
  7. Resume / CV (`/cv`): inspect real Android Chrome PDF `<iframe>` rendering, confirm human-readable filename, `"Download PDF"`, and `"Open in new tab"` buttons are visible & tappable.
  8. Contact (`/contact`): scroll to form, tap `"Send message"` with empty fields, confirm validation error messages and focused input are clear of the sticky top header.
- **Expected result:** Clean mobile layout with zero horizontal overflow, working navigation drawer, lightbox, HTML5 video playback, usable mobile PDF access on Android Chrome, and unobscured validation feedback.
- **Actual result:**
  - **Flows 1–4 (ARTEMIS Pro):** All **PASS** — crisp Blueprint Light hero drafting grid, all 6 Menu drawer links, unified `"View resume"` CTA on `/about`, clean empty state on `/skills`, and working `All (1)` / `next` filter chips on `/projects`.
  - **Flow 5 (`/projects/test`):** **PASS** — metadata card and 16:9 image loaded cleanly (`06-project-detail.png`); lightbox opened with `Image 1 of 1` and cobalt `Close` button (`07-lightbox.png`) and closed cleanly; video displayed Blueprint caption/filename bar `Demonstration video — VID_20180417_112512.mp4 (35.2 MB)` with duration `0:00 / 0:20` (`08-video.png`); tapping Play advanced live video playback cleanly (`08b-video-playing.png`).
  - **Flow 6 (`/cv`):** **PASS** — visually confirmed why `BUG-004` was critical: Android Chrome does **not** render PDFs inline inside an `<iframe>` and instead displays a grey placeholder card showing the UUID and `"Открыть"` (Open) (`09b-cv-iframe.png`). The `"Download PDF"` and `"Open in new tab"` buttons above the viewer with `Valeriy_Gordienko_English_CV.pdf · 64.0 KB` provide clear, tappable mobile access (`09-cv.png`).
  - **Flow 7 (`/contact`):** **PASS** — tapping `"Send message"` with empty fields displayed the summary error alert + all 4 inline field errors, focused `Name *` with crisp blue ring completely clear of the sticky header even with the Android soft keyboard open (`10-contact-validation.png`).
- **Pass/fail:** **Pass** (`7 / 7` real-device mobile flows passed; `0` mobile layout or functional defects)
- **Evidence / screenshot reference:** `.local-data/qa-screenshots/stage-8e-artemis/`:
  - `01-home.jpg`, `02-menu-drawer.jpg`, `03-about-cta.jpg`, `04-skills.jpg`, `05-projects.jpg` (extracted from ARTEMIS Pro `recording.mp4`)
  - `06-project-detail.png`, `07-lightbox.png`, `08-video.png`, `08b-video-playing.png`, `09-cv.png`, `09b-cv-iframe.png`, `10-contact-validation.png` (captured directly via ADB `screencap`)
- **Issues discovered:** None (confirmed real-world value of `BUG-004` fallback buttons and `BUG-010` `scroll-margin-top` / CTA / video caption fixes).
- **Corrective actions:** None required on app code. Noted ARTEMIS Gemini API free-tier quota (`20 req/day`) as an external tooling limit.
- **Final verification:** All `12` real-device screenshots inspected visually on `2027-01-02`; `LIM-004` (device-locked blocker from Stage 8C) resolved.

---

## 6. Lighthouse Before / After Score Matrix (Stages 8C, 8D, 8E)

All runs executed with Lighthouse `13.9.1`. Stage 8C & 8E targeted live Cloudflare Quick Tunnel URLs on Realme GT Neo 3; Stage 8D targeted the local compiled production stack (`http://127.0.0.1:3100`) with standard compressed PNG test assets and no Quick Tunnel `X-Robots-Tag: none`.

| Profile & Route          | Stage 8C Live (`P/A/BP/SEO`) | Stage 8D Local (`P/A/BP/SEO`) | Stage 8E Live (`P/A/BP/SEO`) | Stage 8E CWV (`FCP / LCP / TBT / CLS`) | Key Delta / Explanation                            |
| ------------------------ | ---------------------------- | ----------------------------- | ---------------------------- | -------------------------------------- | -------------------------------------------------- |
| Desktop `/`              | `100 / 100 / 96 / 66`        | `100 / 100 / 100 / 100`       | `100 / 100 / 100 / 66`       | `0.4 s / 0.4 s / 0 ms / 0`             | `BP 96->100` (`BUG-006`); SEO `100` w/o `LIM-003`  |
| Mobile `/`               | `100 / 100 / 96 / 66`        | `100 / 100 / 100 / 100`       | `100 / 100 / 100 / 66`       | `1.0 s / 1.0 s / 40 ms / 0`            | `BP 96->100` (`BUG-006`); SEO `100` w/o `LIM-003`  |
| Desktop `/projects`      | `78 / 100 / 96 / 69`         | `100 / 100 / 100 / 100`       | `78 / 100 / 100 / 69`        | `0.4 s / 4.8 s / 0 ms / 0`             | `unsized=1`, `BP=100`; LCP = 5.4 MB test photo     |
| Mobile `/projects`       | `75 / 100 / 96 / 69`         | `100 / 100 / 100 / 100`       | `75 / 100 / 100 / 69`        | `0.9 s / 28.1 s / 60 ms / 0`           | Local Mobile LCP `0.9 s`; live = 5.4 MB photo      |
| Desktop `/projects/test` | `77 / 100 / 96 / 69`         | _N/A (dynamic slug)_          | `78 / 100 / 100 / 69`        | `0.4 s / 4.7 s / 0 ms / 0`             | `unsized=1`, `BP=100`; LCP = 5.4 MB test photo     |
| Mobile `/projects/test`  | `75 / 100 / 96 / 69`         | _N/A (dynamic slug)_          | `75 / 100 / 100 / 69`        | `0.9 s / 28.0 s / 70 ms / 0`           | `unsized=1`, `BP=100`; LCP = 5.4 MB test photo     |
| Desktop `/cv`            | `89 / 100 / 96 / 54`         | `96 / 100 / 100 / 100`        | `96 / 100 / 100 / 66`        | `0.4 s / 0.4 s / 0 ms / 0.124*`        | `P 89->96`, `BP 96->100`, `SEO 54->66` (`100`loc)  |
| Mobile `/cv`             | `93 / 100 / 96 / 54`         | `100 / 100 / 100 / 100`       | `100 / 100 / 100 / 66`       | `0.9 s / 0.9 s / 50 ms / 0.039`        | `P 93->100`, `BP 96->100`, `SEO 54->66` (`100`loc) |
| Desktop `/contact`       | `100 / 100 / 96 / 66`        | `100 / 100 / 100 / 100`       | `100 / 100 / 100 / 66`       | `0.4 s / 0.4 s / 0 ms / 0`             | `BP 96->100` (`BUG-006`); SEO `100` w/o `LIM-003`  |
| Mobile `/contact`        | `100 / 100 / 96 / 66`        | `100 / 100 / 100 / 100`       | `100 / 100 / 100 / 66`       | `1.0 s / 1.0 s / 20 ms / 0`            | `BP 96->100` (`BUG-006`); SEO `100` w/o `LIM-003`  |

\* `cumulativeLayoutShiftMainFrame = 0.000` across **all `10/10` live runs** and **all `8/8` local runs**. Desktop `/cv` total CLS (`0.124` live / `0.121` local) originates strictly inside Chromium's built-in PDF viewer `<iframe>` plugin.

---

## 7. Defect Lifecycle Summary (`BUG-001`–`BUG-010`)

Full reproduction details live in [docs/BUGS.md](BUGS.md). Summary aligned with `QA_Cycle_002_Phase8_Final_SignOff.xlsx` (`STR` sheet):

| Severity     | Total Logged | Fixed / Closed | Deferred | Still Open | IDs                                                                         |
| ------------ | -----------: | -------------: | -------: | ---------: | --------------------------------------------------------------------------- |
| **Critical** |            0 |              0 |        0 |          0 | —                                                                           |
| **High**     |            2 |              2 |        0 |          0 | `BUG-001`, `BUG-002`                                                        |
| **Medium**   |            7 |              7 |        0 |          0 | `BUG-003`, `BUG-004`, `BUG-005`, `BUG-006`, `BUG-007`, `BUG-008`, `BUG-009` |
| **Low**      |            1 |              1 |        0 |          0 | `BUG-010`                                                                   |
| **Total**    |       **10** |         **10** |    **0** |      **0** | All 10 resolved & verified live (`ENV-001`–`ENV-003` also closed)           |

---

## 8. Non-Application Environment Limitations

| ID        | Limitation                                                                  | Impact & Mitigation                                                                                                                               |
| --------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `LIM-001` | Android 14 Phantom Process Killer on Realme UI (`max_phantom_processes=32`) | Documented official Developer Options toggle in `docs/DEPLOYMENT.md`.                                                                             |
| `LIM-002` | Host Chrome Remote Debugging unavailable (`DevToolsActivePort` absent)      | Agentic Browsing executed cleanly via Playwright Chromium `ariaSnapshot` exploratory walkthrough.                                                 |
| `LIM-003` | Cloudflare Quick Tunnel injects `X-Robots-Tag: none` & managed `robots.txt` | Caps live SEO at `66–69`; local compiled SEO verified `100 / 100`. Resolved by custom domain / Named Tunnel (Backlog v1.1 #1).                    |
| `LIM-004` | Stage 8C ARTEMIS locked screen + Stage 8E Flash 20 req/day Gemini cap       | **Resolved:** phone unlocked in Stage 8E; ARTEMIS Pro covered flows 1–4 and ADB/UIAutomator2 completed flows 5–7 with `12` inspected screenshots. |

---

## 9. Release Readiness & Next Steps

- **Phase 8 Decision:** **`CONDITIONAL GO`** — All application code, automated test suites (`169/169`), security boundaries, live deployment health checks, 5 graded QA categories, and real-device mobile QA pass with **`0` open bugs**.
- **Remaining Course-Submission Items (Phases 9–10):**
  1. **Phase 9 (`T9.1`–`T9.2`):** Optionally replace the `5.4 MB` uncompressed test photo with compressed portfolio project screenshots, verify live stability, capture final annotated screenshots, and record the demonstration video walkthrough.
  2. **Phase 10 (`T10.1`–`T10.3`):** Triage the `4` moderate `npm` advisories, finalize `README.md` local installation/run guide, verify fresh-clone local execution, insert shareable conversation links into `docs/AI_PROCESS.md`, tag the release, and push final submission.
