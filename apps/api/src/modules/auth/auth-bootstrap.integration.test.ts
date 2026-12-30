import { execFile } from "node:child_process";
import crypto from "node:crypto";
import path from "node:path";
import { promisify } from "node:util";
import { eq, sql } from "drizzle-orm";
import { generate } from "otplib";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  createDb,
  type DatabaseHandle,
  ownerRecoveryCodes,
  ownerUsers,
  runMigrations,
} from "../../db/index.js";
import {
  bootstrapOwner,
  OwnerAlreadyExistsError,
  PasswordService,
  RecoveryCodesService,
  SecretCipherService,
  TotpService,
} from "./index.js";

const execFileAsync = promisify(execFile);
const testDatabaseUrl = process.env.TEST_DATABASE_URL?.trim();
const describeDb = testDatabaseUrl ? describe : describe.skip;

const TEST_KEY_HEX = crypto.randomBytes(32).toString("hex");
const TEST_PASSWORD = "Bootstrap!Owner#Password2026";

describeDb("Owner bootstrap & recovery code consumption (PostgreSQL 18 integration)", () => {
  let handle: DatabaseHandle;
  const passwordService = new PasswordService();
  const cipherService = new SecretCipherService(TEST_KEY_HEX);
  const totpService = new TotpService(cipherService);
  const recoveryCodesService = new RecoveryCodesService(TEST_KEY_HEX);

  beforeAll(async () => {
    handle = createDb(testDatabaseUrl!);
    await handle.db.execute(sql`DROP SCHEMA IF EXISTS public CASCADE`);
    await handle.db.execute(sql`CREATE SCHEMA public`);
    await handle.db.execute(sql`DROP SCHEMA IF EXISTS drizzle CASCADE`);
    await runMigrations(handle.db);
  });

  beforeEach(async () => {
    await handle.db.delete(ownerRecoveryCodes);
    await handle.db.delete(ownerUsers);
  });

  afterAll(async () => {
    if (handle) {
      await handle.close();
    }
  });

  it("creates single Owner with Argon2id hash, encrypted TOTP, and hashed recovery codes, then refuses second bootstrap", async () => {
    const result = await bootstrapOwner(
      handle.db,
      { passwordService, totpService, recoveryCodesService },
      {
        username: "portfolio_owner",
        email: "Owner@Example.com",
        password: TEST_PASSWORD,
      },
    );

    expect(result.username).toBe("portfolio_owner");
    expect(result.email).toBe("owner@example.com");
    expect(result.recoveryCodes).toHaveLength(10);
    expect(result.provisioningUri).toMatch(/^otpauth:\/\/totp\//);
    expect("passwordHash" in result).toBe(false);
    expect("totpSecretEncrypted" in result).toBe(false);

    // Inspect persisted DB state directly
    const [storedOwner] = await handle.db
      .select()
      .from(ownerUsers)
      .where(eq(ownerUsers.id, result.ownerId));

    expect(storedOwner).toBeDefined();
    expect(storedOwner!.passwordHash).toMatch(/^\$argon2id\$/);
    expect(storedOwner!.passwordHash).not.toContain(TEST_PASSWORD);
    await expect(
      passwordService.verifyPassword(storedOwner!.passwordHash, TEST_PASSWORD),
    ).resolves.toBe(true);

    expect(storedOwner!.totpEnabled).toBe(true);
    expect(storedOwner!.totpSecretEncrypted).toBeTruthy();
    expect(storedOwner!.totpSecretEncrypted).not.toContain(result.manualTotpSecret);
    expect(cipherService.decrypt(storedOwner!.totpSecretEncrypted!)).toBe(result.manualTotpSecret);

    // Verify a live TOTP token generated from the enrolled secret validates against stored encrypted secret
    const epoch = Math.floor(Date.now() / 1000);
    const liveToken = await generate({ secret: result.manualTotpSecret, epoch });
    await expect(
      totpService.verifyEncryptedSecret(storedOwner!.totpSecretEncrypted!, liveToken, epoch),
    ).resolves.toBe(true);

    // Verify recovery codes are stored ONLY as hashes
    const storedCodes = await handle.db
      .select()
      .from(ownerRecoveryCodes)
      .where(eq(ownerRecoveryCodes.ownerUserId, result.ownerId));

    expect(storedCodes).toHaveLength(10);
    for (const row of storedCodes) {
      expect(row.codeHash).toMatch(/^[0-9a-f]{64}$/);
      expect(row.usedAt).toBeNull();
      expect(result.recoveryCodes).not.toContain(row.codeHash);
    }

    // Refuses creating a second Owner account
    await expect(
      bootstrapOwner(
        handle.db,
        { passwordService, totpService, recoveryCodesService },
        {
          username: "second_owner",
          email: "second@example.com",
          password: TEST_PASSWORD,
        },
      ),
    ).rejects.toThrow(OwnerAlreadyExistsError);

    const allOwners = await handle.db.select().from(ownerUsers);
    expect(allOwners).toHaveLength(1);
  });

  it("rolls back the entire bootstrap transaction if recovery code insertion fails", async () => {
    const duplicateHash = "a".repeat(64);
    const failingRecoveryStub = {
      generateBatch: () => ({
        plaintextCodes: ["AAAA-BBBB-CCCC", "DDDD-EEEE-FFFF"],
        // Duplicate codeHash triggers PostgreSQL unique constraint failure AFTER owner insert
        codeHashes: [duplicateHash, duplicateHash],
      }),
    };

    await expect(
      bootstrapOwner(
        handle.db,
        { passwordService, totpService, recoveryCodesService: failingRecoveryStub },
        {
          username: "rollback_owner",
          email: "rollback@example.com",
          password: TEST_PASSWORD,
        },
      ),
    ).rejects.toThrow();

    // Neither owner_users nor owner_recovery_codes may have partial rows
    const ownersAfterFailure = await handle.db.select().from(ownerUsers);
    const codesAfterFailure = await handle.db.select().from(ownerRecoveryCodes);
    expect(ownersAfterFailure).toHaveLength(0);
    expect(codesAfterFailure).toHaveLength(0);
  });

  it("consumes recovery codes once, rejects reuse, and prevents concurrent double consumption", async () => {
    const result = await bootstrapOwner(
      handle.db,
      { passwordService, totpService, recoveryCodesService },
      {
        username: "recovery_owner",
        email: "recovery@example.com",
        password: TEST_PASSWORD,
      },
    );

    const [firstCode, secondCode] = result.recoveryCodes as [string, string];

    // Invalid code fails safely
    const invalidAttempt = await recoveryCodesService.consumeCode(
      handle.db,
      result.ownerId,
      "ZZZZ-ZZZZ-ZZZZ",
    );
    expect(invalidAttempt.consumed).toBe(false);
    expect(invalidAttempt.remainingUnusedCount).toBe(10);

    // Valid code succeeds once
    const firstUse = await recoveryCodesService.consumeCode(handle.db, result.ownerId, firstCode);
    expect(firstUse.consumed).toBe(true);
    expect(firstUse.remainingUnusedCount).toBe(9);

    // Reusing the same code fails
    const replayUse = await recoveryCodesService.consumeCode(handle.db, result.ownerId, firstCode);
    expect(replayUse.consumed).toBe(false);
    expect(replayUse.remainingUnusedCount).toBe(9);

    // Concurrent race: 10 simultaneous attempts to consume secondCode -> strictly ONE wins
    const concurrentResults = await Promise.all(
      Array.from({ length: 10 }, () =>
        recoveryCodesService.consumeCode(handle.db, result.ownerId, secondCode),
      ),
    );

    const winners = concurrentResults.filter((r) => r.consumed);
    const losers = concurrentResults.filter((r) => !r.consumed);

    expect(winners).toHaveLength(1);
    expect(losers).toHaveLength(9);
    await expect(recoveryCodesService.countUnusedCodes(handle.db, result.ownerId)).resolves.toBe(8);
  });

  it("CLI script refuses insecure --password CLI arguments immediately", async () => {
    const cliPath = path.resolve(process.cwd(), "src/cli/bootstrap-owner.ts");
    const tsxCli = path.resolve(process.cwd(), "../../node_modules/tsx/dist/cli.mjs");

    let failedAsExpected = false;
    let stderrOutput = "";
    try {
      await execFileAsync(process.execPath, [tsxCli, cliPath, "--password=ShouldNeverBeAccepted"], {
        env: { ...process.env },
      });
    } catch (err: unknown) {
      failedAsExpected = true;
      if (err && typeof err === "object" && "stderr" in err) {
        stderrOutput = String((err as { stderr?: string }).stderr ?? "");
      }
    }

    expect(failedAsExpected).toBe(true);
    expect(stderrOutput).toMatch(/Passing passwords via CLI arguments is prohibited/i);
  });
});
