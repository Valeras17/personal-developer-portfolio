import { z } from "zod";

const noControlChars = (label: string) =>
  z
    .string()
    .trim()
    .refine(
      // eslint-disable-next-line no-control-regex
      (val) => !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(val),
      `${label} contains invalid control characters`,
    );

export const cloudDemoStatusValueSchema = z.enum([
  "disabled",
  "connecting",
  "connected",
  "unavailable",
]);

export type CloudDemoStatusValue = z.infer<typeof cloudDemoStatusValueSchema>;

export const cloudDemoStatusResponseSchema = z.object({
  enabled: z.boolean(),
  available: z.boolean(),
  status: cloudDemoStatusValueSchema,
  message: z.string(),
  checkedAt: z.string(),
});

export type CloudDemoStatusResponse = z.infer<typeof cloudDemoStatusResponseSchema>;

export const cloudDemoIdParamSchema = z.object({
  id: z
    .string()
    .trim()
    .regex(/^[0-9a-fA-F]{24}$/, "Invalid cloud demo entry ID"),
});

export const createCloudDemoEntrySchema = z
  .object({
    title: noControlChars("Title").pipe(
      z.string().min(2, "Title must be at least 2 characters").max(120),
    ),
    category: noControlChars("Category").pipe(
      z.string().min(2, "Category must be at least 2 characters").max(60),
    ),
    notes: z
      .string()
      .trim()
      .refine((val) => !val.includes("\0"), "Notes contain invalid characters")
      .pipe(z.string().min(1, "Notes are required").max(2000)),
  })
  .strict();

export type CreateCloudDemoEntryInput = z.infer<typeof createCloudDemoEntrySchema>;

export const updateCloudDemoEntrySchema = z
  .object({
    title: noControlChars("Title")
      .pipe(z.string().min(2, "Title must be at least 2 characters").max(120))
      .optional(),
    category: noControlChars("Category")
      .pipe(z.string().min(2, "Category must be at least 2 characters").max(60))
      .optional(),
    notes: z
      .string()
      .trim()
      .refine((val) => !val.includes("\0"), "Notes contain invalid characters")
      .pipe(z.string().min(1, "Notes are required").max(2000))
      .optional(),
  })
  .strict()
  .refine(
    (data) => data.title !== undefined || data.category !== undefined || data.notes !== undefined,
    "At least one field must be provided for update",
  );

export type UpdateCloudDemoEntryInput = z.infer<typeof updateCloudDemoEntrySchema>;

export const listCloudDemoQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
    category: noControlChars("Category").pipe(z.string().min(1).max(60)).optional(),
  })
  .strict();

export type ListCloudDemoQuery = z.infer<typeof listCloudDemoQuerySchema>;

export interface CloudDemoEntryDto {
  id: string;
  title: string;
  category: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface PaginatedCloudDemoEntriesDto {
  entries: CloudDemoEntryDto[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}
