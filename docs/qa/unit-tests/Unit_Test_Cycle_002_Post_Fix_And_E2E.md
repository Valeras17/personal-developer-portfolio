# Unit & Integration Test Cycle 002 — Post-Fix & Playwright E2E

## 1. Execution Metadata

| Field                     | Value                                                                                        |
| ------------------------- | -------------------------------------------------------------------------------------------- |
| **Cycle ID**              | `Unit_Test_Cycle_002`                                                                        |
| **Linked QA Workbook**    | `docs/qa/reports/QA_Cycle_001_Functional_And_E2E.xlsx`                                       |
| **Scope**                 | Phase 8 (`T8.1`) Post-Fix regression (`BUG-002`–`BUG-005`) + Full-Stack Playwright E2E suite |
| **Date (Local / UTC)**    | `2027-01-01` (`20:52` local / `18:52 UTC`)                                                   |
| **Git Branch / Base SHA** | `main` @ `732c279` + Stage 8A/8B uncommitted fixes (committed at end of Stage 8B)            |
| **Host Environment**      | Windows 10 Pro (x64), Node `v24.22.1`, npm `11.19.1`, Vitest `4.1.12`, Playwright `1.66.1`   |
| **Test Database**         | Docker `postgres:18-alpine` (`portfolio_postgres_dev`), `127.0.0.1:5435/portfolio_test`      |
| **Dev DB Isolation**      | Verified — both API integration tests and E2E harness target strictly `portfolio_test`       |
| **E2E Media Isolation**   | Verified — isolated temporary `.local-data/e2e-media` directory (never touches real media)   |
| **Optional Live Atlas**   | `TEST_MONGODB_URI` unset in this local run (1 optional live-Atlas connectivity test skipped) |

---

## 2. Commands Executed

```powershell
# Production build (required before standalone Playwright E2E)
npm run build

# Full-stack Playwright E2E (compiled Express API + Next.js 16 standalone + proxy + portfolio_test)
npm run test:e2e

# Shared, Web, and API unit + live PostgreSQL 18 integration suites
npm run test --workspace=@portfolio/shared
npm run test --workspace=@portfolio/web
$env:TEST_DATABASE_URL = "postgresql://<docker_dev_user>:<redacted>@127.0.0.1:5435/portfolio_test"
npm run test --workspace=@portfolio/api
Remove-Item Env:TEST_DATABASE_URL

# Android deployment package hygiene check
.\scripts\deployment\deploy-to-phone.ps1 -PackageOnly -SkipBuild
```

---

## 3. Aggregate Summary

| Workspace / Layer                         | Test Files |  Passed | Failed | Skipped |   Total |   Duration | Exit Code |
| ----------------------------------------- | ---------: | ------: | -----: | ------: | ------: | ---------: | --------: |
| `packages/shared` (`@portfolio/shared`)   |          1 |       5 |      0 |       0 |       5 |      0.43s |       `0` |
| `apps/web` (`@portfolio/web`)             |         21 |      85 |      0 |       0 |      85 |      3.52s |       `0` |
| `apps/api` (`@portfolio/api` — unit + PG) |         17 |      70 |      0 |       1 |      71 |     18.95s |       `0` |
| `e2e` (Playwright Chromium, full-stack)   |          1 |       5 |      0 |       0 |       5 |     15.30s |       `0` |
| **Total (Automated Suites)**              |     **40** | **165** |  **0** |   **1** | **166** | **38.20s** |   **`0`** |

- **Pass Rate (executed automated tests):** `165 / 165` (`100.0%`).
- **Pass Rate (all defined automated tests incl. optional skipped):** `165 / 166` (`99.4%`).
- **Delta vs `Unit_Test_Cycle_001` (`156/157`):** `+4` new regression tests (`BUG-002` +1, `BUG-003` +1, `BUG-005` +2; `BUG-004` updated `cv.test.tsx`) and `+5` new Playwright E2E tests = `+9` executed tests, `0` regressions.

---

## 4. Per-Suite Breakdown

### 4.1 `packages/shared` (1 file — 5 passed)

| Test File           | Passed | Failed | Skipped | Duration |
| ------------------- | -----: | -----: | ------: | -------: |
| `src/index.test.ts` |      5 |      0 |       0 |     14ms |

### 4.2 `apps/web` (21 files — 85 passed)

| Test File                                           | Passed | Failed | Skipped | Duration | Change vs Cycle 001        |
| --------------------------------------------------- | -----: | -----: | ------: | -------: | -------------------------- |
| `src/lib/site-config.test.ts`                       |      4 |      0 |       0 |     24ms | `+1` (`BUG-005` runtime)   |
| `src/lib/seo-and-jsonld.test.tsx`                   |      4 |      0 |       0 |     46ms | —                          |
| `src/lib/public-api.test.ts`                        |      5 |      0 |       0 |     16ms | —                          |
| `src/lib/admin-api-client.test.ts`                  |      6 |      0 |       0 |     22ms | —                          |
| `src/app/seo-routes.test.ts`                        |      4 |      0 |       0 |     25ms | `+1` (`BUG-005` root meta) |
| `src/components/public/public-components.test.tsx`  |      4 |      0 |       0 |    106ms | —                          |
| `src/components/layout/layout.test.tsx`             |      9 |      0 |       0 |    207ms | —                          |
| `src/app/(public)/pages.test.tsx`                   |      5 |      0 |       0 |    167ms | —                          |
| `src/app/(public)/cv/cv.test.tsx`                   |      3 |      0 |       0 |    134ms | Updated (`BUG-004` links)  |
| `src/app/(public)/projects/projects.test.tsx`       |      4 |      0 |       0 |    242ms | —                          |
| `src/components/admin/AdminWorkspaceShell.test.tsx` |      5 |      0 |       0 |    235ms | —                          |
| `src/app/admin/admin-pages.test.tsx`                |      6 |      0 |       0 |    122ms | —                          |
| `src/components/admin/AdminDashboardView.test.tsx`  |      4 |      0 |       0 |    318ms | —                          |
| `src/app/(public)/contact/contact.test.tsx`         |      4 |      0 |       0 |    282ms | —                          |
| `src/components/admin/AdminMessagesView.test.tsx`   |      2 |      0 |       0 |    318ms | —                          |
| `src/components/admin/AdminLoginForm.test.tsx`      |      5 |      0 |       0 |    426ms | —                          |
| `src/components/admin/AdminMediaView.test.tsx`      |      2 |      0 |       0 |    413ms | —                          |
| `src/components/admin/AdminSkillsCvView.test.tsx`   |      2 |      0 |       0 |    381ms | —                          |
| `src/components/admin/AdminCloudDemoView.test.tsx`  |      2 |      0 |       0 |    425ms | —                          |
| `src/components/admin/AdminProfileSeoView.test.tsx` |      3 |      0 |       0 |    512ms | —                          |
| `src/components/admin/AdminProjectsView.test.tsx`   |      2 |      0 |       0 |    531ms | —                          |

### 4.3 `apps/api` — Unit & Live PostgreSQL 18 Integration (17 files — 70 passed, 1 skipped)

| Test File                                               | Layer        | Passed | Failed | Skipped | Duration | Change vs Cycle 001         |
| ------------------------------------------------------- | ------------ | -----: | -----: | ------: | -------: | --------------------------- |
| `src/modules/auth/owner-two-factor-reset.test.ts`       | Unit / CLI   |      3 |      0 |       0 |   1843ms | —                           |
| `src/modules/auth/auth-bootstrap.integration.test.ts`   | Live PG 18   |      7 |      0 |       0 |   1450ms | —                           |
| `src/modules/auth/auth.integration.test.ts`             | Live PG 18   |      7 |      0 |       0 |    762ms | —                           |
| `src/modules/media/media.integration.test.ts`           | Live PG 18   |      4 |      0 |       0 |    956ms | —                           |
| `src/modules/content/content.integration.test.ts`       | Live PG 18   |      4 |      0 |       0 |    834ms | `+1` (`BUG-003` kind guard) |
| `src/modules/projects/projects.integration.test.ts`     | Live PG 18   |      3 |      0 |       0 |    600ms | `+1` (`BUG-002` cleanup)    |
| `src/modules/contact/contact.integration.test.ts`       | Live PG 18   |      3 |      0 |       0 |    392ms | —                           |
| `src/modules/cloud-demo/cloud-demo.integration.test.ts` | Live PG 18\* |      3 |      0 |       1 |    371ms | —                           |
| `src/db/schema.integration.test.ts`                     | Live PG 18   |      4 |      0 |       0 |    234ms | —                           |
| `src/modules/auth/password.service.test.ts`             | Unit         |      6 |      0 |       0 |    136ms | —                           |
| `src/modules/media/media-primitives.test.ts`            | Unit         |      5 |      0 |       0 |     28ms | —                           |
| `src/modules/auth/session-csrf-config.test.ts`          | Unit         |      5 |      0 |       0 |     30ms | —                           |
| `src/app.test.ts`                                       | Unit / HTTP  |      2 |      0 |       0 |     23ms | —                           |
| `src/modules/auth/totp-and-cipher.service.test.ts`      | Unit         |      5 |      0 |       0 |     11ms | —                           |
| `src/infra/mongodb.service.test.ts`                     | Unit         |      4 |      0 |       0 |      9ms | —                           |
| `src/modules/auth/recovery-codes.service.test.ts`       | Unit         |      2 |      0 |       0 |      6ms | —                           |
| `src/db/schema.test.ts`                                 | Unit         |      3 |      0 |       0 |      4ms | —                           |

\* `describeLiveAtlas` skipped cleanly because `TEST_MONGODB_URI` is intentionally unset in local automated runs.

### 4.4 `e2e/portfolio.e2e.spec.ts` — Playwright Chromium Full-Stack E2E (1 file — 5 passed)

Harness (`e2e/support/start-e2e-stack.mjs`) resets `portfolio_test`, applies Drizzle SQL migrations, bootstraps a fresh ephemeral Owner account with TOTP 2FA, spawns compiled `apps/api/dist/server.js` (`:4100`) and Next.js 16 standalone (`:3101`), and exposes a single-origin streaming reverse proxy on `http://127.0.0.1:3100`.

| #   | Test Name                                                                                   | Status | Duration | Verified Flows                                                                                                                                                                  |
| --- | ------------------------------------------------------------------------------------------- | ------ | -------: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `Auth boundary, 2-step TOTP login, logout, and single-use recovery code`                    | Pass   |     1.2s | `/admin` redirect, invalid creds error, real TOTP login, sign out, single-use recovery code login, reuse rejection                                                              |
| 2   | `Admin CRUD: Profile, SEO, Skills, CV, Projects, Media uploads, Orphan cleanup, Cloud Demo` | Pass   |     2.2s | Profile/SEO save, Skills add/delete, CV PDF upload, draft `404` isolation, PNG/MP4/PDF upload, orphan file cleanup on delete (`BUG-002`), Atlas disabled status                 |
| 3   | `Public pages, filter, lightbox, 404, /cv download, HTTP 206 video Range, sitemap & robots` | Pass   |    632ms | `/`, `/about`, `/skills`, `/projects` filter+reset, lightbox Escape, `404` slug, HTTP `206` Range (`bytes=0-255`), `/cv` Download PDF attachment, `/sitemap.xml`, `/robots.txt` |
| 4   | `Contact form validation, submission, and /admin/messages triage`                           | Pass   |    854ms | Inline validation errors, valid submit, inbox read, mark as read, confirmed delete                                                                                              |
| 5   | `Desktop (1440x900) and Mobile (390x844) responsive checks & screenshots`                   | Pass   |     6.6s | Zero horizontal overflow across 5 routes at both viewports, mobile drawer `aria-expanded` + `Escape` focus restore, 10 full-page PNG screenshots                                |

Captured local screenshots (gitignored under `.local-data/qa-screenshots/stage-8b/`):
`desktop-{home,projects,project-detail,cv,contact}.png` and `mobile-{home,projects,project-detail,cv,contact}.png`.

---

## 5. Android Deploy Bundle Verification & Remaining Stage 8C Work

- `scripts/deployment/deploy-to-phone.ps1 -PackageOnly -SkipBuild` exited `0`: `1719` pure-JS/static files (`3.59 MB` GNU tar archive), `0` native binaries, `0` secrets, **`0` Playwright/Chromium entries** in the production bundle. Staging folder cleaned up after verification.
- **Not Run (Scheduled for Stage 8C):**
  - `T8.2` Lighthouse / Chrome DevTools audits (Performance, Accessibility, Best Practices, SEO).
  - `T8.3` Agentic Browsing QA and ARTEMIS real-device mobile verification on Realme GT Neo 3.
  - Production redeploy of Stage 8B fixes (`BUG-002`–`BUG-005` + `portfolio.sh`) to Realme GT Neo 3 and live public Quick Tunnel re-verification.
