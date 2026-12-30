import crypto from "node:crypto";
import { and, count, eq, isNull } from "drizzle-orm";
import type { AppDatabase } from "../../db/client.js";
import { ownerRecoveryCodes } from "../../db/schema.js";
import { parseEncryptionKey } from "./secret-cipher.service.js";

/**
 * Unambiguous 32-character alphabet (all 26 letters except I/O + digits 2-9).
 * 12 characters = 32^12 = 2^60 (~1.15e18) combinations per recovery code with zero modulo bias.
 */
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_RAW_LENGTH = 12;
const CODE_GROUP_SIZE = 4;
const NORMALIZED_CODE_REGEX = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{12}$/;
const HKDF_INFO = Buffer.from("portfolio:owner:recovery-code-hmac:v1", "utf8");

export const DEFAULT_RECOVERY_CODE_COUNT = 10;

export interface RecoveryCodeBatch {
  /** Plaintext formatted codes (`XXXX-XXXX-XXXX`) to display once to the operator. */
  plaintextCodes: string[];
  /** Hashes only — safe to persist in `owner_recovery_codes`. */
  codeHashes: string[];
}

export interface RecoveryCodeConsumptionResult {
  consumed: boolean;
  remainingUnusedCount: number;
}

export function normalizeRecoveryCode(rawCode: unknown): string | null {
  if (typeof rawCode !== "string") {
    return null;
  }
  const compact = rawCode
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "");
  return NORMALIZED_CODE_REGEX.test(compact) ? compact : null;
}

function formatRecoveryCode(compact: string): string {
  const groups: string[] = [];
  for (let i = 0; i < compact.length; i += CODE_GROUP_SIZE) {
    groups.push(compact.slice(i, i + CODE_GROUP_SIZE));
  }
  return groups.join("-");
}

function generateSingleCode(): string {
  const bytes = crypto.randomBytes(CODE_RAW_LENGTH);
  let raw = "";
  for (let i = 0; i < CODE_RAW_LENGTH; i++) {
    // 256 is an exact multiple of 32 -> zero modulo bias.
    raw += CODE_ALPHABET[bytes[i]! & 31];
  }
  return formatRecoveryCode(raw);
}

/**
 * Manages cryptographically random one-time recovery codes hashed with an HKDF-derived
 * HMAC-SHA256 key and consumed atomically via conditional PostgreSQL UPDATE.
 */
export class RecoveryCodesService {
  private readonly hmacKey: Buffer;

  constructor(masterKeyHex: string) {
    const masterKey = parseEncryptionKey(masterKeyHex);
    this.hmacKey = Buffer.from(
      crypto.hkdfSync("sha256", masterKey, Buffer.alloc(0), HKDF_INFO, 32),
    );
  }

  public hashCode(rawCode: string): string {
    const normalized = normalizeRecoveryCode(rawCode);
    if (!normalized) {
      throw new Error("Invalid recovery code format.");
    }
    return crypto.createHmac("sha256", this.hmacKey).update(normalized, "utf8").digest("hex");
  }

  public verifyCodeHash(rawCode: unknown, expectedHash: string): boolean {
    const normalized = normalizeRecoveryCode(rawCode);
    if (!normalized || typeof expectedHash !== "string" || expectedHash.length !== 64) {
      return false;
    }

    const actual = crypto.createHmac("sha256", this.hmacKey).update(normalized, "utf8").digest();
    const expected = Buffer.from(expectedHash, "hex");
    if (actual.length !== expected.length) {
      return false;
    }
    return crypto.timingSafeEqual(actual, expected);
  }

  public generateBatch(totalCodes: number = DEFAULT_RECOVERY_CODE_COUNT): RecoveryCodeBatch {
    if (!Number.isInteger(totalCodes) || totalCodes < 1 || totalCodes > 32) {
      throw new Error("Recovery code batch size must be an integer between 1 and 32.");
    }

    const plaintextSet = new Set<string>();
    while (plaintextSet.size < totalCodes) {
      plaintextSet.add(generateSingleCode());
    }

    const plaintextCodes = Array.from(plaintextSet);
    const codeHashes = plaintextCodes.map((code) => this.hashCode(code));

    return { plaintextCodes, codeHashes };
  }

  /**
   * Atomically consumes a single unused recovery code for the specified owner.
   * Uses a conditional UPDATE (`WHERE used_at IS NULL`) inside a transaction so
   * PostgreSQL's row-level write lock prevents concurrent double consumption.
   */
  public async consumeCode(
    db: AppDatabase,
    ownerUserId: string,
    rawCode: unknown,
  ): Promise<RecoveryCodeConsumptionResult> {
    const normalized = normalizeRecoveryCode(rawCode);
    if (!normalized) {
      const remainingUnusedCount = await this.countUnusedCodes(db, ownerUserId);
      return { consumed: false, remainingUnusedCount };
    }

    const codeHash = this.hashCode(normalized);

    return db.transaction(async (tx) => {
      const updated = await tx
        .update(ownerRecoveryCodes)
        .set({ usedAt: new Date() })
        .where(
          and(
            eq(ownerRecoveryCodes.ownerUserId, ownerUserId),
            eq(ownerRecoveryCodes.codeHash, codeHash),
            isNull(ownerRecoveryCodes.usedAt),
          ),
        )
        .returning({ id: ownerRecoveryCodes.id });

      const [remaining] = await tx
        .select({ value: count() })
        .from(ownerRecoveryCodes)
        .where(
          and(eq(ownerRecoveryCodes.ownerUserId, ownerUserId), isNull(ownerRecoveryCodes.usedAt)),
        );

      return {
        consumed: updated.length === 1,
        remainingUnusedCount: remaining?.value ?? 0,
      };
    });
  }

  public async countUnusedCodes(db: AppDatabase, ownerUserId: string): Promise<number> {
    const [remaining] = await db
      .select({ value: count() })
      .from(ownerRecoveryCodes)
      .where(
        and(eq(ownerRecoveryCodes.ownerUserId, ownerUserId), isNull(ownerRecoveryCodes.usedAt)),
      );
    return remaining?.value ?? 0;
  }
}
