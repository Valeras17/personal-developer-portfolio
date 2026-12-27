import fs from "node:fs";
import path from "node:path";
import { z } from "zod";

const booleanStringSchema = z
  .union([z.boolean(), z.string()])
  .transform((value, ctx) => {
    if (typeof value === "boolean") return value;
    const normalized = value.trim().toLowerCase();
    if (normalized === "true" || normalized === "1") return true;
    if (normalized === "false" || normalized === "0") return false;
    ctx.addIssue({
      code: "custom",
      message: `Expected boolean ("true"/"false"/"1"/"0"), received "${value}"`,
    });
    return z.NEVER;
  });

/**
 * Safe Fastify `trustProxy` setting.
 * Explicitly rejects wildcard `"true"` / `"1"` because trusting all X-Forwarded-For hops
 * allows attackers to spoof `request.ip` and bypass IP rate limiting.
 *
 * Accepted values:
 * - `"false"` / `"0"` -> `false` (direct connection)
 * - `"loopback"` -> `"loopback"` (local Nginx / cloudflared on 127.0.0.1 / ::1)
 * - positive hop integer string (e.g. `"1"`, `"2"`) when prefixed with `hops:` (e.g. `"hops:1"`)
 * - explicit comma-separated proxy IP/CIDR allowlist (e.g. `"127.0.0.1,::1"`)
 */
export type TrustProxyConfig = boolean | string | string[] | number;

const trustProxySchema = z
  .union([z.boolean(), z.string(), z.number()])
  .transform((value, ctx): TrustProxyConfig => {
    if (value === false) return false;
    if (value === true) {
      ctx.addIssue({
        code: "custom",
        message:
          'TRUST_PROXY="true" trusts all X-Forwarded-For hops and enables IP spoofing; use "false", "loopback", "hops:<n>", or explicit proxy IPs/CIDRs',
      });
      return z.NEVER;
    }
    if (typeof value === "number") {
      if (Number.isInteger(value) && value >= 1 && value <= 10) {
        return value;
      }
      ctx.addIssue({
        code: "custom",
        message: "Numeric TRUST_PROXY hop count must be an integer between 1 and 10",
      });
      return z.NEVER;
    }

    const trimmed = value.trim();
    const lower = trimmed.toLowerCase();
    if (lower === "false" || lower === "0") {
      return false;
    }
    if (lower === "true" || lower === "1") {
      ctx.addIssue({
        code: "custom",
        message:
          'TRUST_PROXY="true" trusts all X-Forwarded-For hops and enables IP spoofing; use "false", "loopback", "hops:<n>", or explicit proxy IPs/CIDRs',
      });
      return z.NEVER;
    }
    if (lower === "loopback") {
      return "loopback";
    }
    if (lower.startsWith("hops:")) {
      const hops = Number(lower.slice("hops:".length));
      if (Number.isInteger(hops) && hops >= 1 && hops <= 10) {
        return hops;
      }
      ctx.addIssue({
        code: "custom",
        message: 'TRUST_PROXY "hops:<n>" requires an integer between 1 and 10',
      });
      return z.NEVER;
    }

    const entries = trimmed
      .split(",")
      .map((item) => item.trim())
      .filter((item) => item.length > 0);
    if (
      entries.length > 0 &&
      entries.every((item) => /^[0-9a-fA-F:./]+$/u.test(item) && !item.includes(".."))
    ) {
      return entries.length === 1 ? entries[0]! : entries;
    }

    ctx.addIssue({
      code: "custom",
      message: `Invalid TRUST_PROXY value "${value}". Use "false", "loopback", "hops:<n>", or comma-separated proxy IPs/CIDRs`,
    });
    return z.NEVER;
  });

const httpOriginUrlSchema = z
  .string()
  .trim()
  .url()
  .refine(
    (value) => {
      try {
        const parsed = new URL(value);
        return (
          (parsed.protocol === "http:" || parsed.protocol === "https:") &&
          !parsed.username &&
          !parsed.password
        );
      } catch {
        return false;
      }
    },
    {
      message: "Must be an http:// or https:// URL without embedded credentials",
    }
  )
  .transform((url) => url.replace(/\/+$/, ""));

const postgresUrlSchema = z
  .string()
  .trim()
  .min(1)
  .refine(
    (value) => {
      try {
        const parsed = new URL(value);
        return (
          (parsed.protocol === "postgresql:" || parsed.protocol === "postgres:") &&
          parsed.hostname.length > 0 &&
          parsed.pathname.length > 1
        );
      } catch {
        return false;
      }
    },
    {
      message: "Must be a valid PostgreSQL connection URL (postgresql://...)",
    }
  );

/**
 * Canonical schema for all server runtime environment variables.
 * Keeps public URL, PostgreSQL pool settings, JWT secrets, rate-limit parameters,
 * and logging limits cleanly configurable across Windows dev, Realme GT Neo 3 Termux
 * production, and future Linux hosts.
 */
export const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    HOST: z.string().trim().min(1).default("127.0.0.1"),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    PUBLIC_SITE_URL: httpOriginUrlSchema.default("http://127.0.0.1:3000"),
    TRUST_PROXY: trustProxySchema.default(false),
    DATABASE_URL: postgresUrlSchema.optional(),
    DB_POOL_MAX: z.coerce.number().int().min(1).max(50).default(10),
    DB_IDLE_TIMEOUT_MS: z.coerce.number().int().min(1000).max(300000).default(30000),
    DB_CONNECTION_TIMEOUT_MS: z.coerce.number().int().min(500).max(60000).default(5000),
    JWT_ACCESS_SECRET: z
      .string()
      .refine((v) => v.trim().length >= 32, {
        message: "JWT_ACCESS_SECRET must contain at least 32 non-whitespace characters",
      })
      .optional(),
    JWT_ISSUER: z.string().trim().min(1).max(160).default("personal-developer-portfolio"),
    JWT_AUDIENCE: z.string().trim().min(1).max(160).default("personal-developer-portfolio-api"),
    AUTH_LOGIN_RATE_LIMIT_WINDOW_MS: z.coerce
      .number()
      .int()
      .min(1000)
      .max(86_400_000)
      .default(900_000),
    AUTH_LOGIN_RATE_LIMIT_MAX_IP: z.coerce.number().int().min(1).max(1000).default(10),
    AUTH_LOGIN_RATE_LIMIT_MAX_ACCOUNT: z.coerce.number().int().min(1).max(1000).default(5),
    AUTH_LOGIN_RATE_LIMIT_MAX_ENTRIES: z.coerce
      .number()
      .int()
      .min(10)
      .max(100_000)
      .default(10_000),
    MEDIA_STORAGE_DIR: z.string().trim().min(1).default("./storage/media"),
    MEDIA_MAX_IMAGE_BYTES: z.coerce
      .number()
      .int()
      .min(1024)
      .max(52_428_800)
      .default(10_485_760),
    MEDIA_MAX_VIDEO_BYTES: z.coerce
      .number()
      .int()
      .min(1024)
      .max(94_371_840) // Keep strictly below Cloudflare Free Plan 100 MB request cap
      .default(26_214_400),
    MEDIA_MAX_PDF_BYTES: z.coerce
      .number()
      .int()
      .min(1024)
      .max(52_428_800)
      .default(15_728_640),
    MEDIA_MAX_TOTAL_BYTES: z.coerce
      .number()
      .int()
      .min(10_240)
      .max(53_687_091_200) // Up to 50 GiB configurable ceiling
      .default(524_288_000),
    MEDIA_MAX_CONCURRENT_UPLOADS: z.coerce.number().int().min(1).max(32).default(3),
    CONTACT_RATE_LIMIT_WINDOW_MS: z.coerce
      .number()
      .int()
      .min(1000)
      .max(86_400_000)
      .default(900_000),
    CONTACT_RATE_LIMIT_MAX_IP: z.coerce.number().int().min(1).max(1000).default(5),
    CONTACT_RATE_LIMIT_MAX_ENTRIES: z.coerce
      .number()
      .int()
      .min(10)
      .max(100_000)
      .default(10_000),
    LOG_LEVEL: z
      .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
      .default("info"),
    LOG_DIR: z.string().trim().min(1).default("./logs"),
    LOG_MAX_SIZE: z
      .string()
      .trim()
      .regex(/^\d+[kmgb]?$/i, "Must be a valid size such as 10m, 500k, or 1g")
      .default("10m"),
    LOG_MAX_FILES: z.coerce.number().int().min(1).max(100).default(7),
    LOG_FREQUENCY: z.enum(["hourly", "daily", "weekly"]).default("daily"),
    LOG_TO_FILE: booleanStringSchema.default(true),
    LOG_TO_STDOUT: booleanStringSchema.default(true),
  })
  .superRefine((env, ctx) => {
    // Require DATABASE_URL and JWT_ACCESS_SECRET outside unit-test mode so dev/production fail fast.
    if (env.NODE_ENV !== "test" && !env.DATABASE_URL) {
      ctx.addIssue({
        code: "custom",
        path: ["DATABASE_URL"],
        message: "DATABASE_URL is required when NODE_ENV is not 'test'",
      });
    }
    if (env.NODE_ENV !== "test" && !env.JWT_ACCESS_SECRET) {
      ctx.addIssue({
        code: "custom",
        path: ["JWT_ACCESS_SECRET"],
        message: "JWT_ACCESS_SECRET is required when NODE_ENV is not 'test'",
      });
    }
    if (
      env.NODE_ENV === "production" &&
      env.JWT_ACCESS_SECRET &&
      (/change_me|example|placeholder|dev-secret/i.test(env.JWT_ACCESS_SECRET) ||
        new Set(env.JWT_ACCESS_SECRET.trim()).size < 10)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["JWT_ACCESS_SECRET"],
        message:
          "JWT_ACCESS_SECRET must be a high-entropy secret (not a placeholder or low-diversity string) in production",
      });
    }
  });

export type AppEnv = z.infer<typeof envSchema>;

/**
 * Minimal database-only environment schema for standalone CLI utilities
 * (`db:migrate`, `auth:bootstrap-owner`) that operate directly on PostgreSQL
 * without needing HTTP server JWT secrets.
 */
export const databaseEnvSchema = z.object({
  DATABASE_URL: postgresUrlSchema,
  DB_IDLE_TIMEOUT_MS: z.coerce.number().int().min(1000).max(300000).default(30000),
  DB_CONNECTION_TIMEOUT_MS: z.coerce.number().int().min(500).max(60000).default(5000),
});

export type DatabaseEnv = z.infer<typeof databaseEnvSchema>;

function formatZodIssues(issues: z.ZodIssue[]): string {
  return issues
    .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
    .join("; ");
}

function loadOptionalEnvFile(envFilePath: string): void {
  if (fs.existsSync(envFilePath)) {
    process.loadEnvFile(envFilePath);
  }
}

/**
 * Parses and validates an environment record strictly without side effects.
 */
export function parseEnv(rawEnv: Record<string, string | undefined>): AppEnv {
  const result = envSchema.safeParse(rawEnv);
  if (!result.success) {
    throw new Error(`Invalid environment configuration: ${formatZodIssues(result.error.issues)}`);
  }
  return result.data;
}

/**
 * Loads an optional local `.env` file using Node.js 24's built-in loader,
 * then validates `process.env` through `parseEnv`.
 */
export function loadEnv(envFilePath = path.resolve(process.cwd(), ".env")): AppEnv {
  loadOptionalEnvFile(envFilePath);
  return parseEnv(process.env);
}

/**
 * Loads and validates only PostgreSQL environment settings for CLI tools.
 */
export function loadDatabaseEnv(envFilePath = path.resolve(process.cwd(), ".env")): DatabaseEnv {
  loadOptionalEnvFile(envFilePath);
  const result = databaseEnvSchema.safeParse(process.env);
  if (!result.success) {
    throw new Error(
      `Invalid database environment configuration: ${formatZodIssues(result.error.issues)}`
    );
  }
  return result.data;
}
