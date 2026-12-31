import { and, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import type { AppDatabase } from "../../db/client.js";
import { ownerRecoveryCodes, ownerUsers, sessions } from "../../db/schema.js";
import type { PasswordService } from "./password.service.js";
import { DEFAULT_RECOVERY_CODE_COUNT, type RecoveryCodeBatch } from "./recovery-codes.service.js";
import type { TotpEnrollment } from "./totp.service.js";

const OWNER_SECURITY_ADVISORY_LOCK_KEY = 742001;

const bootstrapIdentitySchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, "Username must be at least 3 characters")
    .max(64, "Username must be at most 64 characters")
    .regex(
      /^[a-zA-Z0-9._-]+$/,
      "Username may only contain letters, digits, dots, underscores, and hyphens",
    ),
  email: z.string().trim().toLowerCase().email("Invalid owner email address").max(254),
});

export interface OwnerBootstrapInput {
  username: string;
  email: string;
  password: string;
  recoveryCodeCount?: number;
}

export interface OwnerBootstrapResult {
  ownerId: string;
  username: string;
  email: string;
  provisioningUri: string;
  manualTotpSecret: string;
  recoveryCodes: string[];
}

export interface OwnerBootstrapDeps {
  passwordService: Pick<PasswordService, "validatePolicy" | "hashPassword">;
  totpService: {
    generateEnrollment: (accountLabel: string) => TotpEnrollment;
  };
  recoveryCodesService: {
    generateBatch: (count?: number) => RecoveryCodeBatch;
  };
}

export class OwnerAlreadyExistsError extends Error {
  constructor() {
    super("An Owner account already exists. Refusing to create a second Owner account.");
    this.name = "OwnerAlreadyExistsError";
  }
}

export class OwnerNotFoundError extends Error {
  constructor() {
    super("No Owner account exists. Run owner:bootstrap first.");
    this.name = "OwnerNotFoundError";
  }
}

export class InvalidOwnerPasswordError extends Error {
  constructor() {
    super("Current Owner password is invalid. Refusing to rotate 2FA credentials.");
    this.name = "InvalidOwnerPasswordError";
  }
}

export interface OwnerAccountSummary {
  id: string;
  username: string;
  email: string;
  totpEnabled: boolean;
  totpEnabledAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface OwnerTwoFactorRotationInput {
  password: string;
  recoveryCodeCount?: number;
}

export interface OwnerTwoFactorRotationResult {
  ownerId: string;
  username: string;
  email: string;
  rotatedAt: Date;
  revokedSessionCount: number;
  provisioningUri: string;
  manualTotpSecret: string;
  recoveryCodes: string[];
}

export interface OwnerTwoFactorRotationDeps {
  passwordService: Pick<PasswordService, "verifyPassword">;
  totpService: {
    generateEnrollment: (accountLabel: string) => TotpEnrollment;
  };
  recoveryCodesService: {
    generateBatch: (count?: number) => RecoveryCodeBatch;
  };
}

export async function getOwnerAccountSummary(db: AppDatabase): Promise<OwnerAccountSummary | null> {
  const [owner] = await db
    .select({
      id: ownerUsers.id,
      username: ownerUsers.username,
      email: ownerUsers.email,
      totpEnabled: ownerUsers.totpEnabled,
      totpEnabledAt: ownerUsers.totpEnabledAt,
      createdAt: ownerUsers.createdAt,
      updatedAt: ownerUsers.updatedAt,
    })
    .from(ownerUsers)
    .limit(1);

  return owner ?? null;
}

export async function hasExistingOwner(db: AppDatabase): Promise<boolean> {
  const existing = await db.select({ id: ownerUsers.id }).from(ownerUsers).limit(1);
  return existing.length > 0;
}

/**
 * Atomically initializes the single Owner account, encrypted TOTP secret, and
 * hashed single-use recovery codes inside a single PostgreSQL transaction.
 */
export async function bootstrapOwner(
  db: AppDatabase,
  deps: OwnerBootstrapDeps,
  input: OwnerBootstrapInput,
): Promise<OwnerBootstrapResult> {
  const identity = bootstrapIdentitySchema.parse({
    username: input.username,
    email: input.email,
  });

  // Validate password policy before opening transaction or allocating resources.
  deps.passwordService.validatePolicy(input.password);

  const recoveryCodeCount = input.recoveryCodeCount ?? DEFAULT_RECOVERY_CODE_COUNT;
  const passwordHash = await deps.passwordService.hashPassword(input.password);
  const totpEnrollment = deps.totpService.generateEnrollment(identity.email);
  const recoveryBatch = deps.recoveryCodesService.generateBatch(recoveryCodeCount);

  const createdOwner = await db.transaction(async (tx) => {
    // Serialize concurrent bootstrap/rotation attempts using an exclusive advisory transaction lock.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(${OWNER_SECURITY_ADVISORY_LOCK_KEY})`);

    const existing = await tx.select({ id: ownerUsers.id }).from(ownerUsers).limit(1);
    if (existing.length > 0) {
      throw new OwnerAlreadyExistsError();
    }

    const now = new Date();
    const [owner] = await tx
      .insert(ownerUsers)
      .values({
        username: identity.username,
        email: identity.email,
        passwordHash,
        totpSecretEncrypted: totpEnrollment.encryptedSecret,
        totpEnabled: true,
        totpEnabledAt: now,
        createdAt: now,
        updatedAt: now,
      })
      .returning({
        id: ownerUsers.id,
        username: ownerUsers.username,
        email: ownerUsers.email,
      });

    if (!owner) {
      throw new Error("Failed to insert Owner account record.");
    }

    await tx.insert(ownerRecoveryCodes).values(
      recoveryBatch.codeHashes.map((codeHash) => ({
        ownerUserId: owner.id,
        codeHash,
      })),
    );

    return owner;
  });

  return {
    ownerId: createdOwner.id,
    username: createdOwner.username,
    email: createdOwner.email,
    provisioningUri: totpEnrollment.provisioningUri,
    manualTotpSecret: totpEnrollment.manualSecret,
    recoveryCodes: recoveryBatch.plaintextCodes,
  };
}

/**
 * Atomically rotates the existing Owner account's TOTP secret and single-use recovery codes,
 * invalidating all prior recovery codes and active sessions while preserving the Owner account
 * ID, username, email, and Argon2id password hash untouched.
 */
export async function rotateOwnerTwoFactor(
  db: AppDatabase,
  deps: OwnerTwoFactorRotationDeps,
  input: OwnerTwoFactorRotationInput,
): Promise<OwnerTwoFactorRotationResult> {
  if (typeof input.password !== "string" || input.password.length === 0) {
    throw new InvalidOwnerPasswordError();
  }

  const recoveryCodeCount = input.recoveryCodeCount ?? DEFAULT_RECOVERY_CODE_COUNT;

  const rotated = await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(${OWNER_SECURITY_ADVISORY_LOCK_KEY})`);

    const [owner] = await tx
      .select({
        id: ownerUsers.id,
        username: ownerUsers.username,
        email: ownerUsers.email,
        passwordHash: ownerUsers.passwordHash,
      })
      .from(ownerUsers)
      .limit(1);

    if (!owner) {
      throw new OwnerNotFoundError();
    }

    const passwordValid = await deps.passwordService.verifyPassword(
      owner.passwordHash,
      input.password,
    );
    if (!passwordValid) {
      throw new InvalidOwnerPasswordError();
    }

    const totpEnrollment = deps.totpService.generateEnrollment(owner.email);
    const recoveryBatch = deps.recoveryCodesService.generateBatch(recoveryCodeCount);
    const now = new Date();

    await tx
      .update(ownerUsers)
      .set({
        totpSecretEncrypted: totpEnrollment.encryptedSecret,
        totpEnabled: true,
        totpEnabledAt: now,
        updatedAt: now,
      })
      .where(eq(ownerUsers.id, owner.id));

    // Permanently invalidate all previous recovery codes (used and unused) before inserting fresh hashes.
    await tx.delete(ownerRecoveryCodes).where(eq(ownerRecoveryCodes.ownerUserId, owner.id));

    await tx.insert(ownerRecoveryCodes).values(
      recoveryBatch.codeHashes.map((codeHash) => ({
        ownerUserId: owner.id,
        codeHash,
        createdAt: now,
      })),
    );

    // Revoke any active sessions so compromised 2FA cannot persist via an existing cookie.
    const revokedSessions = await tx
      .update(sessions)
      .set({ revokedAt: now })
      .where(and(eq(sessions.ownerUserId, owner.id), isNull(sessions.revokedAt)))
      .returning({ id: sessions.id });

    return {
      ownerId: owner.id,
      username: owner.username,
      email: owner.email,
      rotatedAt: now,
      revokedSessionCount: revokedSessions.length,
      provisioningUri: totpEnrollment.provisioningUri,
      manualTotpSecret: totpEnrollment.manualSecret,
      recoveryCodes: recoveryBatch.plaintextCodes,
    };
  });

  return rotated;
}
