import fs from "node:fs";
import { asc, eq, inArray } from "drizzle-orm";
import type {
  AdminProfileDto,
  CreateSkillInput,
  MediaKind,
  PatchProfileInput,
  PublicAboutDto,
  PublicProfileDto,
  PublicSeoDto,
  ReorderSkillsInput,
  SkillDto,
  SocialLinksInput,
  UpdateSeoInput,
  UpdateSkillInput,
  UpsertProfileInput,
} from "@portfolio/shared";
import type { AppDatabase } from "../../db/client.js";
import { isPgUniqueViolation } from "../../db/pg-errors.js";
import { mediaAssets, siteProfile, skills } from "../../db/schema.js";
import { AppError } from "../../middleware/error-handler.js";

const SINGLETON_KEY = "default";
const DEFAULT_SEO_TITLE = "Personal Developer Portfolio";
const DEFAULT_SEO_DESCRIPTION =
  "Full-Stack developer portfolio showcasing engineering projects, technical skills, and contact details.";

function sanitizeSocialLinks(links: SocialLinksInput | null | undefined): SocialLinksInput {
  if (!links) {
    return {};
  }
  const clean: SocialLinksInput = {};
  if (links.github) clean.github = links.github;
  if (links.linkedin) clean.linkedin = links.linkedin;
  if (links.x) clean.x = links.x;
  if (links.website) clean.website = links.website;
  return clean;
}

function parseHttpOrigin(raw: string | undefined): URL | null {
  if (!raw || !raw.trim()) {
    return null;
  }
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function isLoopbackHostname(hostname: string): boolean {
  return (
    hostname === "127.0.0.1" ||
    hostname === "localhost" ||
    hostname === "::1" ||
    hostname === "[::1]"
  );
}

export interface ContentServiceOptions {
  publicSiteUrl: string;
  publicSiteUrlFile?: string;
}

export class ContentService {
  private readonly db: AppDatabase;
  private readonly publicSiteUrl: string;
  private readonly publicSiteUrlFile?: string;

  constructor(db: AppDatabase, options: ContentServiceOptions) {
    this.db = db;
    this.publicSiteUrl = new URL(options.publicSiteUrl).origin;
    this.publicSiteUrlFile = options.publicSiteUrlFile?.trim() || undefined;
  }

  private resolveCanonicalBaseUrl(): string {
    const configured = parseHttpOrigin(this.publicSiteUrl);
    if (configured && !isLoopbackHostname(configured.hostname)) {
      return configured.origin;
    }

    if (this.publicSiteUrlFile) {
      try {
        const firstLine = fs.readFileSync(this.publicSiteUrlFile, "utf8").split(/\r?\n/, 1)[0];
        const runtimeOrigin = parseHttpOrigin(firstLine);
        if (runtimeOrigin) {
          return runtimeOrigin.origin;
        }
      } catch {
        // Ignore unreadable or missing tunnel URL file and fall back safely.
      }
    }

    return configured?.origin ?? this.publicSiteUrl;
  }

  private async validateProfileMediaReferences(refs: {
    ogImageMediaId?: string | null;
    activeCvMediaId?: string | null;
  }): Promise<void> {
    const ids = Array.from(
      new Set(
        [refs.ogImageMediaId, refs.activeCvMediaId].filter(
          (id): id is string => typeof id === "string",
        ),
      ),
    );
    if (ids.length === 0) {
      return;
    }

    const found = await this.db
      .select({ id: mediaAssets.id, kind: mediaAssets.kind })
      .from(mediaAssets)
      .where(inArray(mediaAssets.id, ids));

    if (found.length !== ids.length) {
      throw new AppError(
        400,
        "INVALID_MEDIA_REFERENCE",
        "One or more referenced media assets do not exist.",
      );
    }

    const kindMap = new Map<string, MediaKind>(found.map((row) => [row.id, row.kind]));

    if (typeof refs.ogImageMediaId === "string" && kindMap.get(refs.ogImageMediaId) !== "image") {
      throw new AppError(
        400,
        "INVALID_MEDIA_KIND",
        "Open Graph image must reference an image media asset.",
      );
    }

    if (typeof refs.activeCvMediaId === "string" && kindMap.get(refs.activeCvMediaId) !== "cv") {
      throw new AppError(400, "INVALID_MEDIA_KIND", "Active CV must reference a CV media asset.");
    }
  }

  private async fetchSingletonProfileRow() {
    const rows = await this.db
      .select()
      .from(siteProfile)
      .where(eq(siteProfile.singletonKey, SINGLETON_KEY))
      .limit(1);
    return rows[0] ?? null;
  }

  private toPublicSeo(row: typeof siteProfile.$inferSelect | null): PublicSeoDto {
    const canonicalBaseUrl = this.resolveCanonicalBaseUrl();
    if (!row) {
      return {
        canonicalBaseUrl,
        title: DEFAULT_SEO_TITLE,
        description: DEFAULT_SEO_DESCRIPTION,
        siteName: DEFAULT_SEO_TITLE,
        ogImageMediaId: null,
        socialLinks: {},
      };
    }

    const fallbackTitle = row.fullName ? `${row.fullName} — ${row.headline}` : DEFAULT_SEO_TITLE;
    return {
      canonicalBaseUrl,
      title: row.seoTitle || fallbackTitle,
      description: row.seoDescription || row.shortSummary || DEFAULT_SEO_DESCRIPTION,
      siteName: row.fullName || DEFAULT_SEO_TITLE,
      ogImageMediaId: row.ogImageMediaId ?? null,
      socialLinks: sanitizeSocialLinks(row.socialLinks),
    };
  }

  private toAdminProfile(row: typeof siteProfile.$inferSelect): AdminProfileDto {
    return {
      id: row.id,
      fullName: row.fullName,
      headline: row.headline,
      shortSummary: row.shortSummary,
      aboutContent: row.aboutContent,
      location: row.location,
      availabilityText: row.availabilityText,
      contactEmail: row.contactEmail,
      socialLinks: sanitizeSocialLinks(row.socialLinks),
      seoTitle: row.seoTitle,
      seoDescription: row.seoDescription,
      ogImageMediaId: row.ogImageMediaId ?? null,
      activeCvMediaId: row.activeCvMediaId ?? null,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private toSkillDto(row: typeof skills.$inferSelect): SkillDto {
    return {
      id: row.id,
      category: row.category,
      name: row.name,
      proficiency: row.proficiency,
      sortOrder: row.sortOrder,
    };
  }

  // ---------------------------------------------------------------------------
  // Public Profile, About, SEO
  // ---------------------------------------------------------------------------

  public async getPublicProfile(): Promise<{
    initialized: boolean;
    profile: PublicProfileDto | null;
  }> {
    const row = await this.fetchSingletonProfileRow();
    if (!row) {
      return { initialized: false, profile: null };
    }

    return {
      initialized: true,
      profile: {
        fullName: row.fullName,
        headline: row.headline,
        shortSummary: row.shortSummary,
        location: row.location,
        availabilityText: row.availabilityText,
        contactEmail: row.contactEmail,
        socialLinks: sanitizeSocialLinks(row.socialLinks),
        hasCv: row.activeCvMediaId !== null,
        activeCvMediaId: row.activeCvMediaId ?? null,
        seo: this.toPublicSeo(row),
      },
    };
  }

  public async getPublicAbout(): Promise<{ initialized: boolean; about: PublicAboutDto | null }> {
    const row = await this.fetchSingletonProfileRow();
    if (!row) {
      return { initialized: false, about: null };
    }

    return {
      initialized: true,
      about: {
        fullName: row.fullName,
        headline: row.headline,
        shortSummary: row.shortSummary,
        aboutContent: row.aboutContent,
        location: row.location,
        availabilityText: row.availabilityText,
        contactEmail: row.contactEmail,
        socialLinks: sanitizeSocialLinks(row.socialLinks),
        hasCv: row.activeCvMediaId !== null,
        activeCvMediaId: row.activeCvMediaId ?? null,
      },
    };
  }

  public async getPublicSeo(): Promise<PublicSeoDto> {
    const row = await this.fetchSingletonProfileRow();
    return this.toPublicSeo(row);
  }

  // ---------------------------------------------------------------------------
  // Admin Profile & SEO
  // ---------------------------------------------------------------------------

  public async getAdminProfile(): Promise<{
    initialized: boolean;
    profile: AdminProfileDto | null;
  }> {
    const row = await this.fetchSingletonProfileRow();
    return {
      initialized: row !== null,
      profile: row ? this.toAdminProfile(row) : null,
    };
  }

  public async upsertProfile(input: UpsertProfileInput): Promise<AdminProfileDto> {
    await this.validateProfileMediaReferences({
      ogImageMediaId: input.ogImageMediaId,
      activeCvMediaId: input.activeCvMediaId,
    });

    const existing = await this.fetchSingletonProfileRow();
    const now = new Date();

    const insertValues = {
      singletonKey: SINGLETON_KEY,
      fullName: input.fullName,
      headline: input.headline,
      shortSummary: input.shortSummary,
      aboutContent: input.aboutContent ?? existing?.aboutContent ?? "",
      location: input.location ?? existing?.location ?? "",
      availabilityText: input.availabilityText ?? existing?.availabilityText ?? "",
      contactEmail: input.contactEmail,
      socialLinks:
        input.socialLinks !== undefined
          ? sanitizeSocialLinks(input.socialLinks)
          : sanitizeSocialLinks(existing?.socialLinks),
      seoTitle: input.seoTitle ?? existing?.seoTitle ?? "",
      seoDescription: input.seoDescription ?? existing?.seoDescription ?? "",
      ogImageMediaId:
        input.ogImageMediaId !== undefined
          ? input.ogImageMediaId
          : (existing?.ogImageMediaId ?? null),
      activeCvMediaId:
        input.activeCvMediaId !== undefined
          ? input.activeCvMediaId
          : (existing?.activeCvMediaId ?? null),
      createdAt: now,
      updatedAt: now,
    };

    const [saved] = await this.db
      .insert(siteProfile)
      .values(insertValues)
      .onConflictDoUpdate({
        target: siteProfile.singletonKey,
        set: {
          fullName: insertValues.fullName,
          headline: insertValues.headline,
          shortSummary: insertValues.shortSummary,
          aboutContent: insertValues.aboutContent,
          location: insertValues.location,
          availabilityText: insertValues.availabilityText,
          contactEmail: insertValues.contactEmail,
          socialLinks: insertValues.socialLinks,
          seoTitle: insertValues.seoTitle,
          seoDescription: insertValues.seoDescription,
          ogImageMediaId: insertValues.ogImageMediaId,
          activeCvMediaId: insertValues.activeCvMediaId,
          updatedAt: now,
        },
      })
      .returning();

    if (!saved) {
      throw new Error("Failed to save site profile.");
    }

    return this.toAdminProfile(saved);
  }

  public async patchProfile(input: PatchProfileInput): Promise<AdminProfileDto> {
    const existing = await this.fetchSingletonProfileRow();
    if (!existing) {
      throw new AppError(
        404,
        "PROFILE_NOT_INITIALIZED",
        "Site profile has not been initialized yet. Use PUT /api/admin/profile to create it first.",
      );
    }

    await this.validateProfileMediaReferences({
      ogImageMediaId: input.ogImageMediaId,
      activeCvMediaId: input.activeCvMediaId,
    });

    const updateSet: Partial<typeof siteProfile.$inferInsert> = {
      updatedAt: new Date(),
    };

    if (input.fullName !== undefined) updateSet.fullName = input.fullName;
    if (input.headline !== undefined) updateSet.headline = input.headline;
    if (input.shortSummary !== undefined) updateSet.shortSummary = input.shortSummary;
    if (input.aboutContent !== undefined) updateSet.aboutContent = input.aboutContent;
    if (input.location !== undefined) updateSet.location = input.location;
    if (input.availabilityText !== undefined) updateSet.availabilityText = input.availabilityText;
    if (input.contactEmail !== undefined) updateSet.contactEmail = input.contactEmail;
    if (input.socialLinks !== undefined) {
      updateSet.socialLinks = sanitizeSocialLinks(input.socialLinks);
    }
    if (input.seoTitle !== undefined) updateSet.seoTitle = input.seoTitle;
    if (input.seoDescription !== undefined) updateSet.seoDescription = input.seoDescription;
    if (input.ogImageMediaId !== undefined) updateSet.ogImageMediaId = input.ogImageMediaId;
    if (input.activeCvMediaId !== undefined) updateSet.activeCvMediaId = input.activeCvMediaId;

    const [updated] = await this.db
      .update(siteProfile)
      .set(updateSet)
      .where(eq(siteProfile.id, existing.id))
      .returning();

    if (!updated) {
      throw new Error("Failed to update site profile.");
    }

    return this.toAdminProfile(updated);
  }

  public async getAdminSeo(): Promise<{
    initialized: boolean;
    seo: {
      canonicalBaseUrl: string;
      seoTitle: string;
      seoDescription: string;
      ogImageMediaId: string | null;
      socialLinks: SocialLinksInput;
    };
  }> {
    const row = await this.fetchSingletonProfileRow();
    return {
      initialized: row !== null,
      seo: {
        canonicalBaseUrl: this.resolveCanonicalBaseUrl(),
        seoTitle: row?.seoTitle ?? "",
        seoDescription: row?.seoDescription ?? "",
        ogImageMediaId: row?.ogImageMediaId ?? null,
        socialLinks: sanitizeSocialLinks(row?.socialLinks),
      },
    };
  }

  public async updateSeo(input: UpdateSeoInput): Promise<{
    canonicalBaseUrl: string;
    seoTitle: string;
    seoDescription: string;
    ogImageMediaId: string | null;
    socialLinks: SocialLinksInput;
  }> {
    const existing = await this.fetchSingletonProfileRow();
    if (!existing) {
      throw new AppError(
        404,
        "PROFILE_NOT_INITIALIZED",
        "Site profile must be initialized before updating SEO settings.",
      );
    }

    await this.validateProfileMediaReferences({ ogImageMediaId: input.ogImageMediaId });

    const updateSet: Partial<typeof siteProfile.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (input.seoTitle !== undefined) updateSet.seoTitle = input.seoTitle;
    if (input.seoDescription !== undefined) updateSet.seoDescription = input.seoDescription;
    if (input.ogImageMediaId !== undefined) updateSet.ogImageMediaId = input.ogImageMediaId;
    if (input.socialLinks !== undefined) {
      updateSet.socialLinks = sanitizeSocialLinks(input.socialLinks);
    }

    const [updated] = await this.db
      .update(siteProfile)
      .set(updateSet)
      .where(eq(siteProfile.id, existing.id))
      .returning();

    if (!updated) {
      throw new Error("Failed to update SEO settings.");
    }

    return {
      canonicalBaseUrl: this.resolveCanonicalBaseUrl(),
      seoTitle: updated.seoTitle,
      seoDescription: updated.seoDescription,
      ogImageMediaId: updated.ogImageMediaId ?? null,
      socialLinks: sanitizeSocialLinks(updated.socialLinks),
    };
  }

  // ---------------------------------------------------------------------------
  // Public & Admin Skills
  // ---------------------------------------------------------------------------

  public async listSkills(): Promise<{
    skills: SkillDto[];
    categories: { category: string; skills: SkillDto[] }[];
  }> {
    const rows = await this.db
      .select()
      .from(skills)
      .orderBy(asc(skills.category), asc(skills.sortOrder), asc(skills.name));

    const list = rows.map((row) => this.toSkillDto(row));
    const groupedMap = new Map<string, SkillDto[]>();

    for (const skill of list) {
      const bucket = groupedMap.get(skill.category);
      if (bucket) {
        bucket.push(skill);
      } else {
        groupedMap.set(skill.category, [skill]);
      }
    }

    const categories = Array.from(groupedMap.entries()).map(([category, items]) => ({
      category,
      skills: items,
    }));

    return { skills: list, categories };
  }

  public async createSkill(input: CreateSkillInput): Promise<SkillDto> {
    try {
      const now = new Date();
      const [created] = await this.db
        .insert(skills)
        .values({
          category: input.category,
          name: input.name,
          proficiency: input.proficiency,
          sortOrder: input.sortOrder,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      if (!created) {
        throw new Error("Failed to create skill.");
      }

      return this.toSkillDto(created);
    } catch (error) {
      if (isPgUniqueViolation(error)) {
        throw new AppError(
          409,
          "DUPLICATE_SKILL",
          "A skill with this name already exists in the selected category.",
        );
      }
      throw error;
    }
  }

  public async updateSkill(id: string, input: UpdateSkillInput): Promise<SkillDto> {
    const updateSet: Partial<typeof skills.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (input.category !== undefined) updateSet.category = input.category;
    if (input.name !== undefined) updateSet.name = input.name;
    if (input.proficiency !== undefined) updateSet.proficiency = input.proficiency;
    if (input.sortOrder !== undefined) updateSet.sortOrder = input.sortOrder;

    try {
      const [updated] = await this.db
        .update(skills)
        .set(updateSet)
        .where(eq(skills.id, id))
        .returning();

      if (!updated) {
        throw new AppError(404, "NOT_FOUND", "Skill not found.");
      }

      return this.toSkillDto(updated);
    } catch (error) {
      if (isPgUniqueViolation(error)) {
        throw new AppError(
          409,
          "DUPLICATE_SKILL",
          "A skill with this name already exists in the selected category.",
        );
      }
      throw error;
    }
  }

  public async reorderSkills(input: ReorderSkillsInput): Promise<SkillDto[]> {
    const ids = Array.from(new Set(input.items.map((item) => item.id)));
    if (ids.length !== input.items.length) {
      throw new AppError(400, "DUPLICATE_IDS", "Duplicate skill IDs in reorder payload.");
    }

    await this.db.transaction(async (tx) => {
      const existing = await tx
        .select({ id: skills.id })
        .from(skills)
        .where(inArray(skills.id, ids));

      if (existing.length !== ids.length) {
        throw new AppError(404, "NOT_FOUND", "One or more skills to reorder do not exist.");
      }

      const now = new Date();
      for (const item of input.items) {
        await tx
          .update(skills)
          .set({ sortOrder: item.sortOrder, updatedAt: now })
          .where(eq(skills.id, item.id));
      }
    });

    const result = await this.listSkills();
    return result.skills;
  }

  public async deleteSkill(id: string): Promise<{ id: string }> {
    const [deleted] = await this.db
      .delete(skills)
      .where(eq(skills.id, id))
      .returning({ id: skills.id });

    if (!deleted) {
      throw new AppError(404, "NOT_FOUND", "Skill not found.");
    }

    return deleted;
  }
}
