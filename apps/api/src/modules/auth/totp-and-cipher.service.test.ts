import crypto from "node:crypto";
import { generate } from "otplib";
import { describe, expect, it } from "vitest";
import { SecretCipherError, SecretCipherService } from "./secret-cipher.service.js";
import { TotpService } from "./totp.service.js";

const TEST_KEY_HEX = crypto.randomBytes(32).toString("hex");
const OTHER_KEY_HEX = crypto.randomBytes(32).toString("hex");

describe("SecretCipherService (AES-256-GCM)", () => {
  it("encrypts and decrypts secrets cleanly with fresh nonces", () => {
    const cipher = new SecretCipherService(TEST_KEY_HEX);
    const secret = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP";

    const encrypted1 = cipher.encrypt(secret);
    const encrypted2 = cipher.encrypt(secret);

    expect(encrypted1).not.toBe(encrypted2);
    expect(encrypted1).not.toContain(secret);
    expect(encrypted1.startsWith("v1:")).toBe(true);
    expect(cipher.decrypt(encrypted1)).toBe(secret);
    expect(cipher.decrypt(encrypted2)).toBe(secret);
  });

  it("fails authentication when ciphertext or auth tag is tampered", () => {
    const cipher = new SecretCipherService(TEST_KEY_HEX);
    const payload = cipher.encrypt("BASE32SECRETVALUE1234567890");
    const [version, iv, tag, ciphertext] = payload.split(":") as [string, string, string, string];

    // Tamper ciphertext byte
    const ctBuf = Buffer.from(ciphertext, "base64url");
    ctBuf[0] = ctBuf[0]! ^ 0xff;
    const tamperedCtPayload = [version, iv, tag, ctBuf.toString("base64url")].join(":");
    expect(() => cipher.decrypt(tamperedCtPayload)).toThrow(SecretCipherError);

    // Tamper auth tag byte
    const tagBuf = Buffer.from(tag, "base64url");
    tagBuf[0] = tagBuf[0]! ^ 0xff;
    const tamperedTagPayload = [version, iv, tagBuf.toString("base64url"), ciphertext].join(":");
    expect(() => cipher.decrypt(tamperedTagPayload)).toThrow(SecretCipherError);
  });

  it("fails safely with wrong, missing, or invalid encryption keys", () => {
    const cipherA = new SecretCipherService(TEST_KEY_HEX);
    const cipherB = new SecretCipherService(OTHER_KEY_HEX);
    const encrypted = cipherA.encrypt("TOPSECRETBASE32");

    expect(() => cipherB.decrypt(encrypted)).toThrow(SecretCipherError);
    expect(() => new SecretCipherService("")).toThrow(SecretCipherError);
    expect(() => new SecretCipherService("too-short")).toThrow(SecretCipherError);
    expect(() => new SecretCipherService("z".repeat(64))).toThrow(SecretCipherError);
    expect(() => cipherA.decrypt("v1:invalid")).toThrow(SecretCipherError);
    expect(() => cipherA.decrypt("v2:a:b:c")).toThrow(SecretCipherError);
  });
});

describe("TotpService (otplib v13 + AES-256-GCM)", () => {
  const cipher = new SecretCipherService(TEST_KEY_HEX);
  const totp = new TotpService(cipher, {
    issuer: "Personal Developer Portfolio",
    epochToleranceSeconds: 30,
  });

  it("generates unique secrets, encrypted blobs, and standards-compliant provisioning URIs", () => {
    const enroll1 = totp.generateEnrollment("owner@example.com");
    const enroll2 = totp.generateEnrollment("owner@example.com");

    expect(enroll1.manualSecret).not.toBe(enroll2.manualSecret);
    expect(enroll1.manualSecret.length).toBeGreaterThanOrEqual(26);
    expect(enroll1.encryptedSecret).not.toContain(enroll1.manualSecret);
    expect(cipher.decrypt(enroll1.encryptedSecret)).toBe(enroll1.manualSecret);

    expect(enroll1.provisioningUri).toMatch(/^otpauth:\/\/totp\//);
    expect(enroll1.provisioningUri).toContain("secret=" + enroll1.manualSecret);
    expect(enroll1.provisioningUri).toContain("issuer=Personal%20Developer%20Portfolio");
    expect(enroll1.provisioningUri).toContain("owner%40example.com");
  });

  it("verifies valid TOTP codes, allows ±30s drift, and rejects expired or malformed codes", async () => {
    const enrollment = totp.generateEnrollment("owner@example.com");
    const baseEpoch = 1_767_110_400; // Fixed Unix timestamp in seconds

    const currentCode = await generate({
      secret: enrollment.manualSecret,
      epoch: baseEpoch,
      period: 30,
      digits: 6,
      algorithm: "sha1",
    });

    const previousStepCode = await generate({
      secret: enrollment.manualSecret,
      epoch: baseEpoch - 30,
      period: 30,
      digits: 6,
      algorithm: "sha1",
    });

    const staleCode = await generate({
      secret: enrollment.manualSecret,
      epoch: baseEpoch - 120,
      period: 30,
      digits: 6,
      algorithm: "sha1",
    });

    await expect(
      totp.verifyEncryptedSecret(enrollment.encryptedSecret, currentCode, baseEpoch),
    ).resolves.toBe(true);
    await expect(
      totp.verifyEncryptedSecret(
        enrollment.encryptedSecret,
        `${currentCode.slice(0, 3)} ${currentCode.slice(3)}`,
        baseEpoch,
      ),
    ).resolves.toBe(true);
    await expect(
      totp.verifyEncryptedSecret(enrollment.encryptedSecret, previousStepCode, baseEpoch),
    ).resolves.toBe(true);

    // Outside the ±30s window must fail
    await expect(
      totp.verifyEncryptedSecret(enrollment.encryptedSecret, staleCode, baseEpoch),
    ).resolves.toBe(false);

    // Malformed & invalid codes must fail closed
    await expect(
      totp.verifyEncryptedSecret(enrollment.encryptedSecret, "000000", baseEpoch),
    ).resolves.toBe(false);
    await expect(
      totp.verifyEncryptedSecret(enrollment.encryptedSecret, "12345", baseEpoch),
    ).resolves.toBe(false);
    await expect(
      totp.verifyEncryptedSecret(enrollment.encryptedSecret, "abcdef", baseEpoch),
    ).resolves.toBe(false);
    await expect(
      totp.verifyEncryptedSecret(enrollment.encryptedSecret, null, baseEpoch),
    ).resolves.toBe(false);
  });
});
