import { hash, parseOptions, verify, type Algorithm, type Version } from "@node-rs/argon2";

// Numeric values matching @node-rs/argon2 ambient const enums (compatible with isolatedModules).
const ARGON2ID_ALGORITHM = 2 as Algorithm;
const ARGON2_VERSION_13 = 1 as Version;

export interface PasswordHashOptions {
  memoryCost: number;
  timeCost: number;
  parallelism: number;
  outputLen: number;
}

export interface PasswordPolicyConfig {
  minLength: number;
  maxLength: number;
  requireUppercase: boolean;
  requireLowercase: boolean;
  requireDigit: boolean;
  requireSymbol: boolean;
}

export const DEFAULT_ARGON2_OPTIONS: Readonly<PasswordHashOptions> = {
  // OWASP minimum Argon2id memory floor (19 MiB) with 3 iterations — strong & Termux-friendly.
  memoryCost: 19_456,
  timeCost: 3,
  parallelism: 1,
  outputLen: 32,
};

export const DEFAULT_PASSWORD_POLICY: Readonly<PasswordPolicyConfig> = {
  minLength: 12,
  maxLength: 128,
  requireUppercase: true,
  requireLowercase: true,
  requireDigit: true,
  requireSymbol: true,
};

export class PasswordPolicyError extends Error {
  public readonly violations: readonly string[];

  constructor(violations: string[]) {
    super(`Password does not meet security policy: ${violations.join("; ")}`);
    this.name = "PasswordPolicyError";
    this.violations = violations;
  }
}

export function validatePasswordPolicy(
  password: unknown,
  policy: Readonly<PasswordPolicyConfig> = DEFAULT_PASSWORD_POLICY,
): void {
  if (typeof password !== "string") {
    throw new PasswordPolicyError(["Password must be a string"]);
  }

  const violations: string[] = [];

  if (password.includes("\0")) {
    violations.push("Password must not contain null bytes");
  }
  if (password.length < policy.minLength) {
    violations.push(`Password must be at least ${policy.minLength} characters long`);
  }
  if (password.length > policy.maxLength) {
    violations.push(`Password must be at most ${policy.maxLength} characters long`);
  }
  if (policy.requireLowercase && !/[a-z]/.test(password)) {
    violations.push("Password must contain at least one lowercase letter");
  }
  if (policy.requireUppercase && !/[A-Z]/.test(password)) {
    violations.push("Password must contain at least one uppercase letter");
  }
  if (policy.requireDigit && !/\d/.test(password)) {
    violations.push("Password must contain at least one digit");
  }
  if (policy.requireSymbol && !/[^A-Za-z0-9]/.test(password)) {
    violations.push("Password must contain at least one special character");
  }

  if (violations.length > 0) {
    throw new PasswordPolicyError(violations);
  }
}

export class PasswordService {
  private readonly argon2Options: Readonly<PasswordHashOptions>;
  private readonly policy: Readonly<PasswordPolicyConfig>;

  constructor(
    argon2Options: Partial<PasswordHashOptions> = {},
    policy: Partial<PasswordPolicyConfig> = {},
  ) {
    this.argon2Options = { ...DEFAULT_ARGON2_OPTIONS, ...argon2Options };
    this.policy = { ...DEFAULT_PASSWORD_POLICY, ...policy };
  }

  public validatePolicy(password: unknown): void {
    validatePasswordPolicy(password, this.policy);
  }

  public async hashPassword(password: string): Promise<string> {
    this.validatePolicy(password);
    return hash(password, {
      algorithm: ARGON2ID_ALGORITHM,
      version: ARGON2_VERSION_13,
      memoryCost: this.argon2Options.memoryCost,
      timeCost: this.argon2Options.timeCost,
      parallelism: this.argon2Options.parallelism,
      outputLen: this.argon2Options.outputLen,
    });
  }

  public async verifyPassword(storedHash: unknown, candidatePassword: unknown): Promise<boolean> {
    if (
      typeof storedHash !== "string" ||
      typeof candidatePassword !== "string" ||
      storedHash.length === 0 ||
      candidatePassword.length === 0 ||
      candidatePassword.length > this.policy.maxLength ||
      candidatePassword.includes("\0")
    ) {
      return false;
    }

    try {
      return await verify(storedHash, candidatePassword);
    } catch {
      // Fail closed on malformed or unsupported PHC hash strings without exposing internals.
      return false;
    }
  }

  public needsRehash(storedHash: string): boolean {
    try {
      const parsed = parseOptions(storedHash);
      return (
        parsed.algorithm !== ARGON2ID_ALGORITHM ||
        parsed.version !== ARGON2_VERSION_13 ||
        parsed.memoryCost !== this.argon2Options.memoryCost ||
        parsed.timeCost !== this.argon2Options.timeCost ||
        parsed.parallelism !== this.argon2Options.parallelism ||
        parsed.outputLen !== this.argon2Options.outputLen ||
        parsed.saltLen < 16
      );
    } catch {
      return true;
    }
  }
}
