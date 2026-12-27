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
 * Keeps public URL, PostgreSQL pool settings, and logging limits cleanly configurable
 * across Windows dev, Realme GT Neo 3 Termux production, and future Linux hosts.
 */
export const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    HOST: z.string().trim().min(1).default("127.0.0.1"),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    PUBLIC_SITE_URL: z
      .string()
      .trim()
      .url()
      .transform((url) => url.replace(/\/+$/, ""))
      .default("http://127.0.0.1:3000"),
    TRUST_PROXY: booleanStringSchema.default(true),
    DATABASE_URL: postgresUrlSchema.optional(),
    DB_POOL_MAX: z.coerce.number().int().min(1).max(50).default(10),
    DB_IDLE_TIMEOUT_MS: z.coerce.number().int().min(1000).max(300000).default(30000),
    DB_CONNECTION_TIMEOUT_MS: z.coerce.number().int().min(500).max(60000).default(5000),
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
    // Require DATABASE_URL outside unit-test mode so dev/production fail fast if unconfigured.
    if (env.NODE_ENV !== "test" && !env.DATABASE_URL) {
      ctx.addIssue({
        code: "custom",
        path: ["DATABASE_URL"],
        message: "DATABASE_URL is required when NODE_ENV is not 'test'",
      });
    }
  });

export type AppEnv = z.infer<typeof envSchema>;

/**
 * Parses and validates an environment record strictly without side effects.
 */
export function parseEnv(rawEnv: Record<string, string | undefined>): AppEnv {
  const result = envSchema.safeParse(rawEnv);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration: ${details}`);
  }
  return result.data;
}

/**
 * Loads an optional local `.env` file using Node.js 24's built-in loader,
 * then validates `process.env` through `parseEnv`.
 */
export function loadEnv(envFilePath = path.resolve(process.cwd(), ".env")): AppEnv {
  if (fs.existsSync(envFilePath)) {
    process.loadEnvFile(envFilePath);
  }
  return parseEnv(process.env);
}
