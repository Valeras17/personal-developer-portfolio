import { z } from "zod";
import { safeHttpUrlSchema } from "./content.js";
import { mediaKindSchema } from "./domain.js";

export const projectStatusSchema = z.enum(["draft", "published"]);
export type ProjectStatus = z.infer<typeof projectStatusSchema>;

export const projectSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(2, "Slug must be at least 2 characters")
  .max(120, "Slug must be at most 120 characters")
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    "Slug must contain only lowercase letters, numbers, and single hyphens",
  );

export const projectSlugParamSchema = z.object({
  slug: projectSlugSchema,
});

const nullableSafeUrlField = z.preprocess(
  (val) => (val === "" ? null : val),
  safeHttpUrlSchema.nullable().optional(),
);

const technologiesSchema = z
  .array(z.string().trim().min(1).max(60))
  .max(30, "At most 30 technologies are allowed")
  .transform((arr) => Array.from(new Set(arr)));

export const createProjectSchema = z
  .object({
    slug: projectSlugSchema,
    title: z.string().trim().min(2, "Title must be at least 2 characters").max(180),
    summary: z.string().trim().min(5, "Summary must be at least 5 characters").max(1000),
    purpose: z.string().trim().max(10_000).optional().default(""),
    challenges: z.string().trim().max(10_000).optional().default(""),
    implementation: z.string().trim().max(20_000).optional().default(""),
    technologies: technologiesSchema.optional().default([]),
    repoUrl: nullableSafeUrlField,
    liveUrl: nullableSafeUrlField,
    status: projectStatusSchema.optional().default("draft"),
    featured: z.boolean().optional().default(false),
    sortOrder: z.number().int().min(0, "Sort order must be non-negative").max(10_000).default(0),
  })
  .strict();

export type CreateProjectInput = z.infer<typeof createProjectSchema>;

export const updateProjectSchema = z
  .object({
    slug: projectSlugSchema.optional(),
    title: z.string().trim().min(2, "Title must be at least 2 characters").max(180).optional(),
    summary: z.string().trim().min(5, "Summary must be at least 5 characters").max(1000).optional(),
    purpose: z.string().trim().max(10_000).optional(),
    challenges: z.string().trim().max(10_000).optional(),
    implementation: z.string().trim().max(20_000).optional(),
    technologies: technologiesSchema.optional(),
    repoUrl: nullableSafeUrlField,
    liveUrl: nullableSafeUrlField,
    status: projectStatusSchema.optional(),
    featured: z.boolean().optional(),
    sortOrder: z.number().int().min(0, "Sort order must be non-negative").max(10_000).optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one project field must be provided.",
  });

export type UpdateProjectInput = z.infer<typeof updateProjectSchema>;

export const publicProjectsQuerySchema = z
  .object({
    featured: z
      .enum(["true", "false"])
      .optional()
      .transform((v) => (v === undefined ? undefined : v === "true")),
    technology: z.string().trim().min(1).max(60).optional(),
  })
  .strict();

export type PublicProjectsQuery = z.infer<typeof publicProjectsQuerySchema>;

export const adminProjectsQuerySchema = z
  .object({
    status: projectStatusSchema.optional(),
  })
  .strict();

export type AdminProjectsQuery = z.infer<typeof adminProjectsQuerySchema>;

export const associateProjectMediaSchema = z
  .object({
    mediaIds: z.array(z.string().uuid()).max(50),
  })
  .strict();

export type AssociateProjectMediaInput = z.infer<typeof associateProjectMediaSchema>;

export const publicMediaMetadataSchema = z.object({
  id: z.string().uuid(),
  kind: mediaKindSchema,
  originalFilename: z.string(),
  mimeType: z.string(),
  sizeBytes: z.number().int().min(0),
  altText: z.string(),
  caption: z.string(),
  sortOrder: z.number().int().min(0),
});

export type PublicMediaMetadataDto = z.infer<typeof publicMediaMetadataSchema>;

export interface PublicProjectSummaryDto {
  id: string;
  slug: string;
  title: string;
  summary: string;
  technologies: string[];
  repoUrl: string | null;
  liveUrl: string | null;
  featured: boolean;
  sortOrder: number;
  publishedAt: string | null;
  media: PublicMediaMetadataDto[];
}

export interface PublicProjectDetailDto extends PublicProjectSummaryDto {
  purpose: string;
  challenges: string;
  implementation: string;
}

export interface AdminProjectDto extends PublicProjectDetailDto {
  status: ProjectStatus;
  createdAt: string;
  updatedAt: string;
}
