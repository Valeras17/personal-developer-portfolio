import { z } from "zod";
import { mediaKindSchema, type MediaKind } from "./domain.js";
import type { PublicMediaMetadataDto } from "./projects.js";

export const uploadMediaFieldsSchema = z
  .object({
    kind: z.enum(["image", "video", "document"]).optional(),
    projectId: z.string().uuid("Invalid project ID").optional(),
    altText: z.string().trim().max(300, "Alt text must be at most 300 characters").optional(),
    caption: z.string().trim().max(500, "Caption must be at most 500 characters").optional(),
    sortOrder: z.coerce
      .number()
      .int()
      .min(0, "Sort order must be non-negative")
      .max(10_000)
      .optional(),
  })
  .strict();

export type UploadMediaFieldsInput = z.infer<typeof uploadMediaFieldsSchema>;

export const updateMediaMetadataSchema = z
  .object({
    altText: z.string().trim().max(300, "Alt text must be at most 300 characters").optional(),
    caption: z.string().trim().max(500, "Caption must be at most 500 characters").optional(),
    sortOrder: z.number().int().min(0, "Sort order must be non-negative").max(10_000).optional(),
    projectId: z.string().uuid("Invalid project ID").nullable().optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one media metadata field must be provided.",
  });

export type UpdateMediaMetadataInput = z.infer<typeof updateMediaMetadataSchema>;

export const adminMediaListQuerySchema = z
  .object({
    kind: mediaKindSchema.optional(),
    projectId: z.string().uuid("Invalid project ID").optional(),
  })
  .strict();

export type AdminMediaListQuery = z.infer<typeof adminMediaListQuerySchema>;

export interface AdminMediaAssetDto extends PublicMediaMetadataDto {
  kind: MediaKind;
  projectId: string | null;
  isActiveCv: boolean;
  isOgImage: boolean;
  createdAt: string;
  updatedAt: string;
}
