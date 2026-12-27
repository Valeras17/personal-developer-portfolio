# Defect & Bug Tracker (`BUGS.md`)

> **Last Updated:** 2026-12-28  
> **Related Trackers:** [TASKS.md](./TASKS.md) · [FEATURES.md](./FEATURES.md)

This file tracks verified software defects, regressions, and environment/integration bugs discovered in `personal-developer-portfolio`. Only real, observed defects are recorded here — never invent placeholder bugs, and do not record deliberate architectural boundaries as defects.

---

## Recording Conventions

- **Bug ID Format:** `BUG-001`, `BUG-002`, ... (sequential, never reused).
- **Priority / Severity:**
  - `Critical` — Data loss, security/secret leak, broken production boot, or corrupted migrations.
  - `High` — Core v1 feature broken, incorrect access control (`Draft` leakage, `allowDownload` bypass, auth/rate-limit bypass), or failing CI/tests.
  - `Medium` — Degraded UX, layout/accessibility issue, or non-critical workflow defect with workaround.
  - `Low` — Minor visual polish, copy defect, or low-impact edge case.
- **Status Values:** `Open` · `Investigating` · `In Progress` · `Fixed` · `Closed (Won't Fix / Not a Bug)`.
- **Required Fields per Entry:** Bug ID, Description, Reproduction Steps (when known), Expected vs. Actual Behavior, Priority/Severity, Status, and Related Task / Fix / Commit.

---

## Active / Open Bugs

*No open bugs are currently recorded.*

*(All automated checks through Task 4 & Task 5 Phase A — `npx drizzle-kit check`, `npm run typecheck`, `npm run build`, `6/6` Vitest suites / `33/33` tests, link validation, and isolated `npm ci --omit=dev` production verification — are passing.)*

---

## Resolved Bugs

### BUG-001 — Sensitive URL query/fragment/userinfo values and Drizzle SQL params leaked in logs
- **Priority / Severity:** `High`
- **Status:** `Fixed`
- **Related Task / Feature:** `Task 4` / `Task 5 Phase A` (`F-CORE-02`, `F-AUTH-03`)
- **Description:** Fastify's Pino `req` serializer in [src/server/logging/logger.ts](../../src/server/logging/logger.ts) serialized raw `request.url` verbatim (exposing `?refreshToken=...`, `;`-separated params, `#fragments`, and absolute-form userinfo), and Pino's default `stdSerializers.err` serialized `DrizzleQueryError` `params`/`query` dumps (which could include Argon2id `password_hash` or SHA-256 `token_hash` values on DB failure).
- **Reproduction Steps:**
  1. Send `POST /api/auth/refresh?refreshToken=<sample_token>` or trigger a failing Drizzle query carrying a password/token hash parameter.
  2. Inspect Pino log entries or CLI `stderr`.
- **Expected Behavior:** Sensitive query/fragment/userinfo URL components and Drizzle SQL bound parameters are redacted/stripped before writing to logs or CLI `stderr`.
- **Actual Behavior:** Raw `refreshToken` values appeared in `req.url`, and `DrizzleQueryError` messages/params included bound values.
- **Root Cause & Fix:** Added `sanitizeUrlForLogging()`, `sanitizeErrorForLogging()`, and `sanitizeErrorMessage()` in [src/server/logging/logger.ts](../../src/server/logging/logger.ts) and wired them into Pino's `req`/`err` serializers and [src/server/cli/bootstrap-owner.ts](../../src/server/cli/bootstrap-owner.ts).
- **Verification & Commit:** Verified in [tests/logger.test.ts](../../tests/logger.test.ts) and [tests/auth.integration.test.ts](../../tests/auth.integration.test.ts) (`33/33` tests passing); committed and pushed in `6e49f23`.

---

## Entry Template (For Future Real Defects)

```markdown
### BUG-XXX — <Concise defect title>
- **Priority / Severity:** `High`
- **Status:** `Open`
- **Related Task / Feature:** `Task X` / `F-XXX-XX`
- **Description:** Concise summary of the defect and affected component(s).
- **Reproduction Steps:**
  1. Step 1
  2. Step 2
- **Expected Behavior:** What should happen according to `PROJECT_SPEC.md` or tests.
- **Actual Behavior:** Observed erroneous behavior (with sanitized error message/logs — never paste secrets).
- **Root Cause & Fix:** *(Fill when investigated/fixed.)*
- **Verification & Commit:** *(Test added/updated, verification output, fixing commit hash.)*
```
