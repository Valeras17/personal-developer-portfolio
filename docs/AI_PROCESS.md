# AI-Assisted Development Process Record

This document records the AI tools, specialized Skills, documentation lookups, architectural decisions, and shareable conversation links used to specify, architect, build, and verify the Personal Developer Portfolio project.

---

## 1. AI Tools & Integrations Used

| Tool / Platform                  | Role in Project                                                                                                                                                                             |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Google Antigravity**           | Primary AI development environment, orchestration, code authoring, and verification.                                                                                                        |
| **Gemini**                       | Primary AI model for specification, architecture, implementation, and QA orchestration.                                                                                                     |
| **Context7 MCP**                 | Live version-accurate library and framework documentation lookups (`resolve-library-id` + `query-docs`) for Next.js 16, Drizzle ORM, Cloudflare Tunnels, Express 5, and other dependencies. |
| **ARTEMIS MCP**                  | Real-device Android (Realme GT Neo 3) diagnostics, UI inspection, and mobile QA verification.                                                                                               |
| **Chrome DevTools / Playwright** | Automated E2E testing and Lighthouse / Performance / Accessibility / SEO auditing (Phase 8).                                                                                                |

---

## 2. Shareable Conversation Links (For Final Course Submission)

- **AI-Assisted Specification & Architecture Conversation:** _[To be inserted before final submission]_
- **AI-Assisted Implementation & QA Conversation:** _[To be inserted before final submission]_

---

## 3. Skills Discovery & Selection Log (Skills-First Policy)

All candidate Skills were audited directly from their official GitHub repositories (verifying repository ownership, commit recency, license, and inspecting actual `SKILL.md` contents) rather than installing unverified third-party entries, specifically mitigating supply-chain risks such as the 2026 `skills.sh` "LeaderboardCoup" campaign.

| Skill                              | Verified Source                          | Phases Used               | Security / Audit Note                                                    | Decision                                                                                    |
| ---------------------------------- | ---------------------------------------- | ------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| `frontend-design`                  | `anthropics/skills`                      | Phase 2, Phase 5          | Pure Markdown guidance, no scripts.                                      | **Selected** — guided two-pass design direction and anti-cliché critique.                   |
| `gemini-frontend-design`           | Built-in `demolab` plugin                | Phase 2, Phase 5          | Official built-in plugin skill.                                          | **Selected** — enforced 3-size typography discipline, hero structure, and visual checklist. |
| `web-design-guidelines`            | `vercel-labs/agent-skills`               | Phase 2, Phase 5, Phase 8 | Pinned SHA rules reference for UI/a11y auditing.                         | **Selected** — accessibility & interface guideline verification.                            |
| `vercel-react-best-practices`      | `vercel-labs/agent-skills`               | Phase 5, Phase 6          | Pure Markdown React 19 / Next.js performance guidance.                   | **Selected** — Server Component boundaries and bundle hygiene.                              |
| `supabase-postgres-best-practices` | `supabase/agent-skills` (MIT)            | Phase 4                   | Pure Markdown PostgreSQL indexing/schema guidance ("Postgres anywhere"). | **Selected** — schema & query optimization.                                                 |
| `mongodb-connection`               | `mongodb/agent-skills` (Apache-2.0)      | Phase 4                   | Official MongoDB driver pooling/timeout guidance.                        | **Selected** — isolated Atlas client resilience and timeouts.                               |
| `agent-browser`                    | `vercel-labs/agent-browser` (Apache-2.0) | Phase 8                   | Official Vercel Labs CLI for AI-agent browsing.                          | **Shortlisted** for Phase 8 Agentic Browsing QA.                                            |
| `context7-mcp`                     | Built-in `context7` plugin               | All phases                | Official live documentation lookup workflow.                             | **Active** throughout development.                                                          |

---

## 4. Context7 Documentation Verification Log

| Date       | Library ID                               | Query Focus                                                                                                                                        | Decision Informed                                                                                                                                                                                                           |
| ---------- | ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-28 | `/vercel/next.js`                        | Next.js 16 `output: 'standalone'` self-hosting, `server.js` `PORT`/`HOSTNAME`, `sharp` requirement, `images.unoptimized`                           | Build Next.js standalone on Windows; deploy JS output + `public` + `.next/static` to Android ARM64 without copying Windows `node_modules`.                                                                                  |
| 2026-12-28 | `/drizzle-team/drizzle-orm-docs`         | `drizzle-orm/node-postgres` + programmatic `migrate()`                                                                                             | Versioned SQL migrations generated on Windows (`drizzle-kit generate`) and applied programmatically on startup or via CLI on Android without native binaries.                                                               |
| 2026-12-28 | `/cloudflare/cloudflare-docs`            | Quick Tunnels (`trycloudflare.com`) limitations vs Named Tunnels                                                                                   | Confirmed changing hostname, 200 concurrent request cap, no SSE; drove `PUBLIC_SITE_URL` runtime configuration and `CLOUDFLARE_TUNNEL_TOKEN` optional support for future custom domain.                                     |
| 2026-12-30 | `/drizzle-team/drizzle-orm-docs`         | `drizzle.config.ts`, `pgTable` array extraConfig (`index`, `uniqueIndex`, `check`, `pgEnum`, `references` `onDelete`), `drizzle({ client: pool })` | Implemented T4.1 8-table PostgreSQL schema, relations, CHECK constraints, and generated `apps/api/drizzle/0000_initial_schema.sql` with verified Docker PG 18 integration tests.                                            |
| 2026-12-30 | `/yeojz/otplib`                          | `otplib` v13 functional API (`generateSecret`, `generate`, `verify`, `generateURI`, `epochTolerance`)                                              | Implemented `TotpService` using verified v13 async API with ±30s `epochTolerance` window and AES-256-GCM at-rest secret encryption (`T4.2`).                                                                                |
| 2026-12-30 | `/napi-rs/node-rs`                       | `@node-rs/argon2` `hash`, `verify`, `parseOptions`, `Algorithm.Argon2id`, `Version.V0x13`                                                          | Implemented `PasswordService` with OWASP-compliant Argon2id parameters (`m=19456`, `t=3`, `p=1`) and `isolatedModules`-safe enum constants (`T4.2`).                                                                        |
| 2026-12-30 | `/expressjs/express`                     | Express 5 `res.cookie`, `res.clearCookie`, numeric `trust proxy` hop count                                                                         | Implemented `HttpOnly`/`SameSite`/`Secure` cookie helpers with matching clear attributes and exact hop-count `trust proxy` (`T4.3`).                                                                                        |
| 2026-12-30 | `/express-rate-limit/express-rate-limit` | `rateLimit` v8 named export, `standardHeaders: "draft-8"`, `Retry-After`, custom JSON 429 `handler`                                                | Implemented tiered login, 2FA, and auth-session rate limiters with consistent HTTP `429` JSON + `Retry-After` responses (`T4.3`).                                                                                           |
| 2026-12-30 | `/drizzle-team/drizzle-orm-docs`         | PostgreSQL `onConflictDoUpdate` upsert, `inArray` batching, multi-column `orderBy(asc/desc)`                                                       | Implemented singleton `site_profile` upsert, deterministic ordering, and N+1-free batch media metadata queries in `content` and `projects` modules (`T4.4`).                                                                |
| 2026-12-30 | `/expressjs/multer`                      | `multer` v2 `diskStorage`, busboy `limits.fileSize` enforcement, `MulterError` (`LIMIT_FILE_SIZE`) handling and temp cleanup                       | Implemented streaming disk-backed uploads into `MEDIA_STORAGE_DIR/.tmp`, zero-dependency 64-byte magic-byte validation, exclusive storage promotion, and RFC 9110 video Range streaming (`T4.5`).                           |
| 2026-12-30 | `/express-rate-limit/express-rate-limit` | Reused verified v8 `rateLimit` (`standardHeaders: "draft-8"`, `Retry-After`, JSON 429) alongside `supabase-postgres-best-practices` indexing       | Implemented public `POST /api/contact` submission with configurable contact rate limit, `Origin` check, optional `website` honeypot, and paginated `/api/admin/contact` inbox using `(is_read, created_at)` index (`T4.6`). |

---

## 5. Key Process & Architectural Decisions

1. **Build on Windows, Run on Android ARM64:** Confirmed via npm registry that `@next/swc-android-arm64` stopped at Next.js 13.2.4 (2023), while Next.js 16.5.3 ships SWC binaries only for Windows/macOS/Linux. Therefore, Next.js standalone and Express TypeScript are compiled on Windows; backend production dependencies are installed natively on Termux (`npm ci --omit=dev`), where `pg`, `drizzle-orm`, `mongodb`, `otplib`, and `@node-rs/argon2` (`@node-rs/argon2-android-arm64`) are verified compatible.
2. **Modular Monolith over Microservices:** Single repository (`apps/web`, `apps/api`, `packages/shared`) with npm workspaces (available on both Windows and Termux) and clear SOLID module boundaries inside Express.
3. **Preserved Security Governance Hook:** Retained the verified `.agents/hooks.json` + `.agents/hooks/git-secret-guard.mjs` PreToolUse hook from the repository cleanup to prevent accidental secret staging or destructive Git operations.
4. **PostgreSQL Security Hardening:** Replaced legacy `trust` authentication on the phone with `scram-sha-256` on loopback TCP (`127.0.0.1/32`, `::1/128`) and `peer` on local Unix socket for Termux admin (`u0_a388`), with a dedicated non-superuser `portfolio_app` role and CSPRNG password stored solely in `~/portfolio/config/.env` (`chmod 600`).
5. **Android Phantom Process Killer Investigation:** Verified via `dumpsys activity settings` (`max_phantom_processes=32`) and `dumpsys activity processes` (`PhantomProcessRecord` tracking Termux's `bash`) that Android 14 monitors Termux child processes. Confirmed Realme ColorOS blocks `adb shell settings put global` without `WRITE_SECURE_SETTINGS`; documented the official Developer Options toggle ("Disable child process restrictions") in `docs/DEPLOYMENT.md` rather than attempting any unauthorized system bypass.
