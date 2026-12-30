import { z } from "zod";

export const ALLOWED_IMAGE_MIMES = ["image/jpeg", "image/png", "image/webp"] as const;
export const ALLOWED_VIDEO_MIMES = ["video/mp4", "video/webm"] as const;
export const ALLOWED_DOCUMENT_MIMES = ["application/pdf"] as const;

export const ALLOWED_MEDIA_MIMES = [
  ...ALLOWED_IMAGE_MIMES,
  ...ALLOWED_VIDEO_MIMES,
  ...ALLOWED_DOCUMENT_MIMES,
] as const;

export const mediaKindSchema = z.enum(["image", "video", "document", "cv"]);
export type MediaKind = z.infer<typeof mediaKindSchema>;

export const contactSubmissionSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(120),
  email: z.string().trim().email("Please provide a valid email address").max(254),
  subject: z.string().trim().min(2, "Subject must be at least 2 characters").max(180),
  message: z.string().trim().min(10, "Message must be at least 10 characters").max(5000),
});

export type ContactSubmissionInput = z.infer<typeof contactSubmissionSchema>;
