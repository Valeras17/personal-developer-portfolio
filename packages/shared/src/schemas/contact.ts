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

export const contactSubmissionSchema = z
  .object({
    name: noControlChars("Name").pipe(
      z.string().min(2, "Name must be at least 2 characters").max(120),
    ),
    email: z.string().trim().toLowerCase().email("Please provide a valid email address").max(254),
    subject: noControlChars("Subject").pipe(
      z.string().min(2, "Subject must be at least 2 characters").max(180),
    ),
    message: z
      .string()
      .trim()
      .refine((val) => !val.includes("\0"), "Message contains invalid characters")
      .pipe(z.string().min(10, "Message must be at least 10 characters").max(5000)),
    // Optional invisible honeypot field; legitimate visitors leave it empty or omitted.
    website: z.string().max(200).optional(),
  })
  .strict();

export type ContactSubmissionInput = z.infer<typeof contactSubmissionSchema>;

export const adminContactListQuerySchema = z
  .object({
    isRead: z
      .enum(["true", "false"])
      .optional()
      .transform((v) => (v === undefined ? undefined : v === "true")),
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();

export type AdminContactListQuery = z.infer<typeof adminContactListQuerySchema>;

export const updateContactMessageSchema = z
  .object({
    isRead: z.boolean(),
  })
  .strict();

export type UpdateContactMessageInput = z.infer<typeof updateContactMessageSchema>;

export interface ContactMessageDto {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}

export interface PaginatedContactMessagesDto {
  messages: ContactMessageDto[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
  unreadCount: number;
}
