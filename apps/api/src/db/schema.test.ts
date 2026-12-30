import fs from "node:fs";
import path from "node:path";
import { getTableName } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import {
  contactMessages,
  createDbPool,
  DEFAULT_MIGRATIONS_DIR,
  mediaAssets,
  ownerRecoveryCodes,
  ownerUsers,
  projects,
  sessions,
  siteProfile,
  skills,
} from "./index.js";

describe("PostgreSQL Drizzle schema & migration artifacts", () => {
  it("defines all eight expected PostgreSQL table names", () => {
    const names = [
      getTableName(ownerUsers),
      getTableName(ownerRecoveryCodes),
      getTableName(sessions),
      getTableName(siteProfile),
      getTableName(skills),
      getTableName(projects),
      getTableName(mediaAssets),
      getTableName(contactMessages),
    ];

    expect(names).toEqual([
      "owner_users",
      "owner_recovery_codes",
      "sessions",
      "site_profile",
      "skills",
      "projects",
      "media_assets",
      "contact_messages",
    ]);
  });

  it("resolves versioned Drizzle migration directory with initial SQL and journal", () => {
    expect(fs.existsSync(DEFAULT_MIGRATIONS_DIR)).toBe(true);
    expect(fs.existsSync(path.join(DEFAULT_MIGRATIONS_DIR, "0000_initial_schema.sql"))).toBe(true);
    expect(fs.existsSync(path.join(DEFAULT_MIGRATIONS_DIR, "meta", "_journal.json"))).toBe(true);
  });

  it("rejects empty DATABASE_URL when creating connection pool", () => {
    expect(() => createDbPool("")).toThrow(/DATABASE_URL is required/i);
    expect(() => createDbPool("   ")).toThrow(/DATABASE_URL is required/i);
  });
});
