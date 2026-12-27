# Database & SQL Migration Guide

> **Last Updated:** 2026-12-28  
> **Canonical Schema & Domain References:** [src/server/db/schema.ts](../../src/server/db/schema.ts) · [GLOSSARY.md](../../GLOSSARY.md) · [PROJECT_SPEC.md](../../PROJECT_SPEC.md) · [AUTH_AND_SECURITY.md](../security/AUTH_AND_SECURITY.md) · [ADR 0001](../adr/0001-realme-gt-neo-3-termux-primary-server.md) · [ADR 0002](../adr/0002-view-only-media-and-native-browser-pdf.md)

This guide documents how PostgreSQL schema definitions, version-controlled SQL migrations, and runtime database maintenance work across both the **Windows development environment** and the **autonomous Realme GT Neo 3 (Android 14 / Termux) production server** (as well as future conventional Linux hosts).

---

## 1. Migration Architecture (`Drizzle ORM` vs. `Drizzle Kit`)

The project separates **development-time migration generation** from **production-time migration execution** so the production runtime stays 100% pure JavaScript with zero incompatible native Android `arm64-v8a` binaries (`S1`):

- **Schema Authoring & SQL Generation (Windows Dev PC Only — `devDependencies`):**
  - `drizzle-kit@0.31.11` reads [src/server/db/schema.ts](../../src/server/db/schema.ts) via [drizzle.config.ts](../../drizzle.config.ts) and generates deterministic PostgreSQL SQL files plus JSON schema snapshots into `drizzle/`.
  - `drizzle-kit` and `tsx` are strictly `devDependencies` and are **never** installed on the Realme GT Neo 3 production server (`npm ci --omit=dev`).
- **Runtime Queries & Migration Execution (Dev & Production — `dependencies`):**
  - `drizzle-orm@0.45.4` + `pg@8.23.1` provide the typed query builder, `pg.Pool` connection pool, and Drizzle's pure-JS `migrate()` runtime runner (`drizzle-orm/node-postgres/migrator`).
  - Drizzle tracks applied migrations directly in PostgreSQL inside schema `drizzle`, table `drizzle.__drizzle_migrations` (`id SERIAL PRIMARY KEY`, `hash text NOT NULL`, `created_at bigint`).
  - On each run, Drizzle compares the `"when"` millisecond timestamp (`folderMillis`) of entries in `drizzle/meta/_journal.json` against the latest `created_at` stored in `drizzle.__drizzle_migrations`, executes only pending SQL migrations inside transactions, and records their hash and timestamp. Repeated runs are idempotent.

---

## 2. File Locations & Responsibilities

| Path | Role | Deployed to Production? |
| :--- | :--- | :--- |
| [src/server/db/schema.ts](../../src/server/db/schema.ts) | Single source of truth for PostgreSQL enums, tables, foreign keys, `CHECK` constraints, indexes, Drizzle relations, and inferred TypeScript types | Compiled into `dist/server/db/schema.js` |
| [src/server/db/client.ts](../../src/server/db/client.ts) | Pure-JS `pg.Pool` factory, typed `AppDatabase` instance, bounded startup connectivity probe (`checkDatabaseConnection`), and graceful pool shutdown | Compiled into `dist/server/db/client.js` |
| [src/server/db/migrate.ts](../../src/server/db/migrate.ts) | Programmatic wrapper around `drizzle-orm/node-postgres/migrator` with PostgreSQL session advisory locking (`pg_advisory_lock`) and error-preserving `release(unlockErr)` cleanup | Compiled into `dist/server/db/migrate.js` |
| [src/server/db/run-migrate.ts](../../src/server/db/run-migrate.ts) | Standalone migration CLI (`max: 1` pool connection, DB-only Zod env validation via `loadDatabaseEnv()`, guaranteed pool close) | Compiled into `dist/server/db/run-migrate.js` |
| [drizzle.config.ts](../../drizzle.config.ts) | `drizzle-kit` configuration (`schema`, `out: "./drizzle"`, `dialect: "postgresql"`, `strict: true`, `verbose: true`) | No (Windows dev only) |
| [drizzle/0000_initial_domain_schema.sql](../../drizzle/0000_initial_domain_schema.sql) | Initial content/inbox domain migration (append-only once applied) | **Yes** (`drizzle/` is mandatory in prod) |
| [drizzle/0001_add_auth_and_sessions.sql](../../drizzle/0001_add_auth_and_sessions.sql) | Authentication, role catalog, single-`OWNER` invariant, and refresh-token session families migration | **Yes** |
| [drizzle/meta/_journal.json](../../drizzle/meta/_journal.json) | Ordered migration journal read by Drizzle's runtime migrator | **Yes** |
| `drizzle/meta/0000_snapshot.json`, `drizzle/meta/0001_snapshot.json` | Schema snapshots used by `drizzle-kit` to diff future migrations | Included inside `drizzle/` |
| [tests/db.integration.test.ts](../../tests/db.integration.test.ts) | Automated Vitest integration suite validating migration idempotency, constraints, relations, and Fastify DB lifecycle against `TEST_DATABASE_URL` | No (Windows dev only) |

---

## 3. Current Migration History & Domain Alignment

### Applied Migration History
| Index | Tag | File | Summary |
| :--- | :--- | :--- | :--- |
| `0000` | `0000_initial_domain_schema` | [drizzle/0000_initial_domain_schema.sql](../../drizzle/0000_initial_domain_schema.sql) | Creates 4 canonical content/inbox enums, 12 initial content/inbox domain tables, 6 foreign keys, 13 `CHECK` constraints, and 20 indexes (`a38cf1e`). |
| `0001` | `0001_add_auth_and_sessions` | [drizzle/0001_add_auth_and_sessions.sql](../../drizzle/0001_add_auth_and_sessions.sql) | Creates 2 auth enums (`role_name`, `refresh_session_status`), 4 auth tables (`users`, `roles`, `user_roles`, `refresh_token_sessions`), 5 foreign keys, 4 `CHECK` constraints, 8 indexes (including partial unique indexes `user_roles_single_owner_uidx` and `refresh_token_sessions_one_active_per_family_uidx`), and seeds the 4 static `roles` catalog entries with zero user accounts/passwords (`6e49f23`). |

### Current Schema Coverage (`0000` + `0001` — 16 Tables, 6 Enums)
- **4 Content/Inbox Enums (`GLOSSARY.md`, `D1–D5`):**
  - `publication_status` (`draft`, `published`) — strictly on `projects`, `education_entries`, and `experience_entries` (`D2`).
  - `project_asset_kind` (`image`, `video`) — local images and short `MP4`/`WebM` videos (`Q6`, `D3`).
  - `education_entry_type` (`degree`, `course`, `certification`, `award`) — universal `Education Entry` classification (`D1`).
  - `message_status` (`new`, `read`, `replied`, `archived`) — `Contact Message` inbox workflow (`D5`).
- **2 Authentication Enums (Task 4):**
  - `role_name` (`OWNER`, `ADMIN`, `EDITOR`, `VIEWER`) — canonical role catalog.
  - `refresh_session_status` (`active`, `rotated`, `revoked`) — refresh-token rotation and family revocation lifecycle.
- **12 Content/Inbox Domain Tables (`0000`):**
  - Lookup entities (no `Publication Status`): `project_categories`, `skills`.
  - Projects & nested materials (`ON DELETE CASCADE`, `category_id` `ON DELETE SET NULL`): `projects`, `project_skills` (composite PK), `project_assets` (view-only, positive size/dimensions/duration `CHECK`s), `project_presentations` (`allow_download` default `false`, `mime_type = 'application/pdf'` `CHECK` per `S2`).
  - Experience & Education: `experience_entries`, `education_entries`, `supporting_documents` (`ON DELETE CASCADE`, `mime_type = 'application/pdf'` `CHECK`).
  - Singletons (`id = 1` `CHECK`, direct updates without draft-versioning per `D2`): `primary_cv` (`0` rows = clean empty state, `mime_type = 'application/pdf'` `CHECK`), `site_profile` (`Home`, `About` bio, `Contact` links, default SEO).
  - Inbox: `contact_messages`.
- **4 Authentication & Session Tables (`0001` — see [AUTH_AND_SECURITY.md](../security/AUTH_AND_SECURITY.md)):**
  - `users` — Normalized unique lowercase `email` (`CHECK`), `display_name`, Argon2id PHC `password_hash` (`CHECK` enforcing `$argon2id$v=19$%`), `is_active`.
  - `roles` — Static 4-row role catalog (`OWNER`, `ADMIN`, `EDITOR`, `VIEWER`); contains **no** user accounts or passwords.
  - `user_roles` — Composite PK `(user_id, role_name)` plus partial unique index `user_roles_single_owner_uidx` (`WHERE role_name = 'OWNER'`) enforcing the concurrency-safe single-`OWNER` invariant directly in PostgreSQL.
  - `refresh_token_sessions` — Opaque refresh-token family ledger storing only 64-char SHA-256 `token_hash` (`CHECK`), `family_id`, lineage pointers (`parent_session_id`, `replaced_by_session_id`), `status`, `expires_at > created_at` (`CHECK`), and partial unique index `refresh_token_sessions_one_active_per_family_uidx` (`WHERE status = 'active'`).

### Intentional Schema Boundaries & Future Migrations
- **No Default Accounts in Migrations:** Migration `0001` populates only the 4 immutable role-definition rows in `roles`. Never insert default `users` or passwords in migrations or startup seeds; the first `OWNER` is created strictly via the deliberate `--bootstrap-owner` CLI ([AUTH_AND_SECURITY.md](../security/AUTH_AND_SECURITY.md) Section 8).
- **Upcoming v1 Migrations (Not Yet Created):** Tables for lightweight cookie-free built-in analytics and security audit logging (Task 10) will be added via a new forward-only migration (`0002_...`) when that task begins.
- **Application-Enforced Invariants to Remember:**
  - `updated_at` columns default to `now()` on insert without a PostgreSQL `BEFORE UPDATE` trigger — application `UPDATE` statements must explicitly set `updatedAt: new Date()`.
  - `project_assets.mime_type` allowlists (`image/*`, `video/mp4`, `video/webm`) are validated at upload time via magic-byte inspection (`file-type` in Task 6) rather than rigid SQL `CHECK` constraints.
  - Ensuring at most one `is_cover = true` asset per project is enforced at the CMS/media service layer (or via a future partial unique index if warranted).

---

## 4. Generating New Migrations (Windows Dev PC Only)

1. Verify your schema change aligns with [GLOSSARY.md](../../GLOSSARY.md) and [PROJECT_SPEC.md](../../PROJECT_SPEC.md). If the change introduces a material domain or architectural change, discuss and confirm it with the project owner first.
2. Edit [src/server/db/schema.ts](../../src/server/db/schema.ts).
3. Generate the next SQL migration and snapshot:
   ```powershell
   npm run db:generate -- --name <descriptive_snake_case_name>
   ```
   *(Runs `drizzle-kit generate` using `drizzle.config.ts`.)*
4. Validate journal and snapshot consistency:
   ```powershell
   npx drizzle-kit check
   ```
5. Always commit the generated `drizzle/XXXX_<name>.sql`, updated `drizzle/meta/_journal.json`, and new `drizzle/meta/XXXX_snapshot.json` together in Git.

---

## 5. Reviewing Migrations Before Applying

Never apply a generated SQL migration blindly. Inspect `drizzle/XXXX_<name>.sql` line by line before running it:

- **Check for accidental destructive SQL:** Look for `DROP TABLE`, `DROP COLUMN`, `TRUNCATE`, or `ALTER COLUMN ... TYPE` statements that could lose existing data.
- **Check `NOT NULL` additions on existing tables:** Adding a `NOT NULL` column to a populated table requires a safe `DEFAULT` value or a multi-step backfill migration.
- **Verify constraints & referential actions:** Confirm `ON DELETE CASCADE` vs. `ON DELETE SET NULL` rules (e.g., `projects.category_id` must stay `SET NULL`, nested media/documents stay `CASCADE`), `CHECK` constraints, and unique/query indexes.
- **Verify Drizzle statement breakpoints:** Keep `--> statement-breakpoint` delimiters intact so Drizzle's runtime migrator executes statements cleanly.
- **Never rewrite history:** Once a migration has been applied to any shared or production database, **never** edit that SQL file or alter its `"when"` timestamp in `drizzle/meta/_journal.json` — create a new forward migration instead.
- **Zero secrets:** Ensure no credentials, real user data, or environment-specific URLs appear inside SQL migrations.

---

## 6. Applying Migrations in Development (Windows PC)

### Local Environment Boundaries
- Credentials live strictly in the gitignored local `.env` file (see [.env.example](../../.env.example) for required keys — never commit `.env` or print credentials in docs/logs).
- Local Windows development uses the existing optional `portfolio-dev-postgres` container (`127.0.0.1:55432`) with two dedicated databases:
  - `DATABASE_URL` -> `personal_portfolio_dev` (local development)
  - `TEST_DATABASE_URL` -> `personal_portfolio_test` (isolated Vitest integration tests)
- **Strict safety rule:** Never touch or migrate the pre-existing legacy database `portfolio_dev`, and never point `TEST_DATABASE_URL` to a production database.

### Commands
```powershell
# 1. Apply pending migrations to the local development database (via tsx)
npm run db:migrate

# 2. Verify TypeScript + Astro types and compile production JS artifacts
npm run typecheck
npm run build

# 3. Run automated unit, SSR, and PostgreSQL integration tests (applies migrations to TEST_DATABASE_URL twice for idempotency)
npm test
```

---

## 7. Production Migration Procedures & Precautions (Realme GT Neo 3 / Linux)

The autonomous production server (Realme GT Neo 3 running native Termux PostgreSQL `18.6` and Node.js `24`, or a future conventional Linux host) runs migrations using the compiled pure-JS CLI without Docker, `drizzle-kit`, `tsx`, or the Windows PC.

### Required Deployment Footprint
Deploy only:
- `dist/` (compiled `dist/server/` and `dist/web/`)
- `drizzle/` (SQL migrations and `drizzle/meta/`)
- `package.json` and `package-lock.json`
- Server-local `.env` (maintained only on the server with local PostgreSQL credentials — never committed to Git)

### Safe Production Procedure
1. **Create a local pre-migration backup** using `pg_dump` (Section 9).
2. **Update production dependencies** if `package-lock.json` changed:
   ```bash
   npm ci --omit=dev
   ```
3. **Apply pending migrations before starting the new application build:**
   ```bash
   npm run db:migrate:prod
   ```
   *(Executes `node dist/server/db/run-migrate.js`, opening a single pooled connection, applying only unapplied SQL files from `drizzle/`, and exiting cleanly.)*
4. **Start / restart the single-process server** (`node dist/server/main.js`) and verify health:
   ```bash
   curl -fsS http://127.0.0.1:3000/api/health
   ```
   Confirm `"status": "ok"` and `"database": "connected"`.

### Production Precautions
- **Never** run `drizzle-kit push` against production — always use version-controlled SQL migrations via `npm run db:migrate:prod`.
- **Never** run `npm test` against a production database (`TEST_DATABASE_URL` must stay isolated and local).
- **Run migrations before starting updated app code** so new queries never hit missing columns or tables.
- **No phone modifications without approval:** Production migrations and deployments on the Realme GT Neo 3 happen only during the dedicated deployment phase with explicit owner authorization.

---

## 8. Inspecting Migration Status

### Check Local Migration Files (Windows Dev)
```powershell
# Validate drizzle/meta/_journal.json and snapshot consistency
npx drizzle-kit check

# Inspect ordered migration tags and timestamps
Get-Content drizzle/meta/_journal.json
```

### Check Applied Migrations in PostgreSQL
Use `psql` with your shell environment's `DATABASE_URL` (never type raw passwords into documentation or committed scripts).

**In native Termux / Linux shell (reading from server-local `.env`):**
```bash
set -a; source .env; set +a
psql "$DATABASE_URL" -c "SELECT id, hash, created_at FROM drizzle.__drizzle_migrations ORDER BY created_at ASC;"
psql "$DATABASE_URL" -c "\dt public.*"
psql "$DATABASE_URL" -c "\dT+ public.*"
```

**On Windows dev PC (against the local `portfolio-dev-postgres` container without exposing credentials on the command line):**
```powershell
docker exec -i portfolio-dev-postgres psql -U portfolio_user -d personal_portfolio_dev -c "SELECT id, hash, created_at FROM drizzle.__drizzle_migrations ORDER BY created_at ASC;"
docker exec -i portfolio-dev-postgres psql -U portfolio_user -d personal_portfolio_dev -c "\dt public.*"
```

Compare the number of rows and `created_at` values in `drizzle.__drizzle_migrations` against the `"when"` entries in [drizzle/meta/_journal.json](../../drizzle/meta/_journal.json).

---

## 9. Backup & Recovery Considerations

Consistent with `Q2.4` and [ADR 0001](../adr/0001-realme-gt-neo-3-termux-primary-server.md), v1 uses **native local PostgreSQL tooling** rather than external cloud backup services, keeping procedures portable between Termux and conventional Linux servers.

### Pre-Migration Local Backup (Native `pg_dump`)
Store backups **outside** the Git repository (e.g., `~/backups/portfolio-db/`) and prune old dumps periodically to respect smartphone storage:

```bash
mkdir -p ~/backups/portfolio-db
set -a; source .env; set +a
pg_dump --format=custom --no-owner --no-privileges \
  --file="$HOME/backups/portfolio-db/portfolio_$(date +%Y%m%d_%H%M%S).dump" \
  "$DATABASE_URL"
```

### Recovery Procedure (`pg_restore`)
1. Stop the running Node.js server process so no active writes occur during restoration.
2. Restore into a clean target database (test into a temporary verification DB first whenever possible):
   ```bash
   set -a; source .env; set +a
   pg_restore --clean --if-exists --no-owner --no-privileges \
     --dbname="$DATABASE_URL" \
     "$HOME/backups/portfolio-db/<backup_file>.dump"
   ```
3. Verify `drizzle.__drizzle_migrations` and table row counts via `psql`, then restart the matching application version.

### Media & Database Consistency Note
Binary media files (`Project Assets`, `Project Presentations`, `Supporting Documents`, `Primary CV`) are stored on the local filesystem and referenced by `storage_key` in PostgreSQL (`Q6`, `ADR 0002`). For full point-in-time recovery, pair PostgreSQL dumps with local snapshots of the media storage directory so database metadata and stored files remain aligned.

---

## 10. Safe Schema Evolution & Maintenance Practices

1. **Prefer Additive ("Expand & Contract") Changes:** Add new nullable columns or columns with safe defaults first, migrate application reads/writes, backfill existing rows if needed, and only drop obsolete columns in a subsequent migration after deployment stability is confirmed.
2. **Avoid Long Table Locks:** Keep migrations concise and avoid unnecessary full-table rewrites on populated tables; test every new migration against `personal_portfolio_test` before applying to `personal_portfolio_dev` or production.
3. **Keep Domain & Schema Synchronized:** Every new enum, table, or column must use canonical terminology from [GLOSSARY.md](../../GLOSSARY.md) and match confirmed requirements in [PROJECT_SPEC.md](../../PROJECT_SPEC.md).
4. **Update Integration Tests with Every Schema Change:** Whenever a migration adds constraints, FKs, or tables, extend [tests/db.integration.test.ts](../../tests/db.integration.test.ts) to test both valid writes and constraint rejections.
5. **Preserve Portability:** Stick to standard PostgreSQL features supported across PostgreSQL 17 (Windows dev) and PostgreSQL 18 (Realme GT Neo 3 Termux prod) without vendor-locked cloud extensions.
