import { sql } from "drizzle-orm";
import { z } from "zod";
import type { AppDatabase } from "../../db/client.js";
import { ownerRecoveryCodes, ownerUsers } from "../../db/schema.js";
import type { PasswordService } from "./password.service.js";
import { DEFAULT_RECOVERY_CODE_COUNT, type RecoveryCodeBatch } from "./recovery-codes.service.js";
import type { TotpEnrollment } from "./totp.service.js";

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
    // Serialize concurrent bootstrap attempts using an exclusive advisory transaction lock.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(742001)`);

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
