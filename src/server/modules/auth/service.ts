import crypto from "node:crypto";
import { and, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";
import type { AppDatabase, DatabaseClient } from "../../db/client.js";
import { checkDatabaseConnection } from "../../db/client.js";
import {
  refreshTokenSessions,
  roles,
  userRoles,
  users,
  type RoleName,
} from "../../db/schema.js";
import { signAccessToken, type JwtConfig } from "./jwt.js";
import {
  hashPassword,
  MAX_PASSWORD_BYTES,
  MIN_OWNER_PASSWORD_LENGTH,
  runDummyPasswordVerification,
  verifyPassword,
} from "./password.js";
import {
  generateOpaqueRefreshToken,
  hashRefreshToken,
  isPlausibleRefreshToken,
} from "./tokens.js";
import {
  AuthError,
  normalizeEmail,
  OwnerAlreadyExistsError,
  REFRESH_TOKEN_TTL_MS,
  type PublicAuthenticatedUser,
  type RefreshRevocationReason,
  type RequestClientContext,
} from "./types.js";

/** Fixed PostgreSQL advisory lock key serializing concurrent OWNER bootstrap transactions. */
const OWNER_BOOTSTRAP_ADVISORY_LOCK_KEY = 783_412_901;

const bootstrapOwnerInputSchema = z.object({
  email: z.string().trim().email("Must be a valid email address").max(254),
  displayName: z.string().trim().min(1, "Display name is required").max(160),
  password: z
    .string()
    .min(
      MIN_OWNER_PASSWORD_LENGTH,
      `Password must be at least ${MIN_OWNER_PASSWORD_LENGTH} characters long`
    )
    .refine((value) => Buffer.byteLength(value, "utf8") <= MAX_PASSWORD_BYTES, {
      message: `Password exceeds maximum length of ${MAX_PASSWORD_BYTES} bytes`,
    })
    .refine((value) => value.trim().length > 0, {
      message: "Password must not be blank whitespace",
    }),
});

export interface BootstrapOwnerInput {
  email: string;
  displayName: string;
  password: string;
}

export interface LoginInput extends RequestClientContext {
  email: string;
  password: string;
}

export interface AuthSessionResult {
  accessToken: string;
  expiresInSeconds: number;
  refreshToken: string;
  user: PublicAuthenticatedUser;
}

export interface RefreshInput extends RequestClientContext {
  rawRefreshToken: string;
}

type DrizzleQueryExecutor = Pick<AppDatabase, "select" | "update" | "execute">;

function getPgErrorInfo(error: unknown): { code?: string; constraint?: string } {
  if (!error || typeof error !== "object") {
    return {};
  }
  const direct = error as { code?: unknown; constraint?: unknown; cause?: unknown };
  if (typeof direct.code === "string") {
    return {
      code: direct.code,
      ...(typeof direct.constraint === "string" ? { constraint: direct.constraint } : {}),
    };
  }
  if (direct.cause && typeof direct.cause === "object") {
    const cause = direct.cause as { code?: unknown; constraint?: unknown };
    return {
      ...(typeof cause.code === "string" ? { code: cause.code } : {}),
      ...(typeof cause.constraint === "string" ? { constraint: cause.constraint } : {}),
    };
  }
  return {};
}

function sanitizeUserAgent(userAgent?: string): string | null {
  if (!userAgent) return null;
  const trimmed = userAgent.trim();
  return trimmed.length > 0 ? trimmed.slice(0, 300) : null;
}

function sanitizeIp(clientIp?: string): string | null {
  if (!clientIp) return null;
  const trimmed = clientIp.trim();
  return trimmed.length > 0 ? trimmed.slice(0, 64) : null;
}

async function fetchUserRoles(executor: DrizzleQueryExecutor, userId: string): Promise<RoleName[]> {
  const rows = await executor
    .select({ roleName: userRoles.roleName })
    .from(userRoles)
    .where(eq(userRoles.userId, userId));
  return rows.map((row) => row.roleName);
}

async function lockRefreshFamily(executor: DrizzleQueryExecutor, familyId: string): Promise<void> {
  await executor.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${familyId}, 0))`);
}

async function revokeFamilySessions(
  executor: DrizzleQueryExecutor,
  familyId: string,
  reason: RefreshRevocationReason,
  now: Date,
  activeOnly = false
): Promise<void> {
  const condition = activeOnly
    ? and(
        eq(refreshTokenSessions.familyId, familyId),
        eq(refreshTokenSessions.status, "active")
      )
    : and(
        eq(refreshTokenSessions.familyId, familyId),
        ne(refreshTokenSessions.status, "revoked")
      );

  await executor
    .update(refreshTokenSessions)
    .set({
      status: "revoked",
      revokedAt: now,
      revocationReason: reason,
      updatedAt: now,
    })
    .where(condition);
}

/**
 * Fetches an active user and their authoritative server-side roles from PostgreSQL.
 */
export async function getActiveAuthenticatedUser(
  db: AppDatabase,
  userId: string
): Promise<PublicAuthenticatedUser | null> {
  const [userRow] = await db
    .select({
      id: users.id,
      email: users.email,
      displayName: users.displayName,
      isActive: users.isActive,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  if (!userRow || !userRow.isActive) {
    return null;
  }

  const assignedRoles = await fetchUserRoles(db, userRow.id);
  if (assignedRoles.length === 0) {
    return null;
  }

  return {
    id: userRow.id,
    email: userRow.email,
    displayName: userRow.displayName,
    roles: assignedRoles,
  };
}

/**
 * Deliberately bootstraps the single OWNER account inside a serialized transaction.
 * Concurrency-safe through three layers:
 * 1. Transaction-scoped PostgreSQL advisory lock (`pg_advisory_xact_lock`).
 * 2. Exclusive row lock on the `OWNER` row in `roles` (`FOR UPDATE`).
 * 3. Database-level partial unique index `user_roles_single_owner_uidx` (`WHERE role_name = 'OWNER'`).
 */
export async function bootstrapOwnerAccount(
  client: DatabaseClient,
  input: BootstrapOwnerInput
): Promise<PublicAuthenticatedUser> {
  const parsed = bootstrapOwnerInputSchema.safeParse(input);
  if (!parsed.success) {
    const details = parsed.error.issues.map((issue) => issue.message).join("; ");
    throw new Error(`Invalid OWNER bootstrap input: ${details}`);
  }

  const normalizedEmail = normalizeEmail(parsed.data.email);
  const displayName = parsed.data.displayName;

  // Verify database availability before spending CPU on Argon2id hashing.
  await checkDatabaseConnection(client);

  // Hash password outside the DB transaction so no PostgreSQL lock is held during Argon2id work.
  const passwordHash = await hashPassword(parsed.data.password);

  try {
    return await client.db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(${OWNER_BOOTSTRAP_ADVISORY_LOCK_KEY})`);

      const [ownerRole] = await tx
        .select({ name: roles.name })
        .from(roles)
        .where(eq(roles.name, "OWNER"))
        .for("update");

      if (!ownerRole) {
        throw new Error(
          "Canonical OWNER role is missing. Run database migrations before bootstrapping OWNER."
        );
      }

      const existingOwners = await tx
        .select({ userId: userRoles.userId })
        .from(userRoles)
        .where(eq(userRoles.roleName, "OWNER"))
        .limit(1);

      if (existingOwners.length > 0) {
        throw new OwnerAlreadyExistsError();
      }

      const [createdUser] = await tx
        .insert(users)
        .values({
          email: normalizedEmail,
          displayName,
          passwordHash,
          isActive: true,
        })
        .returning({
          id: users.id,
          email: users.email,
          displayName: users.displayName,
        });

      if (!createdUser) {
        throw new Error("Failed to insert OWNER user record");
      }

      await tx.insert(userRoles).values({
        userId: createdUser.id,
        roleName: "OWNER",
      });

      return {
        id: createdUser.id,
        email: createdUser.email,
        displayName: createdUser.displayName,
        roles: ["OWNER"] satisfies RoleName[],
      };
    });
  } catch (error) {
    if (error instanceof OwnerAlreadyExistsError) {
      throw error;
    }
    const pgErr = getPgErrorInfo(error);
    if (pgErr.code === "23505" && pgErr.constraint === "user_roles_single_owner_uidx") {
      throw new OwnerAlreadyExistsError();
    }
    if (pgErr.code === "23505" && pgErr.constraint === "users_email_uidx") {
      throw new Error("An account with that email address already exists");
    }
    throw error;
  }
}

/**
 * Authenticates a user with email + Argon2id password verification, creating a new
 * refresh-token family and signing a 15-minute HS256 access JWT.
 * Uses uniform error messages and precomputed dummy Argon2id verification to prevent enumeration.
 */
export async function loginWithPassword(
  db: AppDatabase,
  input: LoginInput,
  jwtConfig: JwtConfig
): Promise<AuthSessionResult> {
  const email = normalizeEmail(input.email);

  const [userRow] = await db
    .select({
      id: users.id,
      email: users.email,
      displayName: users.displayName,
      passwordHash: users.passwordHash,
      isActive: users.isActive,
    })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);

  if (!userRow || !userRow.isActive) {
    await runDummyPasswordVerification(input.password);
    throw new AuthError(401, "INVALID_CREDENTIALS", "Invalid email or password");
  }

  const passwordValid = await verifyPassword(input.password, userRow.passwordHash);
  if (!passwordValid) {
    throw new AuthError(401, "INVALID_CREDENTIALS", "Invalid email or password");
  }

  const assignedRoles = await fetchUserRoles(db, userRow.id);
  if (assignedRoles.length === 0) {
    throw new AuthError(401, "INVALID_CREDENTIALS", "Invalid email or password");
  }

  const now = jwtConfig.now ? jwtConfig.now() : new Date();
  const expiresAt = new Date(now.getTime() + REFRESH_TOKEN_TTL_MS);
  const familyId = crypto.randomUUID();
  const rawRefreshToken = generateOpaqueRefreshToken();
  const tokenHash = hashRefreshToken(rawRefreshToken);

  await db.insert(refreshTokenSessions).values({
    userId: userRow.id,
    familyId,
    tokenHash,
    status: "active",
    expiresAt,
    createdIp: sanitizeIp(input.clientIp),
    userAgent: sanitizeUserAgent(input.userAgent),
    createdAt: now,
    updatedAt: now,
  });

  const { token: accessToken, expiresInSeconds } = await signAccessToken(
    { userId: userRow.id, roles: assignedRoles },
    jwtConfig
  );

  return {
    accessToken,
    expiresInSeconds,
    refreshToken: rawRefreshToken,
    user: {
      id: userRow.id,
      email: userRow.email,
      displayName: userRow.displayName,
      roles: assignedRoles,
    },
  };
}

type RotateTxOutcome =
  | {
      ok: true;
      user: PublicAuthenticatedUser;
      nextRefreshToken: string;
      familyId: string;
    }
  | {
      ok: false;
      reason: "not_found" | "reuse_detected" | "revoked" | "expired" | "user_inactive";
      familyId?: string;
    };

/**
 * Concurrency-safe opaque refresh-token rotation with reuse detection and family-wide revocation.
 *
 * Locking strategy:
 * - Resolves `family_id` from `token_hash` and acquires a PostgreSQL transaction-scoped advisory
 *   lock (`pg_advisory_xact_lock(hashtextextended(family_id, 0))`) plus `FOR UPDATE` on the
 *   presented session row.
 * - Concurrent refresh requests presenting the same token serialize strictly: the first rotates
 *   to a single new active descendant; the second observes `status = 'rotated'`, commits full
 *   family revocation (including the newly issued descendant), and fails with `401`.
 * - Retrying a normally logged-out or expired leaf token fails cleanly with `401` without
 *   mutating historical `rotated` rows or emitting false reuse-theft alerts.
 */
export async function rotateRefreshSession(
  db: AppDatabase,
  input: RefreshInput,
  jwtConfig: JwtConfig
): Promise<AuthSessionResult & { familyId: string }> {
  if (!isPlausibleRefreshToken(input.rawRefreshToken)) {
    throw new AuthError(401, "INVALID_SESSION", "Invalid or expired session");
  }

  const tokenHash = hashRefreshToken(input.rawRefreshToken);

  const [lookup] = await db
    .select({ familyId: refreshTokenSessions.familyId })
    .from(refreshTokenSessions)
    .where(eq(refreshTokenSessions.tokenHash, tokenHash))
    .limit(1);

  if (!lookup) {
    throw new AuthError(401, "INVALID_SESSION", "Invalid or expired session");
  }

  const now = jwtConfig.now ? jwtConfig.now() : new Date();

  // Return discriminated outcomes rather than throwing inside `transaction()` so reuse
  // revocations and expiry transitions are durably committed before returning 401.
  const outcome: RotateTxOutcome = await db.transaction(async (tx) => {
    await lockRefreshFamily(tx, lookup.familyId);

    const [session] = await tx
      .select()
      .from(refreshTokenSessions)
      .where(eq(refreshTokenSessions.tokenHash, tokenHash))
      .for("update");

    if (!session) {
      return { ok: false, reason: "not_found" };
    }

    // Reuse detection: presentation of an already-rotated token (or a token from a previously
    // reuse-revoked family) revokes the entire family immediately.
    if (
      session.status === "rotated" ||
      (session.status === "revoked" && session.revocationReason === "reuse_detected")
    ) {
      await revokeFamilySessions(tx, session.familyId, "reuse_detected", now);
      return { ok: false, reason: "reuse_detected", familyId: session.familyId };
    }

    // Retrying a normally revoked token (logout / expired / user_inactive): ensure no active
    // leaf remains in that family without overwriting historical `rotated` audit rows.
    if (session.status === "revoked") {
      await revokeFamilySessions(tx, session.familyId, "logout", now, true);
      return { ok: false, reason: "revoked", familyId: session.familyId };
    }

    if (session.expiresAt.getTime() <= now.getTime()) {
      await tx
        .update(refreshTokenSessions)
        .set({
          status: "revoked",
          revokedAt: now,
          revocationReason: "expired" satisfies RefreshRevocationReason,
          updatedAt: now,
        })
        .where(eq(refreshTokenSessions.id, session.id));
      return { ok: false, reason: "expired", familyId: session.familyId };
    }

    const [userRow] = await tx
      .select({
        id: users.id,
        email: users.email,
        displayName: users.displayName,
        isActive: users.isActive,
      })
      .from(users)
      .where(eq(users.id, session.userId))
      .limit(1);

    const assignedRoles = userRow ? await fetchUserRoles(tx, userRow.id) : [];
    if (!userRow || !userRow.isActive || assignedRoles.length === 0) {
      await revokeFamilySessions(tx, session.familyId, "user_inactive", now);
      return { ok: false, reason: "user_inactive", familyId: session.familyId };
    }

    const nextRawToken = generateOpaqueRefreshToken();
    const nextTokenHash = hashRefreshToken(nextRawToken);
    const nextExpiresAt = new Date(now.getTime() + REFRESH_TOKEN_TTL_MS);

    // Step 1: mark parent rotated BEFORE inserting active child so partial unique index holds.
    await tx
      .update(refreshTokenSessions)
      .set({
        status: "rotated",
        rotatedAt: now,
        updatedAt: now,
      })
      .where(eq(refreshTokenSessions.id, session.id));

    // Step 2: insert the single active descendant in the same family.
    const [nextSession] = await tx
      .insert(refreshTokenSessions)
      .values({
        userId: userRow.id,
        familyId: session.familyId,
        tokenHash: nextTokenHash,
        parentSessionId: session.id,
        status: "active",
        expiresAt: nextExpiresAt,
        createdIp: sanitizeIp(input.clientIp),
        userAgent: sanitizeUserAgent(input.userAgent),
        createdAt: now,
        updatedAt: now,
      })
      .returning({ id: refreshTokenSessions.id });

    if (!nextSession) {
      throw new Error("Failed to insert rotated refresh token session");
    }

    // Step 3: record forward lineage pointer on the parent session.
    await tx
      .update(refreshTokenSessions)
      .set({
        replacedBySessionId: nextSession.id,
        updatedAt: now,
      })
      .where(eq(refreshTokenSessions.id, session.id));

    return {
      ok: true,
      familyId: session.familyId,
      nextRefreshToken: nextRawToken,
      user: {
        id: userRow.id,
        email: userRow.email,
        displayName: userRow.displayName,
        roles: assignedRoles,
      },
    };
  });

  if (!outcome.ok) {
    if (outcome.reason === "reuse_detected") {
      throw new AuthError(401, "REFRESH_TOKEN_REUSE", "Invalid or expired session");
    }
    throw new AuthError(401, "INVALID_SESSION", "Invalid or expired session");
  }

  const { token: accessToken, expiresInSeconds } = await signAccessToken(
    { userId: outcome.user.id, roles: outcome.user.roles },
    jwtConfig
  );

  return {
    accessToken,
    expiresInSeconds,
    refreshToken: outcome.nextRefreshToken,
    user: outcome.user,
    familyId: outcome.familyId,
  };
}

/**
 * Revokes the entire refresh-token family associated with the presented cookie token.
 * Safe and idempotent when the token is missing, malformed, unknown, or already revoked.
 */
export async function revokeRefreshSessionByToken(
  db: AppDatabase,
  rawRefreshToken: unknown,
  now: Date = new Date()
): Promise<{ revoked: boolean; familyId?: string }> {
  if (!isPlausibleRefreshToken(rawRefreshToken)) {
    return { revoked: false };
  }

  const tokenHash = hashRefreshToken(rawRefreshToken);

  const [lookup] = await db
    .select({ familyId: refreshTokenSessions.familyId })
    .from(refreshTokenSessions)
    .where(eq(refreshTokenSessions.tokenHash, tokenHash))
    .limit(1);

  if (!lookup) {
    return { revoked: false };
  }

  await db.transaction(async (tx) => {
    await lockRefreshFamily(tx, lookup.familyId);
    await revokeFamilySessions(tx, lookup.familyId, "logout", now);
  });

  return { revoked: true, familyId: lookup.familyId };
}
