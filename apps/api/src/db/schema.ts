import { relations, sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

export const projectStatusEnum = pgEnum("project_status", ["draft", "published"]);
export const mediaKindEnum = pgEnum("media_kind", ["image", "video", "document", "cv"]);

export interface SiteSocialLinks {
  github?: string;
  linkedin?: string;
  x?: string;
  website?: string;
}

/**
 * Single Owner account table (no public registration or multi-role RBAC in MVP).
 * Stores Argon2id password hashes and protected TOTP secrets, never plaintext credentials.
 */
export const ownerUsers = pgTable(
  "owner_users",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    username: varchar("username", { length: 64 }).notNull(),
    email: varchar("email", { length: 254 }).notNull(),
    passwordHash: text("password_hash").notNull(),
    totpSecretEncrypted: text("totp_secret_encrypted"),
    totpEnabled: boolean("totp_enabled").notNull().default(false),
    totpEnabledAt: timestamp("totp_enabled_at", { withTimezone: true }),
    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("owner_users_username_uidx").on(table.username),
    uniqueIndex("owner_users_email_uidx").on(table.email),
  ],
);

/**
 * Single-use hashed 2FA recovery codes belonging to the Owner account.
 */
export const ownerRecoveryCodes = pgTable(
  "owner_recovery_codes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    ownerUserId: uuid("owner_user_id")
      .notNull()
      .references(() => ownerUsers.id, { onDelete: "cascade" }),
    codeHash: text("code_hash").notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("owner_recovery_codes_code_hash_uidx").on(table.codeHash),
    index("owner_recovery_codes_owner_used_idx").on(table.ownerUserId, table.usedAt),
  ],
);

/**
 * PostgreSQL-backed authentication sessions supporting expiration, explicit revocation,
 * two-step password -> TOTP verification, and per-session CSRF binding.
 */
export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    ownerUserId: uuid("owner_user_id")
      .notNull()
      .references(() => ownerUsers.id, { onDelete: "cascade" }),
    tokenHash: varchar("token_hash", { length: 128 }).notNull(),
    csrfSecret: varchar("csrf_secret", { length: 128 }).notNull(),
    twoFactorVerified: boolean("two_factor_verified").notNull().default(false),
    ipAddress: varchar("ip_address", { length: 64 }),
    userAgent: varchar("user_agent", { length: 512 }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("sessions_token_hash_uidx").on(table.tokenHash),
    index("sessions_owner_user_idx").on(table.ownerUserId),
    index("sessions_expires_at_idx").on(table.expiresAt),
  ],
);

/**
 * Portfolio projects with publishing status, featured selection, ordering, and rich details.
 */
export const projects = pgTable(
  "projects",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    slug: varchar("slug", { length: 120 }).notNull(),
    title: varchar("title", { length: 180 }).notNull(),
    summary: text("summary").notNull(),
    purpose: text("purpose").notNull().default(""),
    challenges: text("challenges").notNull().default(""),
    implementation: text("implementation").notNull().default(""),
    technologies: jsonb("technologies")
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    repoUrl: varchar("repo_url", { length: 512 }),
    liveUrl: varchar("live_url", { length: 512 }),
    status: projectStatusEnum("status").notNull().default("draft"),
    featured: boolean("featured").notNull().default(false),
    sortOrder: integer("sort_order").notNull().default(0),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("projects_slug_uidx").on(table.slug),
    index("projects_status_featured_order_idx").on(table.status, table.featured, table.sortOrder),
    check("projects_sort_order_non_negative", sql`${table.sortOrder} >= 0`),
  ],
);

/**
 * Metadata for locally stored project media (images, short demo videos, PDFs) and site CV/OG assets.
 * Binary files reside in MEDIA_STORAGE_DIR under storageKey.
 */
export const mediaAssets = pgTable(
  "media_assets",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "cascade" }),
    kind: mediaKindEnum("kind").notNull(),
    storageKey: varchar("storage_key", { length: 255 }).notNull(),
    originalFilename: varchar("original_filename", { length: 255 }).notNull(),
    mimeType: varchar("mime_type", { length: 120 }).notNull(),
    sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
    altText: varchar("alt_text", { length: 300 }).notNull().default(""),
    caption: varchar("caption", { length: 500 }).notNull().default(""),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("media_assets_storage_key_uidx").on(table.storageKey),
    index("media_assets_project_order_idx").on(table.projectId, table.sortOrder),
    index("media_assets_kind_idx").on(table.kind),
    check("media_assets_size_bytes_non_negative", sql`${table.sizeBytes} >= 0`),
    check("media_assets_sort_order_non_negative", sql`${table.sortOrder} >= 0`),
  ],
);

/**
 * Singleton site profile storing developer bio, homepage copy, contact/social links,
 * default SEO metadata, and active CV/OG media references.
 */
export const siteProfile = pgTable(
  "site_profile",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    singletonKey: varchar("singleton_key", { length: 32 }).notNull().default("default"),
    fullName: varchar("full_name", { length: 120 }).notNull(),
    headline: varchar("headline", { length: 200 }).notNull(),
    shortSummary: text("short_summary").notNull(),
    aboutContent: text("about_content").notNull().default(""),
    location: varchar("location", { length: 120 }).notNull().default(""),
    availabilityText: varchar("availability_text", { length: 160 }).notNull().default(""),
    contactEmail: varchar("contact_email", { length: 254 }).notNull(),
    socialLinks: jsonb("social_links")
      .$type<SiteSocialLinks>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    seoTitle: varchar("seo_title", { length: 160 }).notNull().default(""),
    seoDescription: varchar("seo_description", { length: 320 }).notNull().default(""),
    ogImageMediaId: uuid("og_image_media_id").references(() => mediaAssets.id, {
      onDelete: "set null",
    }),
    activeCvMediaId: uuid("active_cv_media_id").references(() => mediaAssets.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("site_profile_singleton_key_uidx").on(table.singletonKey),
    index("site_profile_og_image_idx").on(table.ogImageMediaId),
    index("site_profile_active_cv_idx").on(table.activeCvMediaId),
    check("site_profile_singleton_key_default", sql`${table.singletonKey} = 'default'`),
  ],
);

/**
 * Categorized developer skills & tools ordered within each category.
 */
export const skills = pgTable(
  "skills",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    category: varchar("category", { length: 80 }).notNull(),
    name: varchar("name", { length: 100 }).notNull(),
    proficiency: varchar("proficiency", { length: 40 }).notNull().default(""),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("skills_category_name_uidx").on(table.category, table.name),
    index("skills_category_order_idx").on(table.category, table.sortOrder),
    check("skills_sort_order_non_negative", sql`${table.sortOrder} >= 0`),
  ],
);

/**
 * Public visitor contact form submissions managed in the admin inbox.
 */
export const contactMessages = pgTable(
  "contact_messages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    senderName: varchar("sender_name", { length: 120 }).notNull(),
    senderEmail: varchar("sender_email", { length: 254 }).notNull(),
    subject: varchar("subject", { length: 180 }).notNull(),
    message: text("message").notNull(),
    isRead: boolean("is_read").notNull().default(false),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("contact_messages_read_created_idx").on(table.isRead, table.createdAt)],
);

// -----------------------------------------------------------------------------
// Drizzle Relational Definitions
// -----------------------------------------------------------------------------

export const ownerUsersRelations = relations(ownerUsers, ({ many }) => ({
  recoveryCodes: many(ownerRecoveryCodes),
  sessions: many(sessions),
}));

export const ownerRecoveryCodesRelations = relations(ownerRecoveryCodes, ({ one }) => ({
  ownerUser: one(ownerUsers, {
    fields: [ownerRecoveryCodes.ownerUserId],
    references: [ownerUsers.id],
  }),
}));

export const sessionsRelations = relations(sessions, ({ one }) => ({
  ownerUser: one(ownerUsers, {
    fields: [sessions.ownerUserId],
    references: [ownerUsers.id],
  }),
}));

export const projectsRelations = relations(projects, ({ many }) => ({
  mediaAssets: many(mediaAssets),
}));

export const mediaAssetsRelations = relations(mediaAssets, ({ one }) => ({
  project: one(projects, {
    fields: [mediaAssets.projectId],
    references: [projects.id],
  }),
}));

export const siteProfileRelations = relations(siteProfile, ({ one }) => ({
  ogImageMedia: one(mediaAssets, {
    fields: [siteProfile.ogImageMediaId],
    references: [mediaAssets.id],
  }),
  activeCvMedia: one(mediaAssets, {
    fields: [siteProfile.activeCvMediaId],
    references: [mediaAssets.id],
  }),
}));

export const schema = {
  projectStatusEnum,
  mediaKindEnum,
  ownerUsers,
  ownerRecoveryCodes,
  sessions,
  projects,
  mediaAssets,
  siteProfile,
  skills,
  contactMessages,
  ownerUsersRelations,
  ownerRecoveryCodesRelations,
  sessionsRelations,
  projectsRelations,
  mediaAssetsRelations,
  siteProfileRelations,
};

export type OwnerUser = typeof ownerUsers.$inferSelect;
export type NewOwnerUser = typeof ownerUsers.$inferInsert;
export type OwnerRecoveryCode = typeof ownerRecoveryCodes.$inferSelect;
export type NewOwnerRecoveryCode = typeof ownerRecoveryCodes.$inferInsert;
export type Session = typeof sessions.$inferSelect;
export type NewSession = typeof sessions.$inferInsert;
export type Project = typeof projects.$inferSelect;
export type NewProject = typeof projects.$inferInsert;
export type MediaAsset = typeof mediaAssets.$inferSelect;
export type NewMediaAsset = typeof mediaAssets.$inferInsert;
export type SiteProfile = typeof siteProfile.$inferSelect;
export type NewSiteProfile = typeof siteProfile.$inferInsert;
export type Skill = typeof skills.$inferSelect;
export type NewSkill = typeof skills.$inferInsert;
export type ContactMessage = typeof contactMessages.$inferSelect;
export type NewContactMessage = typeof contactMessages.$inferInsert;
