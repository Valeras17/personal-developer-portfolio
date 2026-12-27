import crypto from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { z } from "zod";
import { roleNameEnum, type RoleName } from "../../db/schema.js";
import { ACCESS_TOKEN_TTL_SECONDS, AuthError, CANONICAL_ROLES } from "./types.js";

const uuidSchema = z.string().uuid();
const roleSchema = z.enum(roleNameEnum.enumValues);

const accessTokenPayloadSchema = z.object({
  iss: z.string().min(1),
  aud: z.string().min(1),
  sub: uuidSchema,
  jti: uuidSchema,
  iat: z.number().int().positive(),
  exp: z.number().int().positive(),
  roles: z
    .array(roleSchema)
    .min(1)
    .max(CANONICAL_ROLES.length)
    .refine((roles) => new Set(roles).size === roles.length, {
      message: "Duplicate roles in access token claim",
    }),
});

export interface JwtConfig {
  secret: string;
  issuer: string;
  audience: string;
  /** Optional deterministic timestamp override used in tests. */
  now?: () => Date;
}

export interface VerifiedAccessToken {
  sub: string;
  jti: string;
  iss: string;
  aud: string;
  iat: number;
  exp: number;
  roles: RoleName[];
}

function encodeSecret(secret: string): Uint8Array {
  if (typeof secret !== "string" || secret.trim().length < 32) {
    throw new Error("JWT_ACCESS_SECRET must contain at least 32 non-whitespace characters");
  }
  return new TextEncoder().encode(secret);
}

/**
 * Signs a short-lived (15-minute) HS256 access JWT containing verified server-side roles.
 */
export async function signAccessToken(
  input: { userId: string; roles: RoleName[] },
  config: JwtConfig
): Promise<{ token: string; expiresInSeconds: number; jti: string }> {
  const uniqueRoles = Array.from(new Set(input.roles));
  const validatedRoles = z.array(roleSchema).min(1).parse(uniqueRoles);
  const userId = uuidSchema.parse(input.userId);
  const jti = crypto.randomUUID();

  const nowSeconds = Math.floor((config.now ? config.now() : new Date()).getTime() / 1000);
  const expSeconds = nowSeconds + ACCESS_TOKEN_TTL_SECONDS;

  const token = await new SignJWT({ roles: validatedRoles })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setIssuer(config.issuer)
    .setAudience(config.audience)
    .setSubject(userId)
    .setJti(jti)
    .setIssuedAt(nowSeconds)
    .setExpirationTime(expSeconds)
    .sign(encodeSecret(config.secret));

  return {
    token,
    expiresInSeconds: ACCESS_TOKEN_TTL_SECONDS,
    jti,
  };
}

/**
 * Verifies an HS256 access JWT with strict algorithm, header, lifetime, and claim validation.
 * Server secret misconfiguration throws an infrastructure Error rather than masking as 401.
 */
export async function verifyAccessToken(
  token: string,
  config: JwtConfig
): Promise<VerifiedAccessToken> {
  // Validate server secret OUTSIDE auth-rejection try/catch so misconfiguration surfaces as 500.
  const secretKey = encodeSecret(config.secret);

  if (typeof token !== "string" || token.trim().length === 0 || token.length > 4096) {
    throw new AuthError(401, "INVALID_TOKEN", "Invalid or expired authentication token");
  }

  // Enforce compact 3-part JWS structure before parsing.
  if (token.split(".").length !== 3) {
    throw new AuthError(401, "INVALID_TOKEN", "Invalid or expired authentication token");
  }

  const currentDate = config.now ? config.now() : new Date();
  const nowSeconds = Math.floor(currentDate.getTime() / 1000);

  let verified: Awaited<ReturnType<typeof jwtVerify>>;
  try {
    verified = await jwtVerify(token, secretKey, {
      algorithms: ["HS256"],
      typ: "JWT",
      issuer: config.issuer,
      audience: config.audience,
      currentDate,
      clockTolerance: 0,
      maxTokenAge: ACCESS_TOKEN_TTL_SECONDS,
      requiredClaims: ["iss", "aud", "sub", "iat", "exp", "jti", "roles"],
    });
  } catch {
    throw new AuthError(401, "INVALID_TOKEN", "Invalid or expired authentication token");
  }

  if (verified.protectedHeader.alg !== "HS256" || verified.protectedHeader.typ !== "JWT") {
    throw new AuthError(401, "INVALID_TOKEN", "Invalid or expired authentication token");
  }

  const parsed = accessTokenPayloadSchema.safeParse(verified.payload);
  if (!parsed.success) {
    throw new AuthError(401, "INVALID_TOKEN", "Invalid or expired authentication token");
  }

  const claims = parsed.data;

  // Reject future-dated iat or forged long-lived exp exceeding the approved 15-minute TTL.
  if (claims.iat > nowSeconds) {
    throw new AuthError(401, "INVALID_TOKEN", "Invalid or expired authentication token");
  }
  if (claims.exp <= claims.iat || claims.exp - claims.iat > ACCESS_TOKEN_TTL_SECONDS) {
    throw new AuthError(401, "INVALID_TOKEN", "Invalid or expired authentication token");
  }

  return claims;
}
