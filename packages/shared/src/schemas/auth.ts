import { z } from "zod";

export const loginRequestSchema = z
  .object({
    identifier: z.string().trim().min(1, "Username or email is required").max(254),
    password: z.string().min(1, "Password is required").max(128),
    totpCode: z.string().trim().max(16).optional(),
    recoveryCode: z.string().trim().max(32).optional(),
  })
  .refine((data) => !(data.totpCode && data.recoveryCode), {
    message: "Provide either a TOTP code or a recovery code, not both.",
  });

export type LoginRequestInput = z.infer<typeof loginRequestSchema>;

export const verifyTwoFactorRequestSchema = z
  .object({
    totpCode: z.string().trim().min(1).max(16).optional(),
    recoveryCode: z.string().trim().min(1).max(32).optional(),
  })
  .refine((data) => Boolean(data.totpCode) !== Boolean(data.recoveryCode), {
    message: "Provide exactly one second factor: totpCode or recoveryCode.",
  });

export type VerifyTwoFactorRequestInput = z.infer<typeof verifyTwoFactorRequestSchema>;

export const authOwnerPublicSchema = z.object({
  id: z.string().uuid(),
  username: z.string(),
  email: z.string().email(),
});

export const authMeResponseSchema = z.object({
  authenticated: z.literal(true),
  owner: authOwnerPublicSchema,
  session: z.object({
    expiresAt: z.string(),
  }),
});

export type AuthMeResponse = z.infer<typeof authMeResponseSchema>;

export const csrfTokenResponseSchema = z.object({
  csrfToken: z.string().min(32),
});

export type CsrfTokenResponse = z.infer<typeof csrfTokenResponseSchema>;
