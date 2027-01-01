import { z } from "zod";

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    API_HOST: z.string().default("127.0.0.1"),
    API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    TRUST_PROXY: z
      .enum(["true", "false"])
      .default("false")
      .transform((v) => v === "true"),
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).optional(),
    DATABASE_URL: z.string().optional().default(""),
    SESSION_SECRET: z.string().optional().default(""),
    CSRF_SECRET: z.string().optional().default(""),
    SESSION_COOKIE_NAME: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .regex(/^[A-Za-z0-9_.-]+$/, "SESSION_COOKIE_NAME contains invalid cookie characters")
      .default("portfolio_session"),
    SESSION_TTL_HOURS: z.coerce.number().int().min(1).max(168).default(24),
    COOKIE_SECURE: z.enum(["auto", "true", "false"]).default("auto"),
    COOKIE_SAMESITE: z.enum(["lax", "strict"]).default("lax"),
    TOTP_ENCRYPTION_KEY: z.string().optional().default(""),
    TOTP_ISSUER: z.string().trim().min(1).default("Personal Developer Portfolio"),
    MONGODB_URI: z.string().trim().optional().default(""),
    MONGODB_DB_NAME: z
      .string()
      .trim()
      .min(1)
      .max(63)
      .regex(/^[A-Za-z0-9_-]+$/, "MONGODB_DB_NAME contains invalid characters")
      .default("portfolio_demo"),
    MONGODB_SERVER_SELECTION_TIMEOUT_MS: z.coerce.number().int().min(500).max(30_000).default(5000),
    MONGODB_CONNECT_TIMEOUT_MS: z.coerce.number().int().min(500).max(30_000).default(5000),
    MONGODB_MAX_POOL_SIZE: z.coerce.number().int().min(1).max(50).default(5),
    MEDIA_STORAGE_DIR: z.string().trim().min(1).default("./.local-data/media"),
    MAX_IMAGE_SIZE_MB: z.coerce.number().int().min(1).max(50).default(10),
    MAX_DOCUMENT_SIZE_MB: z.coerce.number().int().min(1).max(50).default(20),
    MAX_VIDEO_SIZE_MB: z.coerce.number().int().min(1).max(200).default(50),
    PUBLIC_SITE_URL: z.string().url().default("http://127.0.0.1:3000"),
    PUBLIC_SITE_URL_FILE: z.string().trim().optional().default(""),
    ALLOWED_ORIGINS: z.string().optional().default(""),
    RATE_LIMIT_LOGIN_WINDOW_MS: z.coerce.number().int().min(1000).default(900_000),
    RATE_LIMIT_LOGIN_MAX: z.coerce.number().int().min(1).default(10),
    RATE_LIMIT_2FA_WINDOW_MS: z.coerce.number().int().min(1000).default(900_000),
    RATE_LIMIT_2FA_MAX: z.coerce.number().int().min(1).default(10),
    RATE_LIMIT_AUTH_SESSION_WINDOW_MS: z.coerce.number().int().min(1000).default(900_000),
    RATE_LIMIT_AUTH_SESSION_MAX: z.coerce.number().int().min(1).default(60),
    RATE_LIMIT_CONTACT_WINDOW_MS: z.coerce.number().int().min(1000).default(900_000),
    RATE_LIMIT_CONTACT_MAX: z.coerce.number().int().min(1).default(5),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === "production") {
      if (data.COOKIE_SECURE === "false") {
        ctx.addIssue({
          code: "custom",
          path: ["COOKIE_SECURE"],
          message: "COOKIE_SECURE cannot be false in production.",
        });
      }
      if (data.SESSION_SECRET.trim().length < 32) {
        ctx.addIssue({
          code: "custom",
          path: ["SESSION_SECRET"],
          message: "SESSION_SECRET must be at least 32 characters in production.",
        });
      }
      if (data.CSRF_SECRET.trim().length < 32) {
        ctx.addIssue({
          code: "custom",
          path: ["CSRF_SECRET"],
          message: "CSRF_SECRET must be at least 32 characters in production.",
        });
      }
    }
  });

export type RawApiConfig = z.infer<typeof envSchema>;

export interface ApiConfig extends RawApiConfig {
  trustProxyHops: number;
  cookieSecure: boolean;
  allowedOrigins: string[];
}

export function loadConfig(rawEnv: NodeJS.ProcessEnv = process.env): ApiConfig {
  const normalized: NodeJS.ProcessEnv = {
    ...rawEnv,
    API_HOST: rawEnv.API_HOST ?? rawEnv.HOST,
    API_PORT: rawEnv.API_PORT ?? rawEnv.PORT,
  };

  const parsed = envSchema.parse(normalized);
  const trustProxyHops = parsed.TRUST_PROXY_HOPS ?? (parsed.TRUST_PROXY ? 1 : 0);
  const cookieSecure =
    parsed.COOKIE_SECURE === "auto"
      ? parsed.NODE_ENV === "production"
      : parsed.COOKIE_SECURE === "true";

  const publicOrigin = new URL(parsed.PUBLIC_SITE_URL).origin;
  const extraOrigins = parsed.ALLOWED_ORIGINS.split(",")
    .map((o) => o.trim())
    .filter(Boolean)
    .map((o) => new URL(o).origin);

  const allowedOrigins = Array.from(new Set([publicOrigin, ...extraOrigins]));

  return {
    ...parsed,
    trustProxyHops,
    cookieSecure,
    allowedOrigins,
  };
}
