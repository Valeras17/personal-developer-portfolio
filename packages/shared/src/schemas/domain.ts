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
