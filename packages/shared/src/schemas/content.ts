import { z } from "zod";

export const uuidParamSchema = z.object({
  id: z.string().uuid("Invalid resource identifier"),
});

/**
 * Validates external URLs strictly to http: or https: protocols (blocks javascript:/data: XSS).
 */
export const safeHttpUrlSchema = z
  .string()
  .trim()
  .max(512, "URL must be at most 512 characters")
  .refine((val) => {
    try {
      const parsed = new URL(val);
      return parsed.protocol === "http:" || parsed.protocol === "https:";
    } catch {
      return false;
    }
  }, "URL must be a valid http:// or https:// address");

const optionalSafeUrlField = z.preprocess(
  (val) => (val === "" ? undefined : val),
  safeHttpUrlSchema.optional(),
);

export const socialLinksSchema = z
  .object({
    github: optionalSafeUrlField,
    linkedin: optionalSafeUrlField,
    x: optionalSafeUrlField,
    website: optionalSafeUrlField,
  })
  .strict();

export type SocialLinksInput = z.infer<typeof socialLinksSchema>;

const plainTextSeoField = (maxLen: number, label: string) =>
  z
    .string()
    .trim()
    .max(maxLen, `${label} must be at most ${maxLen} characters`)
    .refine((v) => !/[<>]/.test(v), `${label} must not contain raw HTML angle brackets`);

export const upsertProfileSchema = z
  .object({
    fullName: z.string().trim().min(1, "Full name is required").max(120),
    headline: z.string().trim().min(1, "Headline is required").max(200),
    shortSummary: z.string().trim().min(1, "Short summary is required").max(2000),
    aboutContent: z.string().trim().max(20_000).optional(),
    location: z.string().trim().max(120).optional(),
    availabilityText: z.string().trim().max(160).optional(),
    contactEmail: z.string().trim().toLowerCase().email("Invalid contact email").max(254),
    socialLinks: socialLinksSchema.optional(),
    seoTitle: plainTextSeoField(160, "SEO title").optional(),
    seoDescription: plainTextSeoField(320, "SEO description").optional(),
    ogImageMediaId: z.string().uuid().nullable().optional(),
    activeCvMediaId: z.string().uuid().nullable().optional(),
  })
  .strict();

export type UpsertProfileInput = z.infer<typeof upsertProfileSchema>;

export const patchProfileSchema = upsertProfileSchema
  .partial()
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one profile field must be provided.",
  });

export type PatchProfileInput = z.infer<typeof patchProfileSchema>;

export const updateSeoSchema = z
  .object({
    seoTitle: plainTextSeoField(160, "SEO title").optional(),
    seoDescription: plainTextSeoField(320, "SEO description").optional(),
    ogImageMediaId: z.string().uuid().nullable().optional(),
    socialLinks: socialLinksSchema.optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one SEO setting field must be provided.",
  });

export type UpdateSeoInput = z.infer<typeof updateSeoSchema>;

export const createSkillSchema = z
  .object({
    category: z.string().trim().min(1, "Category is required").max(80),
    name: z.string().trim().min(1, "Skill name is required").max(100),
    proficiency: z.string().trim().max(40).optional().default(""),
    sortOrder: z.number().int().min(0, "Sort order must be non-negative").max(10_000).default(0),
  })
  .strict();

export type CreateSkillInput = z.infer<typeof createSkillSchema>;

export const updateSkillSchema = z
  .object({
    category: z.string().trim().min(1, "Category is required").max(80).optional(),
    name: z.string().trim().min(1, "Skill name is required").max(100).optional(),
    proficiency: z.string().trim().max(40).optional(),
    sortOrder: z.number().int().min(0, "Sort order must be non-negative").max(10_000).optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one skill field must be provided.",
  });

export type UpdateSkillInput = z.infer<typeof updateSkillSchema>;

export const reorderSkillsSchema = z
  .object({
    items: z
      .array(
        z
          .object({
            id: z.string().uuid(),
            sortOrder: z.number().int().min(0).max(10_000),
          })
          .strict(),
      )
      .min(1)
      .max(200),
  })
  .strict();

export type ReorderSkillsInput = z.infer<typeof reorderSkillsSchema>;

export interface PublicSeoDto {
  canonicalBaseUrl: string;
  title: string;
  description: string;
  siteName: string;
  ogImageMediaId: string | null;
  socialLinks: SocialLinksInput;
}

export interface PublicProfileDto {
  fullName: string;
  headline: string;
  shortSummary: string;
  location: string;
  availabilityText: string;
  contactEmail: string;
  socialLinks: SocialLinksInput;
  hasCv: boolean;
  activeCvMediaId: string | null;
  seo: PublicSeoDto;
}

export interface PublicAboutDto {
  fullName: string;
  headline: string;
  shortSummary: string;
  aboutContent: string;
  location: string;
  availabilityText: string;
  contactEmail: string;
  socialLinks: SocialLinksInput;
  hasCv: boolean;
  activeCvMediaId: string | null;
}

export interface AdminProfileDto {
  id: string;
  fullName: string;
  headline: string;
  shortSummary: string;
  aboutContent: string;
  location: string;
  availabilityText: string;
  contactEmail: string;
  socialLinks: SocialLinksInput;
  seoTitle: string;
  seoDescription: string;
  ogImageMediaId: string | null;
  activeCvMediaId: string | null;
  updatedAt: string;
}

export interface SkillDto {
  id: string;
  category: string;
  name: string;
  proficiency: string;
  sortOrder: number;
}
