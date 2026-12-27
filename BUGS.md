# Defect & Bug Tracker (`BUGS.md`)

> **Last Updated:** 2026-12-27  
> **Related Trackers:** [TASKS.md](./TASKS.md) · [FEATURES.md](./FEATURES.md)

This file tracks verified software defects, regressions, and environment/integration bugs discovered in `personal-developer-portfolio`. Only real, observed defects are recorded here — never invent placeholder bugs, and do not record deliberate architectural boundaries or accepted constraints as defects.

---

## Recording Conventions

- **Bug ID Format:** `BUG-001`, `BUG-002`, ... (sequential, never reused).
- **Priority / Severity:**
  - `Critical` — Data loss, security/secret leak, broken production boot, or corrupted migrations.
  - `High` — Core v1 feature broken, incorrect access control (`Draft` leakage or `allowDownload` bypass), or failing CI/tests.
  - `Medium` — Degraded UX, layout/accessibility issue, or non-critical workflow defect with workaround.
  - `Low` — Minor visual polish, copy defect, or low-impact edge case.
- **Status Values:** `Open` · `Investigating` · `In Progress` · `Fixed` · `Closed (Won't Fix / Not a Bug)`.
- **Required Fields per Entry:** Bug ID, Description, Reproduction Steps (when known), Expected vs. Actual Behavior, Priority/Severity, Status, and Related Task / Fix / Commit.

---

## Active / Open Bugs

*No open bugs are currently recorded.*

*(All automated checks through Task 3 — `npm run typecheck`, `npm run build`, `4/4` Vitest suites / `13/13` tests, `npx drizzle-kit check`, link validation, and Task 2's isolated `npm ci --omit=dev` production verification — are passing.)*

---

## Resolved Bugs

*No resolved bugs have been recorded yet.*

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
