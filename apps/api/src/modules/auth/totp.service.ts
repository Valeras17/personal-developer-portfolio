import { generateSecret, generateURI, verify } from "otplib";
import type { SecretCipherService } from "./secret-cipher.service.js";

export interface TotpServiceConfig {
  issuer: string;
  digits: 6;
  period: number;
  /** Symmetric clock-drift tolerance in seconds (30s = ±1 TOTP step). */
  epochToleranceSeconds: number;
}

export interface TotpEnrollment {
  /** Base32 secret to display once for manual entry if needed; never persist raw. */
  manualSecret: string;
  /** AES-256-GCM encrypted payload for storage in owner_users.totp_secret_encrypted. */
  encryptedSecret: string;
  /** Standard otpauth://totp/... URI for authenticator apps. */
  provisioningUri: string;
}

export const DEFAULT_TOTP_CONFIG: Readonly<TotpServiceConfig> = {
  issuer: "Personal Developer Portfolio",
  digits: 6,
  period: 30,
  epochToleranceSeconds: 30,
};

const SIX_DIGIT_CODE_REGEX = /^\d{6}$/;

export function normalizeTotpCode(rawCode: unknown): string | null {
  if (typeof rawCode !== "string") {
    return null;
  }
  const normalized = rawCode.replace(/[\s-]+/g, "");
  return SIX_DIGIT_CODE_REGEX.test(normalized) ? normalized : null;
}

export class TotpService {
  private readonly cipher: SecretCipherService;
  private readonly config: Readonly<TotpServiceConfig>;

  constructor(cipher: SecretCipherService, config: Partial<TotpServiceConfig> = {}) {
    this.cipher = cipher;
    this.config = { ...DEFAULT_TOTP_CONFIG, ...config };
  }

  public generateRawSecret(): string {
    // 20-byte (160-bit) RFC 6238 Base32 secret.
    return generateSecret({ length: 20 });
  }

  public buildProvisioningUri(accountLabel: string, rawSecret: string): string {
    const label = accountLabel.trim();
    if (!label) {
      throw new Error("Account label is required to generate a TOTP provisioning URI.");
    }
    return generateURI({
      issuer: this.config.issuer,
      label,
      secret: rawSecret,
      algorithm: "sha1",
      digits: this.config.digits,
      period: this.config.period,
    });
  }

  public generateEnrollment(accountLabel: string): TotpEnrollment {
    const manualSecret = this.generateRawSecret();
    const provisioningUri = this.buildProvisioningUri(accountLabel, manualSecret);
    const encryptedSecret = this.cipher.encrypt(manualSecret);

    return {
      manualSecret,
      encryptedSecret,
      provisioningUri,
    };
  }

  public async verifyRawSecret(
    rawSecret: string,
    rawCode: unknown,
    epochSeconds?: number,
  ): Promise<boolean> {
    const token = normalizeTotpCode(rawCode);
    if (!token || !rawSecret) {
      return false;
    }

    try {
      const result = await verify({
        secret: rawSecret,
        token,
        algorithm: "sha1",
        digits: this.config.digits,
        period: this.config.period,
        epochTolerance: this.config.epochToleranceSeconds,
        ...(epochSeconds !== undefined ? { epoch: epochSeconds } : {}),
      });
      return result.valid === true;
    } catch {
      return false;
    }
  }

  public async verifyEncryptedSecret(
    encryptedSecret: string,
    rawCode: unknown,
    epochSeconds?: number,
  ): Promise<boolean> {
    const token = normalizeTotpCode(rawCode);
    if (!token) {
      return false;
    }

    const rawSecret = this.cipher.decrypt(encryptedSecret);
    return this.verifyRawSecret(rawSecret, token, epochSeconds);
  }
}
