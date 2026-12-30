import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_RECOVERY_CODE_COUNT,
  normalizeRecoveryCode,
  RecoveryCodesService,
} from "./recovery-codes.service.js";

const TEST_KEY_HEX = crypto.randomBytes(32).toString("hex");

describe("RecoveryCodesService", () => {
  const service = new RecoveryCodesService(TEST_KEY_HEX);

  it("generates unique formatted high-entropy codes and matching hashes", () => {
    const batch = service.generateBatch();

    expect(batch.plaintextCodes).toHaveLength(DEFAULT_RECOVERY_CODE_COUNT);
    expect(batch.codeHashes).toHaveLength(DEFAULT_RECOVERY_CODE_COUNT);
    expect(new Set(batch.plaintextCodes).size).toBe(DEFAULT_RECOVERY_CODE_COUNT);
    expect(new Set(batch.codeHashes).size).toBe(DEFAULT_RECOVERY_CODE_COUNT);

    for (let i = 0; i < batch.plaintextCodes.length; i++) {
      const code = batch.plaintextCodes[i]!;
      const hash = batch.codeHashes[i]!;

      expect(code).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
      expect(hash).toMatch(/^[0-9a-f]{64}$/);
      expect(hash).not.toContain(code);
      expect(service.verifyCodeHash(code, hash)).toBe(true);
      expect(service.verifyCodeHash(code.toLowerCase().replace(/-/g, " "), hash)).toBe(true);
    }
  });

  it("rejects wrong codes and malformed formats safely", () => {
    const batch = service.generateBatch(2);
    const [code0, code1] = batch.plaintextCodes as [string, string];
    const [hash0] = batch.codeHashes as [string, string];

    expect(service.verifyCodeHash(code1, hash0)).toBe(false);
    expect(service.verifyCodeHash("INVALID", hash0)).toBe(false);
    expect(service.verifyCodeHash(null, hash0)).toBe(false);
    expect(service.verifyCodeHash(code0, "not-a-hex-hash")).toBe(false);
    expect(normalizeRecoveryCode("0000-0000-0000")).toBeNull(); // 0 excluded from alphabet
    expect(() => service.generateBatch(0)).toThrow();
    expect(() => service.generateBatch(50)).toThrow();
  });
});
