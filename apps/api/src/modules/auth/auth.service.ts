import { eq, or } from "drizzle-orm";
import type { LoginRequestInput, VerifyTwoFactorRequestInput } from "@portfolio/shared";
import type { AppDatabase } from "../../db/client.js";
import { ownerUsers } from "../../db/schema.js";
import { AppError } from "../../middleware/error-handler.js";
import type { PasswordService } from "./password.service.js";
import type { PreAuthTokenService } from "./preauth-token.service.js";
import type { RecoveryCodesService } from "./recovery-codes.service.js";
import type { CreatedSession, SessionClientMetadata, SessionService } from "./session.service.js";
import type { TotpService } from "./totp.service.js";

// Valid Argon2id PHC hash matching production parameters, used strictly for constant-time
// dummy verification when no matching Owner exists (prevents account-enumeration timing).
const DUMMY_ARGON2ID_HASH =
  "$argon2id$v=19$m=19456,t=3,p=1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

export type LoginResult =
  | {
      stage: "requires_two_factor";
      preAuthToken: string;
    }
  | {
      stage: "authenticated";
      owner: {
        id: string;
        username: string;
        email: string;
      };
      session: CreatedSession;
      remainingRecoveryCodes?: number;
    };

export interface AuthServiceDeps {
  db: AppDatabase;
  passwordService: PasswordService;
  totpService: TotpService;
  recoveryCodesService: RecoveryCodesService;
  sessionService: SessionService;
  preAuthTokenService: PreAuthTokenService;
}

export class AuthService {
  private readonly db: AppDatabase;
  private readonly passwordService: PasswordService;
  private readonly totpService: TotpService;
  private readonly recoveryCodesService: RecoveryCodesService;
  private readonly sessionService: SessionService;
  private readonly preAuthTokenService: PreAuthTokenService;

  constructor(deps: AuthServiceDeps) {
    this.db = deps.db;
    this.passwordService = deps.passwordService;
    this.totpService = deps.totpService;
    this.recoveryCodesService = deps.recoveryCodesService;
    this.sessionService = deps.sessionService;
    this.preAuthTokenService = deps.preAuthTokenService;
  }

  private invalidCredentialsError(): AppError {
    return new AppError(401, "INVALID_CREDENTIALS", "Invalid credentials.");
  }

  private async findOwnerByIdentifier(identifier: string) {
    const trimmed = identifier.trim();
    const lowered = trimmed.toLowerCase();
    const rows = await this.db
      .select()
      .from(ownerUsers)
      .where(or(eq(ownerUsers.username, trimmed), eq(ownerUsers.email, lowered)))
      .limit(1);
    return rows[0] ?? null;
  }

  private async verifySecondFactor(
    owner: typeof ownerUsers.$inferSelect,
    factor: { totpCode?: string; recoveryCode?: string },
  ): Promise<{ remainingRecoveryCodes?: number }> {
    if (!owner.totpEnabled || !owner.totpSecretEncrypted) {
      throw this.invalidCredentialsError();
    }

    if (factor.totpCode) {
      const valid = await this.totpService.verifyEncryptedSecret(
        owner.totpSecretEncrypted,
        factor.totpCode,
      );
      if (!valid) {
        throw this.invalidCredentialsError();
      }
      return {};
    }

    if (factor.recoveryCode) {
      const consumed = await this.recoveryCodesService.consumeCode(
        this.db,
        owner.id,
        factor.recoveryCode,
      );
      if (!consumed.consumed) {
        throw this.invalidCredentialsError();
      }
      return { remainingRecoveryCodes: consumed.remainingUnusedCount };
    }

    throw this.invalidCredentialsError();
  }

  public async login(
    input: LoginRequestInput,
    meta: SessionClientMetadata = {},
  ): Promise<LoginResult> {
    const owner = await this.findOwnerByIdentifier(input.identifier);
    if (!owner) {
      // Constant-time dummy Argon2id check so nonexistent accounts cannot be distinguished.
      await this.passwordService.verifyPassword(DUMMY_ARGON2ID_HASH, input.password);
      throw this.invalidCredentialsError();
    }

    const passwordValid = await this.passwordService.verifyPassword(
      owner.passwordHash,
      input.password,
    );
    if (!passwordValid || !owner.totpEnabled || !owner.totpSecretEncrypted) {
      throw this.invalidCredentialsError();
    }

    // Two-step flow: password verified, second factor not yet supplied.
    // Do NOT create a PostgreSQL session row yet; issue short-lived pre-auth cookie only.
    if (!input.totpCode && !input.recoveryCode) {
      return {
        stage: "requires_two_factor",
        preAuthToken: this.preAuthTokenService.issue(owner.id),
      };
    }

    // Single-step flow: verify second factor before creating a verified PostgreSQL session.
    const factorResult = await this.verifySecondFactor(owner, {
      totpCode: input.totpCode,
      recoveryCode: input.recoveryCode,
    });

    const session = await this.sessionService.createVerifiedSession(owner.id, meta);

    return {
      stage: "authenticated",
      owner: {
        id: owner.id,
        username: owner.username,
        email: owner.email,
      },
      session,
      ...(factorResult.remainingRecoveryCodes !== undefined
        ? { remainingRecoveryCodes: factorResult.remainingRecoveryCodes }
        : {}),
    };
  }

  public async verifyTwoFactor(
    preAuthToken: unknown,
    input: VerifyTwoFactorRequestInput,
    meta: SessionClientMetadata = {},
  ): Promise<Extract<LoginResult, { stage: "authenticated" }>> {
    const challenge = this.preAuthTokenService.verify(preAuthToken);
    if (!challenge) {
      throw this.invalidCredentialsError();
    }

    const rows = await this.db
      .select()
      .from(ownerUsers)
      .where(eq(ownerUsers.id, challenge.ownerUserId))
      .limit(1);
    const owner = rows[0];
    if (!owner) {
      throw this.invalidCredentialsError();
    }

    const factorResult = await this.verifySecondFactor(owner, {
      totpCode: input.totpCode,
      recoveryCode: input.recoveryCode,
    });

    const session = await this.sessionService.createVerifiedSession(owner.id, meta);

    return {
      stage: "authenticated",
      owner: {
        id: owner.id,
        username: owner.username,
        email: owner.email,
      },
      session,
      ...(factorResult.remainingRecoveryCodes !== undefined
        ? { remainingRecoveryCodes: factorResult.remainingRecoveryCodes }
        : {}),
    };
  }
}
