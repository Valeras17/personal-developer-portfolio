import { z } from "zod";
import { CmsError } from "./types.js";

const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
const ISO_DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/u;

export const uuidParamSchema = z.object({
  id: z.string().uuid(),
});

/**
 * Validates that an external link is strictly `http:` or `https:` with no embedded credentials,
 * rejecting `javascript:`, `data:`, `vbscript:`, or malformed URLs.
 */
function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return false;
    }
    if (parsed.username !== "" || parsed.password !== "") {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function isValidCalendarDate(raw: string): boolean {
  const match = ISO_DATE_REGEX.exec(raw);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

const optionalNullableTrimmed = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v.length === 0 ? null : v))
    .nullable()
    .optional();

const optionalNullableSafeUrl = (max = 500) =>
  z
    .union([z.string().trim().max(max), z.null()])
    .optional()
    .transform((v) => (v === "" ? null : v))
    .refine((v) => v === undefined || v === null || isSafeHttpUrl(v), {
      message: "Must be a valid http(s) URL without credentials",
    });

const isoDateString = z
  .string()
  .trim()
  .refine(isValidCalendarDate, { message: "Must be a valid YYYY-MM-DD calendar date" });

const optionalNullableIsoDate = z
  .union([z.string().trim(), z.null()])
  .optional()
  .transform((v) => (v === "" ? null : v))
  .refine((v) => v === undefined || v === null || isValidCalendarDate(v), {
    message: "Must be a valid YYYY-MM-DD calendar date",
  });

const slugField = (max: number) =>
  z
    .string()
    .trim()
    .toLowerCase()
    .min(1)
    .max(max)
    .regex(SLUG_REGEX, "Slug must contain lowercase letters, digits, and single hyphens only");

export const publicationStatusSchema = z.enum(["draft", "published"]);
export const educationEntryTypeSchema = z.enum(["degree", "course", "certification", "award"]);

export const statusFilterQuerySchema = z.object({
  status: publicationStatusSchema.optional(),
});

// =========================================================================
// Project Categories
// =========================================================================

export const createProjectCategorySchema = z
  .object({
    slug: slugField(120),
    name: z.string().trim().min(1).max(120),
    description: optionalNullableTrimmed(2000),
    sortOrder: z.number().int().min(-10000).max(10000).optional(),
  })
  .strict();

export const updateProjectCategorySchema = z
  .object({
    slug: slugField(120).optional(),
    name: z.string().trim().min(1).max(120).optional(),
    description: optionalNullableTrimmed(2000),
    sortOrder: z.number().int().min(-10000).max(10000).optional(),
  })
  .strict()
  .refine((obj) => Object.keys(obj).length > 0, "At least one field must be provided");

// =========================================================================
// Skills
// =========================================================================

export const createSkillSchema = z
  .object({
    slug: slugField(120),
    name: z.string().trim().min(1).max(120),
    groupName: optionalNullableTrimmed(120),
    sortOrder: z.number().int().min(-10000).max(10000).optional(),
  })
  .strict();

export const updateSkillSchema = z
  .object({
    slug: slugField(120).optional(),
    name: z.string().trim().min(1).max(120).optional(),
    groupName: optionalNullableTrimmed(120),
    sortOrder: z.number().int().min(-10000).max(10000).optional(),
  })
  .strict()
  .refine((obj) => Object.keys(obj).length > 0, "At least one field must be provided");

// =========================================================================
// Projects
// =========================================================================

export const createProjectSchema = z
  .object({
    slug: slugField(160),
    title: z.string().trim().min(1).max(200),
    summary: z.string().trim().min(1).max(2000),
    description: z.string().trim().min(1).max(50000),
    categoryId: z.string().uuid().nullable().optional(),
    skillIds: z.array(z.string().uuid()).max(50).optional(),
    publicationStatus: publicationStatusSchema.optional(),
    githubUrl: optionalNullableSafeUrl(500),
    liveDemoUrl: optionalNullableSafeUrl(500),
    seoTitle: optionalNullableTrimmed(200),
    seoDescription: optionalNullableTrimmed(320),
    featured: z.boolean().optional(),
    sortOrder: z.number().int().min(-10000).max(10000).optional(),
  })
  .strict();

export const updateProjectSchema = z
  .object({
    slug: slugField(160).optional(),
    title: z.string().trim().min(1).max(200).optional(),
    summary: z.string().trim().min(1).max(2000).optional(),
    description: z.string().trim().min(1).max(50000).optional(),
    categoryId: z.string().uuid().nullable().optional(),
    skillIds: z.array(z.string().uuid()).max(50).optional(),
    publicationStatus: publicationStatusSchema.optional(),
    githubUrl: optionalNullableSafeUrl(500),
    liveDemoUrl: optionalNullableSafeUrl(500),
    seoTitle: optionalNullableTrimmed(200),
    seoDescription: optionalNullableTrimmed(320),
    featured: z.boolean().optional(),
    sortOrder: z.number().int().min(-10000).max(10000).optional(),
  })
  .strict()
  .refine((obj) => Object.keys(obj).length > 0, "At least one field must be provided");

// =========================================================================
// Experience Entries
// =========================================================================

export const createExperienceSchema = z
  .object({
    roleTitle: z.string().trim().min(1).max(200),
    organization: z.string().trim().min(1).max(200),
    location: optionalNullableTrimmed(160),
    summary: z.string().trim().min(1).max(10000),
    startDate: isoDateString,
    endDate: optionalNullableIsoDate,
    publicationStatus: publicationStatusSchema.optional(),
    sortOrder: z.number().int().min(-10000).max(10000).optional(),
  })
  .strict()
  .refine((v) => !v.endDate || v.endDate >= v.startDate, {
    message: "endDate must be on or after startDate",
  });

export const updateExperienceSchema = z
  .object({
    roleTitle: z.string().trim().min(1).max(200).optional(),
    organization: z.string().trim().min(1).max(200).optional(),
    location: optionalNullableTrimmed(160),
    summary: z.string().trim().min(1).max(10000).optional(),
    startDate: isoDateString.optional(),
    endDate: optionalNullableIsoDate,
    publicationStatus: publicationStatusSchema.optional(),
    sortOrder: z.number().int().min(-10000).max(10000).optional(),
  })
  .strict()
  .refine((obj) => Object.keys(obj).length > 0, "At least one field must be provided");

// =========================================================================
// Education Entries
// =========================================================================

export const createEducationSchema = z
  .object({
    entryType: educationEntryTypeSchema,
    title: z.string().trim().min(1).max(200),
    institution: z.string().trim().min(1).max(200),
    description: optionalNullableTrimmed(10000),
    startDate: optionalNullableIsoDate,
    endDate: optionalNullableIsoDate,
    credentialUrl: optionalNullableSafeUrl(500),
    publicationStatus: publicationStatusSchema.optional(),
    sortOrder: z.number().int().min(-10000).max(10000).optional(),
  })
  .strict()
  .refine((v) => !v.startDate || !v.endDate || v.endDate >= v.startDate, {
    message: "endDate must be on or after startDate",
  });

export const updateEducationSchema = z
  .object({
    entryType: educationEntryTypeSchema.optional(),
    title: z.string().trim().min(1).max(200).optional(),
    institution: z.string().trim().min(1).max(200).optional(),
    description: optionalNullableTrimmed(10000),
    startDate: optionalNullableIsoDate,
    endDate: optionalNullableIsoDate,
    credentialUrl: optionalNullableSafeUrl(500),
    publicationStatus: publicationStatusSchema.optional(),
    sortOrder: z.number().int().min(-10000).max(10000).optional(),
  })
  .strict()
  .refine((obj) => Object.keys(obj).length > 0, "At least one field must be provided");

// =========================================================================
// Site Profile (Singleton)
// =========================================================================

export const upsertSiteProfileSchema = z
  .object({
    siteTitle: z.string().trim().min(1).max(160),
    headline: z.string().trim().min(1).max(240),
    intro: z.string().trim().min(1).max(5000),
    aboutHeading: z.string().trim().min(1).max(200),
    aboutBio: z.string().trim().min(1).max(20000),
    defaultSeoDescription: z.string().trim().min(1).max(320),
    githubUrl: optionalNullableSafeUrl(500),
    linkedinUrl: optionalNullableSafeUrl(500),
    contactEmail: z
      .union([z.string().trim().max(254), z.null()])
      .optional()
      .transform((v) => (v === "" ? null : v))
      .refine(
        (v) => v === undefined || v === null || z.string().email().safeParse(v).success,
        { message: "Must be a valid contact email address" }
      ),
  })
  .strict();

export function parseUuidParam(params: unknown): string {
  const parsed = uuidParamSchema.safeParse(params);
  if (!parsed.success) {
    throw new CmsError(400, "INVALID_ID", "Invalid resource identifier");
  }
  return parsed.data.id;
}

export function parseBody<T extends z.ZodTypeAny>(schema: T, body: unknown): z.infer<T> {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    const detail = firstIssue
      ? `${firstIssue.path.join(".") || "body"}: ${firstIssue.message}`
      : "Invalid request payload";
    throw new CmsError(400, "VALIDATION_ERROR", detail);
  }
  return parsed.data;
}
