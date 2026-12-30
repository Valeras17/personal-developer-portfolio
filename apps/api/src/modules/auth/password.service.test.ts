import { describe, expect, it } from "vitest";
import { PasswordPolicyError, PasswordService } from "./password.service.js";

describe("PasswordService (Argon2id)", () => {
  // Use slightly lower timeCost in unit tests only where testing speed, while verifying defaults too.
  const service = new PasswordService();
  const strongPassword = "Strong!Owner#Password2026";

  it("hashes passwords with Argon2id and verifies the correct password", async () => {
    const hashed = await service.hashPassword(strongPassword);

    expect(hashed).toMatch(/^\$argon2id\$v=19\$m=19456,t=3,p=1\$/);
    expect(hashed).not.toContain(strongPassword);
    await expect(service.verifyPassword(hashed, strongPassword)).resolves.toBe(true);
    expect(service.needsRehash(hashed)).toBe(false);
  });

  it("rejects incorrect passwords", async () => {
    const hashed = await service.hashPassword(strongPassword);
    await expect(service.verifyPassword(hashed, "Wrong!Owner#Password2026")).resolves.toBe(false);
    await expect(service.verifyPassword(hashed, `${strongPassword}x`)).resolves.toBe(false);
  });

  it("produces unique hashes with unique salts for identical passwords", async () => {
    const hash1 = await service.hashPassword(strongPassword);
    const hash2 = await service.hashPassword(strongPassword);

    expect(hash1).not.toBe(hash2);
    await expect(service.verifyPassword(hash1, strongPassword)).resolves.toBe(true);
    await expect(service.verifyPassword(hash2, strongPassword)).resolves.toBe(true);
  });

  it("enforces password policy and rejects weak or malformed inputs", async () => {
    await expect(service.hashPassword("Short1!")).rejects.toThrow(PasswordPolicyError);
    await expect(service.hashPassword("alllowercase1234!")).rejects.toThrow(PasswordPolicyError);
    await expect(service.hashPassword("ALLUPPERCASE1234!")).rejects.toThrow(PasswordPolicyError);
    await expect(service.hashPassword("NoDigitsHere!!!!")).rejects.toThrow(PasswordPolicyError);
    await expect(service.hashPassword("NoSymbolsHere1234")).rejects.toThrow(PasswordPolicyError);
    await expect(service.hashPassword("A".repeat(130) + "a1!")).rejects.toThrow(
      PasswordPolicyError,
    );
    await expect(service.hashPassword("ValidPass123!\0bad")).rejects.toThrow(PasswordPolicyError);
    await expect(service.hashPassword(12345 as unknown as string)).rejects.toThrow(
      PasswordPolicyError,
    );
  });

  it("fails closed when verifying invalid inputs or malformed PHC strings", async () => {
    await expect(service.verifyPassword("not-a-valid-hash", strongPassword)).resolves.toBe(false);
    await expect(service.verifyPassword("", strongPassword)).resolves.toBe(false);
    await expect(service.verifyPassword(null, strongPassword)).resolves.toBe(false);
    await expect(
      service.verifyPassword("$argon2id$v=19$m=19456,t=3,p=1$abc$def", ""),
    ).resolves.toBe(false);
    await expect(
      service.verifyPassword("$argon2id$v=19$m=19456,t=3,p=1$abc$def", "A".repeat(200)),
    ).resolves.toBe(false);
  });

  it("detects when a stored hash requires rehashing under updated parameters", async () => {
    const legacyService = new PasswordService({ memoryCost: 16_384, timeCost: 2 });
    const legacyHash = await legacyService.hashPassword(strongPassword);

    expect(service.needsRehash(legacyHash)).toBe(true);
    expect(service.needsRehash("malformed-hash")).toBe(true);
  });
});
