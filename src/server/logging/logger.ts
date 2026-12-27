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
  "err.params",
  "err.path",
  "err.dest",
  "password",
  "passwordHash",
  "password_hash",
  "token",
  "tokenHash",
  "token_hash",
  "secret",
  "jwtAccessSecret",
  "JWT_ACCESS_SECRET",
  "apiKey",
  "accessToken",
  "access_token",
  "refreshToken",
  "refresh_token",
  "sessionId",
  "databaseUrl",
  "DATABASE_URL",
  "connectionString",
  "storageKey",
  "storagePath",
  "filePath",
  "tempPath",
  "MEDIA_STORAGE_DIR",
  "*.authorization",
  "*.cookie",
  '*["set-cookie"]',
  "*.password",
  "*.passwordHash",
  "*.password_hash",
  "*.token",
  "*.tokenHash",
  "*.token_hash",
  "*.secret",
  "*.jwtAccessSecret",
  "*.apiKey",
  "*.accessToken",
  "*.access_token",
  "*.refreshToken",
  "*.refresh_token",
  "*.sessionId",
  "*.databaseUrl",
  "*.connectionString",
  "*.storageKey",
  "*.storagePath",
  "*.filePath",
  "*.tempPath",
];

const SENSITIVE_QUERY_PARAM_PATTERN =
  /(?:token|password|passwd|pwd|pass|secret|key|jwt|session|auth|cookie|bearer|credential|sig)/i;

function decodePercentSafely(value: string): string {
  return value.replace(/%[0-9a-fA-F]{2}/gu, (hex) => {
    try {
      return decodeURIComponent(hex);
    } catch {
      return hex;
    }
  });
}

/**
 * Redacts embedded credentials, fragments, and sensitive query parameter values
 * (across both `&` and `;` separators and partial percent-encoding) before logging URLs.
 */
export function sanitizeUrlForLogging(rawUrl: string | undefined): string | undefined {
  if (!rawUrl) {
    return rawUrl;
  }

  // Strip embedded userinfo on absolute-form HTTP targets (e.g., http://user:pass@host/path).
  let working = rawUrl.replace(/^([a-zA-Z][a-zA-Z0-9+.-]*:\/\/)([^/?#@]+)@/u, "$1[REDACTED]@");

  // Always redact URL fragments (`#...`) which may carry `#access_token=...` or secrets.
  let redactedFragment = "";
  const hashIndex = working.indexOf("#");
  if (hashIndex !== -1) {
    working = working.slice(0, hashIndex);
    redactedFragment = "#[REDACTED]";
  }

  const questionIndex = working.indexOf("?");
  if (questionIndex === -1) {
    return `${working}${redactedFragment}`;
  }

  const pathname = working.slice(0, questionIndex);
  const queryString = working.slice(questionIndex + 1);
  if (!queryString) {
    return `${working}${redactedFragment}`;
  }

  // Preserve `&` and `;` separators while inspecting each parameter key independently.
  const tokens = queryString.split(/([&;])/u);
  const sanitizedQuery = tokens
    .map((segment) => {
      if (segment === "&" || segment === ";") {
        return segment;
      }
      const eqIndex = segment.indexOf("=");
      if (eqIndex === -1) {
        return segment;
      }
      const rawKey = segment.slice(0, eqIndex);
      const decodedKey = decodePercentSafely(rawKey);
      if (SENSITIVE_QUERY_PARAM_PATTERN.test(decodedKey)) {
        return `${rawKey}=[REDACTED]`;
      }
      return segment;
    })
    .join("");

  return `${pathname}?${sanitizedQuery}${redactedFragment}`;
}

/**
 * Produces a safe error message stripping Drizzle SQL query/parameter dumps so
 * bound password hashes or refresh token hashes never leak into logs or stderr.
 */
export function sanitizeErrorMessage(error: unknown): string {
  if (!(error instanceof Error)) {
    return "Unexpected non-Error failure";
  }
  const maybeDrizzle = error as {
    query?: unknown;
    params?: unknown;
    cause?: { code?: unknown; constraint?: unknown; message?: unknown };
  };
  if (
    "params" in maybeDrizzle ||
    "query" in maybeDrizzle ||
    error.message.startsWith("Failed query:")
  ) {
    const pgCode = typeof maybeDrizzle.cause?.code === "string" ? maybeDrizzle.cause.code : undefined;
    const pgConstraint =
      typeof maybeDrizzle.cause?.constraint === "string"
        ? maybeDrizzle.cause.constraint
        : undefined;
    const suffix = [pgCode ? `code=${pgCode}` : null, pgConstraint ? `constraint=${pgConstraint}` : null]
      .filter(Boolean)
      .join(", ");
    return suffix ? `Database query failed (${suffix})` : "Database query failed";
  }
  return error.message;
}

/**
 * Custom Pino error serializer that preserves diagnostic metadata while stripping
 * Drizzle SQL parameter arrays (`err.params`, `err.query`) and private storage paths.
 */
export function sanitizeErrorForLogging(
  err: Error,
  redactedStorageRoot?: string
): Record<string, unknown> {
  const serialized = pino.stdSerializers.err(err) as Record<string, unknown>;
  const maybeDrizzle = err as unknown as {
    query?: unknown;
    params?: unknown;
    cause?: { code?: unknown; constraint?: unknown; detail?: unknown };
  };

  const hasQueryDump =
    "params" in serialized ||
    "query" in serialized ||
    "params" in maybeDrizzle ||
    "query" in maybeDrizzle ||
    (typeof serialized.message === "string" && serialized.message.startsWith("Failed query:"));

  delete serialized.params;
  delete serialized.query;
  delete serialized.path;
  delete serialized.dest;

  if (hasQueryDump) {
    const safeMsg = sanitizeErrorMessage(err);
    serialized.message = safeMsg;
    if (typeof serialized.stack === "string") {
      // Replace the message portion of the stack trace (which embeds `Failed query: ... params: ...`).
      const frameIndex = serialized.stack.indexOf("\n    at ");
      serialized.stack =
        frameIndex !== -1 ? `${err.name}: ${safeMsg}${serialized.stack.slice(frameIndex)}` : `${err.name}: ${safeMsg}`;
    }
    if (maybeDrizzle.cause && typeof maybeDrizzle.cause === "object") {
      serialized.pgCode =
        typeof maybeDrizzle.cause.code === "string" ? maybeDrizzle.cause.code : undefined;
      serialized.pgConstraint =
        typeof maybeDrizzle.cause.constraint === "string"
          ? maybeDrizzle.cause.constraint
          : undefined;
    }
    delete serialized.cause;
  }

  if (redactedStorageRoot) {
    const normalizedRoot = path.resolve(redactedStorageRoot);
    const variants = Array.from(
      new Set([normalizedRoot, normalizedRoot.replace(/\\/gu, "/"), redactedStorageRoot])
    ).filter((v) => v.length > 0);
    for (const field of ["message", "stack"] as const) {
      if (typeof serialized[field] === "string") {
        let value = serialized[field] as string;
        for (const prefix of variants) {
          value = value.split(prefix).join("[REDACTED_STORAGE_DIR]");
        }
        serialized[field] = value;
      }
    }
  }

  return serialized;
}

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
          url: sanitizeUrlForLogging(request.url),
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
      err(error) {
        return sanitizeErrorForLogging(error, env.MEDIA_STORAGE_DIR);
      },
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
