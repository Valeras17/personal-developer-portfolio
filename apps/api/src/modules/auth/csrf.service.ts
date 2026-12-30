import crypto from "node:crypto";

const HKDF_INFO = Buffer.from("portfolio:owner:csrf-token-hmac:v1", "utf8");
const HEX_TOKEN_REGEX = /^[0-9a-f]{64}$/;

/**
 * Session-bound CSRF token service.
 * Derives an HMAC-SHA256 token bound to `(sessionId, session.csrfSecret)` so
 * the session token itself is never exposed and tokens cannot be reused across sessions.
 */
export class CsrfService {
  private readonly hmacKey: Buffer;

  constructor(csrfSecret: string) {
    if (typeof csrfSecret !== "string" || csrfSecret.trim().length < 32) {
      throw new Error("CSRF_SECRET must be at least 32 characters long.");
    }
    this.hmacKey = Buffer.from(
      crypto.hkdfSync(
        "sha256",
        Buffer.from(csrfSecret.trim(), "utf8"),
        Buffer.alloc(0),
        HKDF_INFO,
        32,
      ),
    );
  }

  public generateToken(sessionId: string, sessionCsrfSecret: string): string {
    return crypto
      .createHmac("sha256", this.hmacKey)
      .update(`v1:${sessionId}:${sessionCsrfSecret}`, "utf8")
      .digest("hex");
  }

  public verifyToken(
    sessionId: string,
    sessionCsrfSecret: string,
    candidateToken: unknown,
  ): boolean {
    if (typeof candidateToken !== "string" || !HEX_TOKEN_REGEX.test(candidateToken)) {
      return false;
    }

    const expectedHex = this.generateToken(sessionId, sessionCsrfSecret);
    const actualBuf = Buffer.from(candidateToken, "hex");
    const expectedBuf = Buffer.from(expectedHex, "hex");

    if (actualBuf.length !== expectedBuf.length) {
      return false;
    }

    return crypto.timingSafeEqual(actualBuf, expectedBuf);
  }
}
