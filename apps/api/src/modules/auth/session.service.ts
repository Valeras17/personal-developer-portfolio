import crypto from "node:crypto";
import { and, eq, gt, isNull, lt } from "drizzle-orm";
import type { AppDatabase } from "../../db/client.js";
import { ownerUsers, sessions } from "../../db/schema.js";

const SESSION_TOKEN_BYTES = 32; // 256 bits of CSPRNG entropy
const CSRF_SECRET_BYTES = 32;
const LAST_SEEN_THROTTLE_MS = 5 * 60 * 1000; // Update last_seen_at at most every 5 minutes
const HKDF_INFO = Buffer.from("portfolio:owner:session-token-hmac:v1", "utf8");

export interface SessionClientMetadata {
  ipAddress?: string | null;
  userAgent?: string | null;
}

export interface CreatedSession {
  /** Raw high-entropy session token — set ONLY in HttpOnly cookie, never stored or logged. */
  rawToken: string;
  sessionId: string;
  csrfSecret: string;
  expiresAt: Date;
}

export interface ValidatedSessionContext {
  session: {
    id: string;
    ownerUserId: string;
    csrfSecret: string;
    expiresAt: Date;
    lastSeenAt: Date;
  };
  owner: {
    id: string;
    username: string;
    email: string;
  };
}

export interface SessionServiceOptions {
  sessionSecret: string;
  ttlHours: number;
  lastSeenThrottleMs?: number;
}

function deriveSessionHmacKey(secret: string): Buffer {
  if (typeof secret !== "string" || secret.trim().length < 32) {
    throw new Error("SESSION_SECRET must be at least 32 characters long.");
  }
  return Buffer.from(
    crypto.hkdfSync("sha256", Buffer.from(secret.trim(), "utf8"), Buffer.alloc(0), HKDF_INFO, 32),
  );
}

/**
 * Authoritative PostgreSQL-backed session store.
 * Stores only HMAC-SHA256 hashes of 256-bit random session tokens and enforces
 * `two_factor_verified = true`, expiration, and explicit revocation.
 */
export class SessionService {
  private readonly db: AppDatabase;
  private readonly hmacKey: Buffer;
  private readonly ttlMs: number;
  private readonly lastSeenThrottleMs: number;

  constructor(db: AppDatabase, options: SessionServiceOptions) {
    this.db = db;
    this.hmacKey = deriveSessionHmacKey(options.sessionSecret);
    this.ttlMs = options.ttlHours * 60 * 60 * 1000;
    this.lastSeenThrottleMs = options.lastSeenThrottleMs ?? LAST_SEEN_THROTTLE_MS;
  }

  public hashToken(rawToken: string): string {
    return crypto.createHmac("sha256", this.hmacKey).update(rawToken, "utf8").digest("hex");
  }

  /**
   * Creates a fully authenticated PostgreSQL session (`two_factor_verified = true`)
   * and updates `owner_users.last_login_at` atomically.
   */
  public async createVerifiedSession(
    ownerUserId: string,
    meta: SessionClientMetadata = {},
  ): Promise<CreatedSession> {
    const rawToken = crypto.randomBytes(SESSION_TOKEN_BYTES).toString("base64url");
    const tokenHash = this.hashToken(rawToken);
    const csrfSecret = crypto.randomBytes(CSRF_SECRET_BYTES).toString("hex");
    const now = new Date();
    const expiresAt = new Date(now.getTime() + this.ttlMs);

    const ipAddress = meta.ipAddress ? meta.ipAddress.slice(0, 64) : null;
    const userAgent = meta.userAgent ? meta.userAgent.slice(0, 512) : null;

    const inserted = await this.db.transaction(async (tx) => {
      const [session] = await tx
        .insert(sessions)
        .values({
          ownerUserId,
          tokenHash,
          csrfSecret,
          twoFactorVerified: true,
          ipAddress,
          userAgent,
          expiresAt,
          lastSeenAt: now,
          createdAt: now,
        })
        .returning({
          id: sessions.id,
          csrfSecret: sessions.csrfSecret,
          expiresAt: sessions.expiresAt,
        });

      if (!session) {
        throw new Error("Failed to create authenticated session.");
      }

      await tx
        .update(ownerUsers)
        .set({ lastLoginAt: now, updatedAt: now })
        .where(eq(ownerUsers.id, ownerUserId));

      return session;
    });

    return {
      rawToken,
      sessionId: inserted.id,
      csrfSecret: inserted.csrfSecret,
      expiresAt: inserted.expiresAt,
    };
  }

  public async validateSessionToken(rawToken: unknown): Promise<ValidatedSessionContext | null> {
    if (typeof rawToken !== "string" || rawToken.length < 32 || rawToken.length > 256) {
      return null;
    }

    const tokenHash = this.hashToken(rawToken);
    const now = new Date();

    const rows = await this.db
      .select({
        sessionId: sessions.id,
        ownerUserId: sessions.ownerUserId,
        csrfSecret: sessions.csrfSecret,
        expiresAt: sessions.expiresAt,
        lastSeenAt: sessions.lastSeenAt,
        ownerId: ownerUsers.id,
        username: ownerUsers.username,
        email: ownerUsers.email,
      })
      .from(sessions)
      .innerJoin(ownerUsers, eq(sessions.ownerUserId, ownerUsers.id))
      .where(
        and(
          eq(sessions.tokenHash, tokenHash),
          eq(sessions.twoFactorVerified, true),
          isNull(sessions.revokedAt),
          gt(sessions.expiresAt, now),
        ),
      )
      .limit(1);

    const row = rows[0];
    if (!row) {
      return null;
    }

    // Throttle last_seen_at writes to avoid a DB write on every single read request.
    if (now.getTime() - row.lastSeenAt.getTime() >= this.lastSeenThrottleMs) {
      await this.db.update(sessions).set({ lastSeenAt: now }).where(eq(sessions.id, row.sessionId));
    }

    return {
      session: {
        id: row.sessionId,
        ownerUserId: row.ownerUserId,
        csrfSecret: row.csrfSecret,
        expiresAt: row.expiresAt,
        lastSeenAt: row.lastSeenAt,
      },
      owner: {
        id: row.ownerId,
        username: row.username,
        email: row.email,
      },
    };
  }

  public async revokeSessionById(sessionId: string): Promise<boolean> {
    const updated = await this.db
      .update(sessions)
      .set({ revokedAt: new Date() })
      .where(and(eq(sessions.id, sessionId), isNull(sessions.revokedAt)))
      .returning({ id: sessions.id });
    return updated.length > 0;
  }

  public async revokeAllOwnerSessions(ownerUserId: string): Promise<number> {
    const updated = await this.db
      .update(sessions)
      .set({ revokedAt: new Date() })
      .where(and(eq(sessions.ownerUserId, ownerUserId), isNull(sessions.revokedAt)))
      .returning({ id: sessions.id });
    return updated.length;
  }

  public async purgeExpiredSessions(referenceDate: Date = new Date()): Promise<number> {
    const deleted = await this.db
      .delete(sessions)
      .where(lt(sessions.expiresAt, referenceDate))
      .returning({ id: sessions.id });
    return deleted.length;
  }
}
