import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  API_HOST: z.string().default("127.0.0.1"),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  TRUST_PROXY: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  DATABASE_URL: z.string().optional().default(""),
  TOTP_ENCRYPTION_KEY: z.string().optional().default(""),
  TOTP_ISSUER: z.string().trim().min(1).default("Personal Developer Portfolio"),
  MONGODB_URI: z.string().optional().default(""),
  MEDIA_STORAGE_DIR: z.string().default("./.local-data/media"),
  PUBLIC_SITE_URL: z.string().url().default("http://127.0.0.1:3000"),
});

export type ApiConfig = z.infer<typeof envSchema>;

export function loadConfig(rawEnv: NodeJS.ProcessEnv = process.env): ApiConfig {
  const normalized: NodeJS.ProcessEnv = {
    ...rawEnv,
    API_HOST: rawEnv.API_HOST ?? rawEnv.HOST,
    API_PORT: rawEnv.API_PORT ?? rawEnv.PORT,
  };
  return envSchema.parse(normalized);
}
