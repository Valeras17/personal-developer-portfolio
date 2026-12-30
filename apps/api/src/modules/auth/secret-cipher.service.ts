import crypto from "node:crypto";

const AES_ALGORITHM = "aes-256-gcm";
const EXPECTED_KEY_BYTES = 32;
const IV_BYTES = 12; // 96-bit nonce per NIST SP 800-38D for AES-GCM
const AUTH_TAG_BYTES = 16;
const PAYLOAD_VERSION = "v1";
const AAD_CONTEXT = Buffer.from("portfolio:owner:totp-secret:v1", "utf8");
const HEX_KEY_REGEX = /^[0-9a-fA-F]{64}$/;

export class SecretCipherError extends Error {
  public readonly code:
    "MISSING_KEY" | "INVALID_KEY" | "INVALID_INPUT" | "INVALID_PAYLOAD" | "DECRYPTION_FAILED";

  constructor(code: SecretCipherError["code"], message: string) {
    super(message);
    this.name = "SecretCipherError";
    this.code = code;
  }
}

export function parseEncryptionKey(rawKeyHex: unknown): Buffer {
  if (typeof rawKeyHex !== "string" || rawKeyHex.trim().length === 0) {
    throw new SecretCipherError(
      "MISSING_KEY",
      "TOTP_ENCRYPTION_KEY is required and must be configured via environment variables.",
    );
  }

  const trimmed = rawKeyHex.trim();
  if (!HEX_KEY_REGEX.test(trimmed)) {
    throw new SecretCipherError(
      "INVALID_KEY",
      "TOTP_ENCRYPTION_KEY must be an exact 64-character hexadecimal string (32 bytes for AES-256-GCM).",
    );
  }

  const key = Buffer.from(trimmed, "hex");
  if (key.length !== EXPECTED_KEY_BYTES) {
    throw new SecretCipherError(
      "INVALID_KEY",
      `TOTP_ENCRYPTION_KEY must decode to exactly ${EXPECTED_KEY_BYTES} bytes.`,
    );
  }

  return key;
}

/**
 * Authenticated AES-256-GCM cipher for encrypting sensitive TOTP secrets at rest.
 * Format: `v1:<iv_base64url>:<authTag_base64url>:<ciphertext_base64url>`
 */
export class SecretCipherService {
  private readonly key: Buffer;

  constructor(rawKeyHex: string) {
    this.key = parseEncryptionKey(rawKeyHex);
  }

  public encrypt(plaintext: string): string {
    if (typeof plaintext !== "string" || plaintext.length === 0) {
      throw new SecretCipherError("INVALID_INPUT", "Plaintext secret must be a non-empty string.");
    }

    const iv = crypto.randomBytes(IV_BYTES);
    const cipher = crypto.createCipheriv(AES_ALGORITHM, this.key, iv, {
      authTagLength: AUTH_TAG_BYTES,
    });
    cipher.setAAD(AAD_CONTEXT);

    const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
    const authTag = cipher.getAuthTag();

    return [
      PAYLOAD_VERSION,
      iv.toString("base64url"),
      authTag.toString("base64url"),
      encrypted.toString("base64url"),
    ].join(":");
  }

  public decrypt(payload: string): string {
    if (typeof payload !== "string" || payload.length === 0) {
      throw new SecretCipherError("INVALID_PAYLOAD", "Encrypted secret payload is empty.");
    }

    const parts = payload.split(":");
    if (parts.length !== 4) {
      throw new SecretCipherError("INVALID_PAYLOAD", "Encrypted secret payload format is invalid.");
    }

    const [version, ivB64, tagB64, ciphertextB64] = parts as [string, string, string, string];
    if (version !== PAYLOAD_VERSION) {
      throw new SecretCipherError(
        "INVALID_PAYLOAD",
        "Unsupported encrypted secret payload version.",
      );
    }

    const iv = Buffer.from(ivB64, "base64url");
    const authTag = Buffer.from(tagB64, "base64url");
    const ciphertext = Buffer.from(ciphertextB64, "base64url");

    if (iv.length !== IV_BYTES || authTag.length !== AUTH_TAG_BYTES || ciphertext.length === 0) {
      throw new SecretCipherError(
        "INVALID_PAYLOAD",
        "Encrypted secret payload components have invalid lengths.",
      );
    }

    try {
      const decipher = crypto.createDecipheriv(AES_ALGORITHM, this.key, iv, {
        authTagLength: AUTH_TAG_BYTES,
      });
      decipher.setAAD(AAD_CONTEXT);
      decipher.setAuthTag(authTag);

      const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
      return decrypted.toString("utf8");
    } catch {
      throw new SecretCipherError(
        "DECRYPTION_FAILED",
        "Failed to authenticate or decrypt stored secret with the configured encryption key.",
      );
    }
  }
}
