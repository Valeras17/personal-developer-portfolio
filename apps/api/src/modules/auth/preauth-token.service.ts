import crypto from "node:crypto";
import { PREAUTH_TTL_MS } from "./cookies.js";

const HKDF_INFO = Buffer.from("portfolio:owner:preauth-challenge-hmac:v1", "utf8");
const TOKEN_VERSION = "p1";

export interface PreAuthChallengePayload {
  ownerUserId: string;
  exp: number;
  nonce: string;
}

/**
 * Short-lived HMAC-SHA256 signed pre-authentication token used strictly between
 * password verification (Step 1) and TOTP/recovery verification (Step 2).
 * Never creates a PostgreSQL session row and never grants access to protected routes.
 */
export class PreAuthTokenService {
  private readonly hmacKey: Buffer;
  private readonly ttlMs: number;

  constructor(sessionSecret: string, ttlMs: number = PREAUTH_TTL_MS) {
    if (typeof sessionSecret !== "string" || sessionSecret.trim().length < 32) {
      throw new Error("SESSION_SECRET must be at least 32 characters long.");
    }
    this.hmacKey = Buffer.from(
      crypto.hkdfSync(
        "sha256",
        Buffer.from(sessionSecret.trim(), "utf8"),
        Buffer.alloc(0),
        HKDF_INFO,
        32,
      ),
    );
    this.ttlMs = ttlMs;
  }

  public issue(ownerUserId: string, nowMs: number = Date.now()): string {
    const payload: PreAuthChallengePayload = {
      ownerUserId,
      exp: nowMs + this.ttlMs,
      nonce: crypto.randomBytes(16).toString("base64url"),
    };
    const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
    const sig = crypto
      .createHmac("sha256", this.hmacKey)
      .update(`${TOKEN_VERSION}.${body}`, "utf8")
      .digest("base64url");
    return `${TOKEN_VERSION}.${body}.${sig}`;
  }

  public verify(rawToken: unknown, nowMs: number = Date.now()): PreAuthChallengePayload | null {
    if (typeof rawToken !== "string" || rawToken.length === 0 || rawToken.length > 512) {
      return null;
    }

    const parts = rawToken.split(".");
    if (parts.length !== 3) {
      return null;
    }

    const [version, body, providedSig] = parts as [string, string, string];
    if (version !== TOKEN_VERSION || !body || !providedSig) {
      return null;
    }

    const expectedSig = crypto
      .createHmac("sha256", this.hmacKey)
      .update(`${version}.${body}`, "utf8")
      .digest();
    const providedBuf = Buffer.from(providedSig, "base64url");

    if (expectedSig.length !== providedBuf.length) {
      return null;
    }
    if (!crypto.timingSafeEqual(expectedSig, providedBuf)) {
      return null;
    }

    try {
      const parsed = JSON.parse(
        Buffer.from(body, "base64url").toString("utf8"),
      ) as Partial<PreAuthChallengePayload>;

      if (
        typeof parsed.ownerUserId !== "string" ||
        typeof parsed.exp !== "number" ||
        typeof parsed.nonce !== "string" ||
        parsed.exp <= nowMs
      ) {
        return null;
      }

      return {
        ownerUserId: parsed.ownerUserId,
        exp: parsed.exp,
        nonce: parsed.nonce,
      };
    } catch {
      return null;
    }
  }
}
