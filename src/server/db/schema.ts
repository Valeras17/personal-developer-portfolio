import { relations, sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

/**
 * Canonical domain enums aligned strictly with GLOSSARY.md and D1–D6.
 */

// Applies strictly to standalone collection records: Project, Education Entry, Experience Entry (D2).
export const publicationStatusEnum = pgEnum("publication_status", ["draft", "published"]);

// Project Asset supports local images and short MP4/WebM videos, always view-only (Q6, D3).
export const projectAssetKindEnum = pgEnum("project_asset_kind", ["image", "video"]);

// Universal Education Entry classification (D1).
export const educationEntryTypeEnum = pgEnum("education_entry_type", [
  "degree",
  "course",
  "certification",
  "award",
]);

// Contact Message inbox workflow states (D5).
export const messageStatusEnum = pgEnum("message_status", [
  "new",
  "read",
  "replied",
  "archived",
]);

// Canonical authentication & authorization role model (Task 4).
export const roleNameEnum = pgEnum("role_name", [
  "OWNER",
  "ADMIN",
  "EDITOR",
  "VIEWER",
]);

// Refresh token session lifecycle states supporting rotation and reuse detection (Task 4).
export const refreshSessionStatusEnum = pgEnum("refresh_session_status", [
  "active",
  "rotated",
  "revoked",
]);

/**
 * Auxiliary lookup entities (no Publication Status in v1 per D2).
 */

export const projectCategories = pgTable(
  "project_categories",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: varchar("slug", { length: 120 }).notNull(),
    name: varchar("name", { length: 120 }).notNull(),
    description: text("description"),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("project_categories_slug_uidx").on(table.slug),
    uniqueIndex("project_categories_name_uidx").on(table.name),
    index("project_categories_sort_idx").on(table.sortOrder),
  ]
);

export const skills = pgTable(
  "skills",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: varchar("slug", { length: 120 }).notNull(),
    name: varchar("name", { length: 120 }).notNull(),
    groupName: varchar("group_name", { length: 120 }),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("skills_slug_uidx").on(table.slug),
    uniqueIndex("skills_name_uidx").on(table.name),
    index("skills_group_sort_idx").on(table.groupName, table.sortOrder),
  ]
);

/**
 * Portfolio Projects and nested materials (D2, D3, D4, S2, ADR 0002).
 */

export const projects = pgTable(
  "projects",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: varchar("slug", { length: 160 }).notNull(),
    title: varchar("title", { length: 200 }).notNull(),
    summary: text("summary").notNull(),
    description: text("description").notNull(),
    // Optional 0..1 primary Project Category (D4); deleting a category clears the reference rather than deleting the project.
    categoryId: uuid("category_id").references(() => projectCategories.id, {
      onDelete: "set null",
    }),
    publicationStatus: publicationStatusEnum("publication_status")
      .notNull()
      .default("draft"),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    githubUrl: varchar("github_url", { length: 500 }),
    liveDemoUrl: varchar("live_demo_url", { length: 500 }),
    seoTitle: varchar("seo_title", { length: 200 }),
    seoDescription: varchar("seo_description", { length: 320 }),
    featured: boolean("featured").notNull().default(false),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("projects_slug_uidx").on(table.slug),
    index("projects_status_sort_idx").on(table.publicationStatus, table.sortOrder),
    index("projects_category_idx").on(table.categoryId),
  ]
);

// Many-to-many join between Project and Skill (0..N per Project, D4).
export const projectSkills = pgTable(
  "project_skills",
  {
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    skillId: uuid("skill_id")
      .notNull()
      .references(() => skills.id, { onDelete: "cascade" }),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (table) => [
    primaryKey({ name: "project_skills_pkey", columns: [table.projectId, table.skillId] }),
    index("project_skills_skill_idx").on(table.skillId),
  ]
);

// Project Asset (0..N images/short videos per Project; inherits parent Publication Status; view-only).
export const projectAssets = pgTable(
  "project_assets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    kind: projectAssetKindEnum("kind").notNull(),
    title: varchar("title", { length: 200 }),
    altText: varchar("alt_text", { length: 300 }).notNull().default(""),
    storageKey: varchar("storage_key", { length: 500 }).notNull(),
    originalFilename: varchar("original_filename", { length: 255 }).notNull(),
    mimeType: varchar("mime_type", { length: 120 }).notNull(),
    sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
    width: integer("width"),
    height: integer("height"),
    durationSeconds: integer("duration_seconds"),
    isCover: boolean("is_cover").notNull().default(false),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("project_assets_storage_key_uidx").on(table.storageKey),
    index("project_assets_project_sort_idx").on(table.projectId, table.sortOrder),
    check("project_assets_size_positive_chk", sql`${table.sizeBytes} > 0`),
    check(
      "project_assets_dimensions_positive_chk",
      sql`(${table.width} IS NULL OR ${table.width} > 0) AND (${table.height} IS NULL OR ${table.height} > 0)`
    ),
    check(
      "project_assets_duration_positive_chk",
      sql`${table.durationSeconds} IS NULL OR ${table.durationSeconds} > 0`
    ),
  ]
);

// Project Presentation (0..N PDF-only presentations in v1; inherits parent Publication Status; individual allowDownload default false).
export const projectPresentations = pgTable(
  "project_presentations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    title: varchar("title", { length: 200 }).notNull(),
    storageKey: varchar("storage_key", { length: 500 }).notNull(),
    originalFilename: varchar("original_filename", { length: 255 }).notNull(),
    mimeType: varchar("mime_type", { length: 120 }).notNull().default("application/pdf"),
    sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
    allowDownload: boolean("allow_download").notNull().default(false),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("project_presentations_storage_key_uidx").on(table.storageKey),
    index("project_presentations_project_sort_idx").on(table.projectId, table.sortOrder),
    check("project_presentations_size_positive_chk", sql`${table.sizeBytes} > 0`),
    check(
      "project_presentations_pdf_only_chk",
      sql`${table.mimeType} = 'application/pdf'`
    ),
  ]
);

/**
 * Experience & Education standalone collections (D1, D2, Q8, ADR 0002).
 */

export const experienceEntries = pgTable(
  "experience_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    roleTitle: varchar("role_title", { length: 200 }).notNull(),
    organization: varchar("organization", { length: 200 }).notNull(),
    location: varchar("location", { length: 160 }),
    summary: text("summary").notNull(),
    startDate: date("start_date").notNull(),
    endDate: date("end_date"),
    publicationStatus: publicationStatusEnum("publication_status")
      .notNull()
      .default("draft"),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("experience_entries_status_sort_idx").on(
      table.publicationStatus,
      table.sortOrder,
      table.startDate
    ),
    check(
      "experience_entries_date_range_chk",
      sql`${table.endDate} IS NULL OR ${table.endDate} >= ${table.startDate}`
    ),
  ]
);

export const educationEntries = pgTable(
  "education_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    entryType: educationEntryTypeEnum("entry_type").notNull(),
    title: varchar("title", { length: 200 }).notNull(),
    institution: varchar("institution", { length: 200 }).notNull(),
    description: text("description"),
    startDate: date("start_date"),
    endDate: date("end_date"),
    credentialUrl: varchar("credential_url", { length: 500 }),
    publicationStatus: publicationStatusEnum("publication_status")
      .notNull()
      .default("draft"),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("education_entries_status_type_sort_idx").on(
      table.publicationStatus,
      table.entryType,
      table.sortOrder
    ),
    check(
      "education_entries_date_range_chk",
      sql`${table.startDate} IS NULL OR ${table.endDate} IS NULL OR ${table.endDate} >= ${table.startDate}`
    ),
  ]
);

// Supporting Document (0..N PDF documents attached to an Education Entry; inherits parent Publication Status; view-only).
export const supportingDocuments = pgTable(
  "supporting_documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    educationEntryId: uuid("education_entry_id")
      .notNull()
      .references(() => educationEntries.id, { onDelete: "cascade" }),
    title: varchar("title", { length: 200 }).notNull(),
    storageKey: varchar("storage_key", { length: 500 }).notNull(),
    originalFilename: varchar("original_filename", { length: 255 }).notNull(),
    mimeType: varchar("mime_type", { length: 120 }).notNull().default("application/pdf"),
    sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("supporting_documents_storage_key_uidx").on(table.storageKey),
    index("supporting_documents_entry_sort_idx").on(
      table.educationEntryId,
      table.sortOrder
    ),
    check("supporting_documents_size_positive_chk", sql`${table.sizeBytes} > 0`),
    check(
      "supporting_documents_pdf_only_chk",
      sql`${table.mimeType} = 'application/pdf'`
    ),
  ]
);

/**
 * Singleton directly-updated v1 records (no draft-versioning per D2).
 */

// Primary CV: single current resume PDF in v1 (0 rows = clean empty state on /cv; Q7, Q8, D2).
export const primaryCv = pgTable(
  "primary_cv",
  {
    id: smallint("id").primaryKey().default(1),
    title: varchar("title", { length: 200 }).notNull().default("Curriculum Vitae"),
    storageKey: varchar("storage_key", { length: 500 }).notNull(),
    originalFilename: varchar("original_filename", { length: 255 }).notNull(),
    mimeType: varchar("mime_type", { length: 120 }).notNull().default("application/pdf"),
    sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
    uploadedAt: timestamp("uploaded_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("primary_cv_storage_key_uidx").on(table.storageKey),
    check("primary_cv_singleton_chk", sql`${table.id} = 1`),
    check("primary_cv_size_positive_chk", sql`${table.sizeBytes} > 0`),
    check("primary_cv_pdf_only_chk", sql`${table.mimeType} = 'application/pdf'`),
  ]
);

// Site Profile & Settings: singleton for Home, About bio, Contact links, and default SEO (Q11, D2).
export const siteProfile = pgTable(
  "site_profile",
  {
    id: smallint("id").primaryKey().default(1),
    siteTitle: varchar("site_title", { length: 160 }).notNull(),
    headline: varchar("headline", { length: 240 }).notNull(),
    intro: text("intro").notNull(),
    aboutHeading: varchar("about_heading", { length: 200 }).notNull(),
    aboutBio: text("about_bio").notNull(),
    defaultSeoDescription: varchar("default_seo_description", { length: 320 }).notNull(),
    githubUrl: varchar("github_url", { length: 500 }),
    linkedinUrl: varchar("linkedin_url", { length: 500 }),
    contactEmail: varchar("contact_email", { length: 254 }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [check("site_profile_singleton_chk", sql`${table.id} = 1`)]
);

/**
 * Contact & Inbox (Q9, D5).
 */

export const contactMessages = pgTable(
  "contact_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    senderName: varchar("sender_name", { length: 160 }).notNull(),
    senderEmail: varchar("sender_email", { length: 254 }).notNull(),
    subject: varchar("subject", { length: 200 }),
    body: text("body").notNull(),
    messageStatus: messageStatusEnum("message_status").notNull().default("new"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("contact_messages_status_created_idx").on(
      table.messageStatus,
      table.createdAt
    ),
  ]
);

/**
 * Authentication, Roles & Refresh-Token Sessions (Task 4).
 * Single-OWNER invariant is enforced directly at the PostgreSQL index layer via
 * `user_roles_single_owner_uidx`, and active leaf uniqueness per refresh family is
 * enforced via `refresh_token_sessions_one_active_per_family_uidx`.
 */

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: varchar("email", { length: 254 }).notNull(),
    displayName: varchar("display_name", { length: 160 }).notNull(),
    passwordHash: text("password_hash").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("users_email_uidx").on(table.email),
    check(
      "users_email_normalized_chk",
      sql`${table.email} = lower(btrim(${table.email})) AND length(${table.email}) > 0`
    ),
    check(
      "users_password_hash_argon2id_chk",
      sql`${table.passwordHash} LIKE '$argon2id$v=19$%'`
    ),
  ]
);

export const roles = pgTable("roles", {
  name: roleNameEnum("name").primaryKey(),
  description: text("description").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const userRoles = pgTable(
  "user_roles",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    roleName: roleNameEnum("role_name")
      .notNull()
      .references(() => roles.name, { onDelete: "restrict" }),
    assignedAt: timestamp("assigned_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ name: "user_roles_pkey", columns: [table.userId, table.roleName] }),
    index("user_roles_role_idx").on(table.roleName),
    // Enforces concurrency-safe single-OWNER invariant directly in PostgreSQL.
    uniqueIndex("user_roles_single_owner_uidx")
      .on(table.roleName)
      .where(sql`${table.roleName} = 'OWNER'`),
  ]
);

export const refreshTokenSessions = pgTable(
  "refresh_token_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    familyId: uuid("family_id").notNull(),
    tokenHash: varchar("token_hash", { length: 64 }).notNull(),
    parentSessionId: uuid("parent_session_id").references(
      (): AnyPgColumn => refreshTokenSessions.id,
      { onDelete: "set null" }
    ),
    replacedBySessionId: uuid("replaced_by_session_id").references(
      (): AnyPgColumn => refreshTokenSessions.id,
      { onDelete: "set null" }
    ),
    status: refreshSessionStatusEnum("status").notNull().default("active"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    rotatedAt: timestamp("rotated_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    revocationReason: varchar("revocation_reason", { length: 120 }),
    createdIp: varchar("created_ip", { length: 64 }),
    userAgent: varchar("user_agent", { length: 300 }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("refresh_token_sessions_token_hash_uidx").on(table.tokenHash),
    // Guarantees at most one active refresh token can exist per token family.
    uniqueIndex("refresh_token_sessions_one_active_per_family_uidx")
      .on(table.familyId)
      .where(sql`${table.status} = 'active'`),
    index("refresh_token_sessions_user_status_idx").on(table.userId, table.status),
    index("refresh_token_sessions_family_idx").on(table.familyId),
    index("refresh_token_sessions_expires_idx").on(table.expiresAt),
    check("refresh_token_sessions_hash_len_chk", sql`length(${table.tokenHash}) = 64`),
    check(
      "refresh_token_sessions_expiry_chk",
      sql`${table.expiresAt} > ${table.createdAt}`
    ),
  ]
);

/**
 * Drizzle relational metadata for typed joins.
 */

export const projectCategoriesRelations = relations(projectCategories, ({ many }) => ({
  projects: many(projects),
}));

export const skillsRelations = relations(skills, ({ many }) => ({
  projectSkills: many(projectSkills),
}));

export const projectsRelations = relations(projects, ({ one, many }) => ({
  category: one(projectCategories, {
    fields: [projects.categoryId],
    references: [projectCategories.id],
  }),
  projectSkills: many(projectSkills),
  assets: many(projectAssets),
  presentations: many(projectPresentations),
}));

export const projectSkillsRelations = relations(projectSkills, ({ one }) => ({
  project: one(projects, {
    fields: [projectSkills.projectId],
    references: [projects.id],
  }),
  skill: one(skills, {
    fields: [projectSkills.skillId],
    references: [skills.id],
  }),
}));

export const projectAssetsRelations = relations(projectAssets, ({ one }) => ({
  project: one(projects, {
    fields: [projectAssets.projectId],
    references: [projects.id],
  }),
}));

export const projectPresentationsRelations = relations(
  projectPresentations,
  ({ one }) => ({
    project: one(projects, {
      fields: [projectPresentations.projectId],
      references: [projects.id],
    }),
  })
);

export const educationEntriesRelations = relations(educationEntries, ({ many }) => ({
  supportingDocuments: many(supportingDocuments),
}));

export const supportingDocumentsRelations = relations(supportingDocuments, ({ one }) => ({
  educationEntry: one(educationEntries, {
    fields: [supportingDocuments.educationEntryId],
    references: [educationEntries.id],
  }),
}));

export const usersRelations = relations(users, ({ many }) => ({
  userRoles: many(userRoles),
  refreshTokenSessions: many(refreshTokenSessions),
}));

export const rolesRelations = relations(roles, ({ many }) => ({
  userRoles: many(userRoles),
}));

export const userRolesRelations = relations(userRoles, ({ one }) => ({
  user: one(users, {
    fields: [userRoles.userId],
    references: [users.id],
  }),
  role: one(roles, {
    fields: [userRoles.roleName],
    references: [roles.name],
  }),
}));

export const refreshTokenSessionsRelations = relations(
  refreshTokenSessions,
  ({ one }) => ({
    user: one(users, {
      fields: [refreshTokenSessions.userId],
      references: [users.id],
    }),
    parentSession: one(refreshTokenSessions, {
      fields: [refreshTokenSessions.parentSessionId],
      references: [refreshTokenSessions.id],
      relationName: "session_parent",
    }),
    replacedBySession: one(refreshTokenSessions, {
      fields: [refreshTokenSessions.replacedBySessionId],
      references: [refreshTokenSessions.id],
      relationName: "session_replacement",
    }),
  })
);

/**
 * Canonical TypeScript domain entity types inferred from Drizzle tables.
 */
export type PublicationStatus = (typeof publicationStatusEnum.enumValues)[number];
export type ProjectAssetKind = (typeof projectAssetKindEnum.enumValues)[number];
export type EducationEntryType = (typeof educationEntryTypeEnum.enumValues)[number];
export type MessageStatus = (typeof messageStatusEnum.enumValues)[number];
export type RoleName = (typeof roleNameEnum.enumValues)[number];
export type RefreshSessionStatus = (typeof refreshSessionStatusEnum.enumValues)[number];

export type ProjectCategory = typeof projectCategories.$inferSelect;
export type NewProjectCategory = typeof projectCategories.$inferInsert;
export type Skill = typeof skills.$inferSelect;
export type NewSkill = typeof skills.$inferInsert;
export type Project = typeof projects.$inferSelect;
export type NewProject = typeof projects.$inferInsert;
export type ProjectSkill = typeof projectSkills.$inferSelect;
export type ProjectAsset = typeof projectAssets.$inferSelect;
export type NewProjectAsset = typeof projectAssets.$inferInsert;
export type ProjectPresentation = typeof projectPresentations.$inferSelect;
export type NewProjectPresentation = typeof projectPresentations.$inferInsert;
export type ExperienceEntry = typeof experienceEntries.$inferSelect;
export type NewExperienceEntry = typeof experienceEntries.$inferInsert;
export type EducationEntry = typeof educationEntries.$inferSelect;
export type NewEducationEntry = typeof educationEntries.$inferInsert;
export type SupportingDocument = typeof supportingDocuments.$inferSelect;
export type NewSupportingDocument = typeof supportingDocuments.$inferInsert;
export type PrimaryCv = typeof primaryCv.$inferSelect;
export type NewPrimaryCv = typeof primaryCv.$inferInsert;
export type SiteProfile = typeof siteProfile.$inferSelect;
export type NewSiteProfile = typeof siteProfile.$inferInsert;
export type ContactMessage = typeof contactMessages.$inferSelect;
export type NewContactMessage = typeof contactMessages.$inferInsert;
export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type Role = typeof roles.$inferSelect;
export type UserRole = typeof userRoles.$inferSelect;
export type RefreshTokenSession = typeof refreshTokenSessions.$inferSelect;
export type NewRefreshTokenSession = typeof refreshTokenSessions.$inferInsert;
