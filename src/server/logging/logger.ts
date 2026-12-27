import path from "node:path";
import pino, { type DestinationStream, type LoggerOptions, type TransportTargetOptions } from "pino";
import type { AppEnv } from "../config/env.js";

/**
 * Paths redacted automatically by Pino before any log entry is emitted.
 * Enforces Q2.4 security requirement: never log passwords, tokens, cookies, or secrets.
 */
export const SENSITIVE_LOG_REDACT_PATHS: string[] = [
  "req.headers.authorization",
  "req.headers.cookie",
  'req.headers["x-api-key"]',
  'res.headers["set-cookie"]',
  "password",
  "token",
  "secret",
  "apiKey",
  "accessToken",
  "refreshToken",
  "sessionId",
  "databaseUrl",
  "DATABASE_URL",
  "connectionString",
  "*.password",
  "*.token",
  "*.secret",
  "*.apiKey",
  "*.accessToken",
  "*.refreshToken",
  "*.sessionId",
  "*.databaseUrl",
  "*.connectionString",
];

export interface LoggerBuildOptions {
  env: AppEnv;
  /** Optional raw stream override used by automated tests to inspect formatted log lines. */
  stream?: DestinationStream;
}

/**
 * Builds Pino logger configuration for Fastify 5 with ISO timestamps,
 * strict secret redaction, HTTP request/response context, and local pino-roll rotation.
 */
export function createLoggerOptions({ env, stream }: LoggerBuildOptions): LoggerOptions {
  const baseOptions: LoggerOptions = {
    level: env.LOG_LEVEL,
    timestamp: pino.stdTimeFunctions.isoTime,
    redact: {
      paths: SENSITIVE_LOG_REDACT_PATHS,
      censor: "[REDACTED]",
    },
    serializers: {
      req(request) {
        return {
          method: request.method,
          url: request.url,
          hostname: request.hostname,
          remoteAddress: request.ip,
          userAgent: request.headers?.["user-agent"],
        };
      },
      res(reply) {
        return {
          statusCode: reply.statusCode,
        };
      },
      err: pino.stdSerializers.err,
    },
  };

  if (stream) {
    return {
      ...baseOptions,
      stream,
    } as LoggerOptions;
  }

  const targets: TransportTargetOptions[] = [];

  if (env.LOG_TO_FILE) {
    // Rotate locally with hard file-size and retention-count caps to protect phone storage.
    targets.push({
      target: "pino-roll",
      level: env.LOG_LEVEL,
      options: {
        file: path.resolve(env.LOG_DIR, "app"),
        frequency: env.LOG_FREQUENCY,
        size: env.LOG_MAX_SIZE,
        extension: ".log",
        dateFormat: "yyyy-MM-dd",
        mkdir: true,
        symlink: false,
        limit: {
          count: env.LOG_MAX_FILES,
          removeOtherLogFiles: true,
        },
      },
    });
  }

  if (env.LOG_TO_STDOUT) {
    targets.push({
      target: "pino/file",
      level: env.LOG_LEVEL,
      options: { destination: 1 },
    });
  }

  if (targets.length === 0) {
    return {
      ...baseOptions,
      level: "silent",
    };
  }

  return {
    ...baseOptions,
    transport: { targets },
  };
}
