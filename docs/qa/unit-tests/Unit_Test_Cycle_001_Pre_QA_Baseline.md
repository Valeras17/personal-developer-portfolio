# Unit & Integration Test Cycle 001 — Pre-QA Baseline

## 1. Execution Metadata

| Field                   | Value                                                                                      |
| ----------------------- | ------------------------------------------------------------------------------------------ |
| **Cycle ID**            | `Unit_Test_Cycle_001`                                                                      |
| **Scope**               | Phase 8 (`T8.1`) Pre-QA Baseline — all existing unit, component, and live PG 18 suites     |
| **Date (Local / UTC)**  | `2027-01-01` (`20:33` local / `18:33 UTC`)                                                 |
| **Git Branch / HEAD**   | `main` @ `732c279` (`feat(deploy): complete Phase 7 production deployment and public QA`)  |
| **Host Environment**    | Windows 10 Pro (x64), Node `v24.22.1`, npm `11.19.1`, Vitest `4.1.12`                      |
| **Test Database**       | Docker `postgres:18-alpine` (`portfolio_postgres_dev`), `127.0.0.1:5435/portfolio_test`    |
| **Dev DB Isolation**    | Verified — `TEST_DATABASE_URL` targeted dedicated `portfolio_test` (never `portfolio_dev`) |
| **Optional Live Atlas** | `TEST_MONGODB_URI` not set during this baseline run (1 optional live-Atlas test skipped)   |

---

## 2. Commands Executed

```powershell
# Shared unit tests
npm run test --workspace=@portfolio/shared

# Web unit & React Testing Library component tests
npm run test --workspace=@portfolio/web

# API unit + live PostgreSQL 18 integration tests (against dedicated portfolio_test DB)
$env:TEST_DATABASE_URL = "postgresql://<docker_dev_user>:<redacted>@127.0.0.1:5435/portfolio_test"
npm run test --workspace=@portfolio/api
Remove-Item Env:TEST_DATABASE_URL
```

Static gates also executed in Stage 8A:

```powershell
npm run typecheck
npm run lint
npm run format:check
```

---

## 3. Aggregate Summary

| Workspace / Layer                         | Test Files |  Passed | Failed | Skipped |   Total |   Duration | Exit Code |
| ----------------------------------------- | ---------: | ------: | -----: | ------: | ------: | ---------: | --------: |
| `packages/shared` (`@portfolio/shared`)   |          1 |       5 |      0 |       0 |       5 |      1.46s |       `0` |
| `apps/web` (`@portfolio/web`)             |         21 |      83 |      0 |       0 |      83 |     18.19s |       `0` |
| `apps/api` (`@portfolio/api` — unit + PG) |         17 |      68 |      0 |       1 |      69 |     24.13s |       `0` |
| **Total**                                 |     **39** | **156** |  **0** |   **1** | **157** | **43.78s** |   **`0`** |

- **Pass Rate (executed tests):** `156 / 156` (`100.0%`).
- **Pass Rate (all defined tests including optional skipped):** `156 / 157` (`99.4%`).

---

## 4. Per-Suite Breakdown

### 4.1 `packages/shared` (1 file — 5 passed)

| Test File           | Passed | Failed | Skipped | Duration |
| ------------------- | -----: | -----: | ------: | -------: |
| `src/index.test.ts` |      5 |      0 |       0 |     10ms |

### 4.2 `apps/web` (21 files — 83 passed)

| Test File                                           | Passed | Failed | Skipped | Duration |
| --------------------------------------------------- | -----: | -----: | ------: | -------: |
| `src/lib/site-config.test.ts`                       |      3 |      0 |       0 |      4ms |
| `src/lib/seo-and-jsonld.test.tsx`                   |      4 |      0 |       0 |     44ms |
| `src/lib/public-api.test.ts`                        |      5 |      0 |       0 |     11ms |
| `src/lib/admin-api-client.test.ts`                  |      6 |      0 |       0 |     15ms |
| `src/app/seo-routes.test.ts`                        |      3 |      0 |       0 |      6ms |
| `src/components/admin/AdminLoginForm.test.tsx`      |      5 |      0 |       0 |    386ms |
| `src/components/admin/AdminWorkspaceShell.test.tsx` |      5 |      0 |       0 |    271ms |
| `src/components/layout/layout.test.tsx`             |      9 |      0 |       0 |    265ms |
| `src/app/admin/admin-pages.test.tsx`                |      6 |      0 |       0 |    133ms |
| `src/components/admin/AdminMessagesView.test.tsx`   |      2 |      0 |       0 |    350ms |
| `src/components/admin/AdminDashboardView.test.tsx`  |      4 |      0 |       0 |    356ms |
| `src/components/admin/AdminSkillsCvView.test.tsx`   |      2 |      0 |       0 |    369ms |
| `src/components/admin/AdminMediaView.test.tsx`      |      2 |      0 |       0 |    419ms |
| `src/components/admin/AdminCloudDemoView.test.tsx`  |      2 |      0 |       0 |    436ms |
| `src/components/admin/AdminProfileSeoView.test.tsx` |      3 |      0 |       0 |    477ms |
| `src/app/(public)/projects/projects.test.tsx`       |      4 |      0 |       0 |    175ms |
| `src/components/admin/AdminProjectsView.test.tsx`   |      2 |      0 |       0 |    540ms |
| `src/components/public/public-components.test.tsx`  |      4 |      0 |       0 |     72ms |
| `src/app/(public)/cv/cv.test.tsx`                   |      3 |      0 |       0 |     79ms |
| `src/app/(public)/pages.test.tsx`                   |      5 |      0 |       0 |    128ms |
| `src/app/(public)/contact/contact.test.tsx`         |      4 |      0 |       0 |    182ms |

### 4.3 `apps/api` — Unit & Live PostgreSQL 18 Integration (17 files — 68 passed, 1 skipped)

| Test File                                               | Layer        | Passed | Failed | Skipped | Duration |
| ------------------------------------------------------- | ------------ | -----: | -----: | ------: | -------: |
| `src/modules/auth/owner-two-factor-reset.test.ts`       | Unit / CLI   |      3 |      0 |       0 |   4686ms |
| `src/modules/auth/password.service.test.ts`             | Unit         |      6 |      0 |       0 |    136ms |
| `src/modules/media/media-primitives.test.ts`            | Unit         |      5 |      0 |       0 |     42ms |
| `src/modules/auth/session-csrf-config.test.ts`          | Unit         |      5 |      0 |       0 |     30ms |
| `src/app.test.ts`                                       | Unit / HTTP  |      2 |      0 |       0 |     23ms |
| `src/modules/auth/totp-and-cipher.service.test.ts`      | Unit         |      5 |      0 |       0 |     11ms |
| `src/infra/mongodb.service.test.ts`                     | Unit         |      4 |      0 |       0 |      9ms |
| `src/modules/auth/recovery-codes.service.test.ts`       | Unit         |      2 |      0 |       0 |      6ms |
| `src/db/schema.test.ts`                                 | Unit         |      3 |      0 |       0 |      4ms |
| `src/db/schema.integration.test.ts`                     | Live PG 18   |      4 |      0 |       0 |    295ms |
| `src/modules/auth/auth-bootstrap.integration.test.ts`   | Live PG 18   |      7 |      0 |       0 |   1392ms |
| `src/modules/auth/auth.integration.test.ts`             | Live PG 18   |      7 |      0 |       0 |    880ms |
| `src/modules/contact/contact.integration.test.ts`       | Live PG 18   |      3 |      0 |       0 |    385ms |
| `src/modules/content/content.integration.test.ts`       | Live PG 18   |      3 |      0 |       0 |    548ms |
| `src/modules/cloud-demo/cloud-demo.integration.test.ts` | Live PG 18\* |      3 |      0 |       1 |    374ms |
| `src/modules/media/media.integration.test.ts`           | Live PG 18   |      4 |      0 |       0 |    802ms |
| `src/modules/projects/projects.integration.test.ts`     | Live PG 18   |      2 |      0 |       0 |    509ms |

\* In `src/modules/cloud-demo/cloud-demo.integration.test.ts`, 3 Supertest + live PostgreSQL 18 auth/CSRF + in-memory MongoDB driver double tests passed (`disabled`, full CRUD, outage/recovery fallback), while 1 optional live MongoDB Atlas connectivity test (`describeLiveAtlas`) was skipped because `TEST_MONGODB_URI` was intentionally unset.

---

## 5. Static Gates & Baseline Observations

1. **Typecheck & Lint:** `npm run typecheck` (`0`) and `npm run lint` (`0`) pass across all 3 workspaces.
2. **Prettier:** All tracked repository files and new `docs/qa/` Markdown artifacts pass Prettier (`0` issues). The temporary untracked `PROJECT_HANDOFF.md` file in the repository root was intentionally left untouched per Stage 8A instructions; running repo-wide `npm run format:check` flags only `PROJECT_HANDOFF.md` until that temporary handoff file is removed or formatted.
3. **Skipped Test Note:** The 1 skipped test (`describeLiveAtlas` in `cloud-demo.integration.test.ts`) is optional and requires `TEST_MONGODB_URI`. Note also that its current test body verifies `mongoService.getStatus()` (`connected`) rather than a full create/read/delete round-trip (live Atlas CRUD was verified manually on Realme GT Neo 3 during `T7.4`).
4. **Deferred to Stage 8B (Not Modified in Stage 8A):**
   - Installing `@playwright/test` and authoring the full Playwright E2E test suite (`T8.1`).
   - Fixing code defects identified during the pre-Phase-8 technical audit (such as orphaned disk files on `ProjectsService.deleteProject`, server-side `media_assets.kind` validation in `ContentService`, and `PUBLIC_SITE_URL` / mobile `/cv` handling) and recording them in `docs/BUGS.md`.
   - Generating `docs/qa/reports/QA_Cycle_001_*.xlsx` from `docs/qa/templates/03_STP_STR_Release_Template.xlsx`.
