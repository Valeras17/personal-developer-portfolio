import { normalizeEmail } from "./types.js";

export interface LoginRateLimiterOptions {
  /** Tracking window and lockout duration in milliseconds. */
  windowMs: number;
  /** Maximum consecutive failed attempts allowed per client IP within the window. */
  maxIpFailures: number;
  /** Maximum consecutive failed attempts allowed per normalized account identity within the window. */
  maxAccountFailures: number;
  /** Hard maximum entries stored per tier map to bound memory strictly. */
  maxEntries: number;
  /** Maximum concurrent in-flight password verifications across the process (protects libuv & RAM). */
  maxConcurrentVerifications?: number;
  /** Optional periodic background sweep interval (0 disables background timer). */
  cleanupIntervalMs?: number;
  /** Optional injectable clock for deterministic unit tests. */
  now?: () => number;
}

interface CounterBucket {
  failures: number;
  inFlight: number;
  expiresAtMs: number;
}

export interface RateLimitDecision {
  allowed: boolean;
  retryAfterSeconds: number;
}

export interface AcquiredLoginAttempt {
  allowed: true;
  /** Records a 401 authentication failure and releases the in-flight reservation. */
  commitFailure: () => void;
  /** Resets ONLY the authenticated account's failure counter (preserving aggregate IP count). */
  commitSuccess: () => void;
  /** Releases the in-flight reservation without counting a failure (e.g. on 5xx DB error). */
  abort: () => void;
}

export type AcquireAttemptResult =
  | AcquiredLoginAttempt
  | { allowed: false; retryAfterSeconds: number };

/**
 * Two-tier, collision-free, strictly memory-bounded counter store:
 * - `probes` holds single-failure (`failures === 1`, `inFlight === 0`) entries. When full under
 *   a 1-hit fake-email/IP flood, only the oldest 1-hit probe is dropped (FIFO), preventing
 *   arbitrary fake probes from causing a global lockout against the legitimate OWNER.
 * - `protectedBuckets` holds active/escalated entries (`failures >= 2` or `inFlight > 0`).
 *   Unexpired entries in `protectedBuckets` are NEVER evicted or reset — if saturated, excess
 *   new keys fail closed (`429`) until head entries expire (`O(1)` amortized head pruning).
 */
class TwoTierBoundedCounterStore {
  private readonly probes = new Map<string, CounterBucket>();
  private readonly protectedBuckets = new Map<string, CounterBucket>();
  private readonly windowMs: number;
  private readonly maxFailures: number;
  private readonly maxEntries: number;

  constructor(windowMs: number, maxFailures: number, maxEntries: number) {
    this.windowMs = windowMs;
    this.maxFailures = maxFailures;
    this.maxEntries = maxEntries;
  }

  private pruneExpiredFromHead(map: Map<string, CounterBucket>, currentMs: number): void {
    // Insertion-ordered Map with fixed windowMs keeps oldest expiring buckets at the head.
    for (const [key, bucket] of map) {
      if (bucket.expiresAtMs <= currentMs && bucket.inFlight === 0) {
        map.delete(key);
      } else {
        break;
      }
    }
  }

  private getHeadRetryAfterSeconds(map: Map<string, CounterBucket>, currentMs: number): number {
    for (const bucket of map.values()) {
      if (bucket.expiresAtMs > currentMs) {
        return Math.max(1, Math.ceil((bucket.expiresAtMs - currentMs) / 1000));
      }
    }
    return Math.max(1, Math.ceil(this.windowMs / 1000));
  }

  private getActiveBucket(key: string, currentMs: number): {
    tier: "protected" | "probe";
    bucket: CounterBucket;
  } | null {
    const protectedBucket = this.protectedBuckets.get(key);
    if (protectedBucket) {
      if (protectedBucket.expiresAtMs <= currentMs && protectedBucket.inFlight === 0) {
        this.protectedBuckets.delete(key);
      } else {
        return { tier: "protected", bucket: protectedBucket };
      }
    }

    const probeBucket = this.probes.get(key);
    if (probeBucket) {
      if (probeBucket.expiresAtMs <= currentMs && probeBucket.inFlight === 0) {
        this.probes.delete(key);
      } else {
        return { tier: "probe", bucket: probeBucket };
      }
    }

    return null;
  }

  public checkAdmission(key: string, currentMs: number): RateLimitDecision {
    const existing = this.getActiveBucket(key, currentMs);
    if (existing) {
      if (existing.bucket.failures + existing.bucket.inFlight >= this.maxFailures) {
        return {
          allowed: false,
          retryAfterSeconds: Math.max(
            1,
            Math.ceil((existing.bucket.expiresAtMs - currentMs) / 1000)
          ),
        };
      }
      // If a probe is about to become active (`inFlight > 0`), ensure protected tier has room.
      if (existing.tier === "probe" && this.protectedBuckets.size >= this.maxEntries) {
        this.pruneExpiredFromHead(this.protectedBuckets, currentMs);
        if (this.protectedBuckets.size >= this.maxEntries) {
          return {
            allowed: false,
            retryAfterSeconds: this.getHeadRetryAfterSeconds(this.protectedBuckets, currentMs),
          };
        }
      }
      return { allowed: true, retryAfterSeconds: 0 };
    }

    // New key needs an in-flight slot in `protectedBuckets`; purge expired head entries first.
    if (this.protectedBuckets.size >= this.maxEntries) {
      this.pruneExpiredFromHead(this.protectedBuckets, currentMs);
      if (this.protectedBuckets.size >= this.maxEntries) {
        return {
          allowed: false,
          retryAfterSeconds: this.getHeadRetryAfterSeconds(this.protectedBuckets, currentMs),
        };
      }
    }

    return { allowed: true, retryAfterSeconds: 0 };
  }

  public reserveInFlight(key: string, currentMs: number): void {
    const existing = this.getActiveBucket(key, currentMs);
    if (existing) {
      if (existing.tier === "probe") {
        this.probes.delete(key);
        existing.bucket.inFlight += 1;
        this.protectedBuckets.set(key, existing.bucket);
      } else {
        existing.bucket.inFlight += 1;
      }
      return;
    }

    this.protectedBuckets.set(key, {
      failures: 0,
      inFlight: 1,
      expiresAtMs: currentMs + this.windowMs,
    });
  }

  public finishFailure(key: string, currentMs: number): void {
    const existing = this.protectedBuckets.get(key);
    if (!existing) {
      this.recordFailureDirect(key, currentMs);
      return;
    }

    existing.inFlight = Math.max(0, existing.inFlight - 1);
    existing.failures += 1;
    if (existing.expiresAtMs <= currentMs) {
      existing.expiresAtMs = currentMs + this.windowMs;
    }

    // Demote completed 1-hit failures into the probe tier so 1-hit floods never saturate protectedBuckets.
    if (existing.inFlight === 0 && existing.failures === 1) {
      this.protectedBuckets.delete(key);
      this.insertProbe(key, existing, currentMs);
    }
  }

  public finishReleaseWithoutFailure(key: string, currentMs: number): void {
    const existing = this.protectedBuckets.get(key);
    if (!existing) {
      return;
    }

    existing.inFlight = Math.max(0, existing.inFlight - 1);
    if (existing.inFlight === 0) {
      if (existing.failures === 0 || existing.expiresAtMs <= currentMs) {
        this.protectedBuckets.delete(key);
      } else if (existing.failures === 1) {
        this.protectedBuckets.delete(key);
        this.insertProbe(key, existing, currentMs);
      }
    }
  }

  public recordFailureDirect(key: string, currentMs: number): void {
    const existing = this.getActiveBucket(key, currentMs);
    if (existing) {
      existing.bucket.failures += 1;
      if (existing.tier === "probe" && existing.bucket.failures >= 2) {
        this.probes.delete(key);
        if (this.protectedBuckets.size >= this.maxEntries) {
          this.pruneExpiredFromHead(this.protectedBuckets, currentMs);
        }
        if (this.protectedBuckets.size < this.maxEntries) {
          this.protectedBuckets.set(key, existing.bucket);
        }
      }
      return;
    }

    this.insertProbe(
      key,
      { failures: 1, inFlight: 0, expiresAtMs: currentMs + this.windowMs },
      currentMs
    );
  }

  private insertProbe(key: string, bucket: CounterBucket, currentMs: number): void {
    if (this.probes.size >= this.maxEntries) {
      this.pruneExpiredFromHead(this.probes, currentMs);
      if (this.probes.size >= this.maxEntries) {
        // Evict ONLY the oldest single-hit probe; protected multi-failure counters remain untouched.
        const oldestKey = this.probes.keys().next().value;
        if (oldestKey !== undefined) {
          this.probes.delete(oldestKey);
        }
      }
    }
    this.probes.set(key, bucket);
  }

  public clearKey(key: string): void {
    this.probes.delete(key);
    const existing = this.protectedBuckets.get(key);
    if (!existing) return;
    if (existing.inFlight <= 1) {
      this.protectedBuckets.delete(key);
    } else {
      existing.inFlight -= 1;
      existing.failures = 0;
    }
  }

  public pruneAllExpired(currentMs: number): void {
    this.pruneExpiredFromHead(this.probes, currentMs);
    this.pruneExpiredFromHead(this.protectedBuckets, currentMs);
  }

  public size(): number {
    return this.probes.size + this.protectedBuckets.size;
  }

  public protectedSize(): number {
    return this.protectedBuckets.size;
  }
}

/**
 * Collision-safe, strictly memory-bounded, TOCTOU-free login rate limiter designed for
 * the single-process Node.js modular monolith.
 *
 * Security invariants:
 * - Atomic synchronous `acquireAttempt()` reserves an in-flight slot before `await`ing Argon2id/DB,
 *   preventing concurrent login bursts from bypassing rate limits or exhausting libuv workers.
 * - Separate exact-key stores for client IP and normalized account identity (zero key collisions).
 * - Two-tier bounded storage prevents 1-hit fake-email floods from locking out the legitimate OWNER
 *   while NEVER evicting active multi-failure/locked counters.
 * - Successful login resets ONLY the authenticated account's counter (never erasing aggregate IP
 *   failures accumulated against other accounts).
 */
export class LoginRateLimiter {
  private readonly ipStore: TwoTierBoundedCounterStore;
  private readonly accountStore: TwoTierBoundedCounterStore;
  private readonly maxConcurrentVerifications: number;
  private readonly now: () => number;
  private globalInFlight = 0;
  private cleanupTimer: ReturnType<typeof setInterval> | null = null;

  constructor(options: LoginRateLimiterOptions) {
    if (!Number.isInteger(options.windowMs) || options.windowMs < 1000) {
      throw new Error("windowMs must be an integer >= 1000");
    }
    if (!Number.isInteger(options.maxIpFailures) || options.maxIpFailures < 1) {
      throw new Error("maxIpFailures must be an integer >= 1");
    }
    if (!Number.isInteger(options.maxAccountFailures) || options.maxAccountFailures < 1) {
      throw new Error("maxAccountFailures must be an integer >= 1");
    }
    if (!Number.isInteger(options.maxEntries) || options.maxEntries < 1) {
      throw new Error("maxEntries must be an integer >= 1");
    }

    const maxConcurrent = options.maxConcurrentVerifications ?? 4;
    if (!Number.isInteger(maxConcurrent) || maxConcurrent < 1) {
      throw new Error("maxConcurrentVerifications must be an integer >= 1");
    }

    this.ipStore = new TwoTierBoundedCounterStore(
      options.windowMs,
      options.maxIpFailures,
      options.maxEntries
    );
    this.accountStore = new TwoTierBoundedCounterStore(
      options.windowMs,
      options.maxAccountFailures,
      options.maxEntries
    );
    this.maxConcurrentVerifications = maxConcurrent;
    this.now = options.now ?? (() => Date.now());

    const intervalMs = options.cleanupIntervalMs ?? Math.min(options.windowMs, 60_000);
    if (intervalMs > 0) {
      this.cleanupTimer = setInterval(() => {
        this.pruneExpired();
      }, intervalMs);
      this.cleanupTimer.unref();
    }
  }

  private normalizeIp(clientIp: string): string {
    const trimmed = clientIp.trim();
    return trimmed.length > 0 ? trimmed.slice(0, 128) : "unknown";
  }

  /**
   * Read-only admission check (useful for diagnostics/tests).
   * Production login endpoints MUST use `acquireAttempt()` to avoid concurrent TOCTOU bursts.
   */
  public check(clientIp: string, accountIdentity: string): RateLimitDecision {
    if (this.globalInFlight >= this.maxConcurrentVerifications) {
      return { allowed: false, retryAfterSeconds: 1 };
    }

    const currentMs = this.now();
    const ipKey = this.normalizeIp(clientIp);
    const accountKey = normalizeEmail(accountIdentity);

    const ipDecision = this.ipStore.checkAdmission(ipKey, currentMs);
    const accountDecision = this.accountStore.checkAdmission(accountKey, currentMs);

    if (!ipDecision.allowed || !accountDecision.allowed) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(
          ipDecision.retryAfterSeconds,
          accountDecision.retryAfterSeconds,
          1
        ),
      };
    }

    return { allowed: true, retryAfterSeconds: 0 };
  }

  /**
   * Atomically checks IP, account, and global concurrency limits and reserves an in-flight slot
   * synchronously before any asynchronous DB or Argon2id work begins.
   */
  public acquireAttempt(clientIp: string, accountIdentity: string): AcquireAttemptResult {
    const decision = this.check(clientIp, accountIdentity);
    if (!decision.allowed) {
      return {
        allowed: false,
        retryAfterSeconds: decision.retryAfterSeconds,
      };
    }

    const currentMs = this.now();
    const ipKey = this.normalizeIp(clientIp);
    const accountKey = normalizeEmail(accountIdentity);

    this.globalInFlight += 1;
    this.ipStore.reserveInFlight(ipKey, currentMs);
    this.accountStore.reserveInFlight(accountKey, currentMs);

    let settled = false;

    return {
      allowed: true,
      commitFailure: () => {
        if (settled) return;
        settled = true;
        const doneMs = this.now();
        this.globalInFlight = Math.max(0, this.globalInFlight - 1);
        this.ipStore.finishFailure(ipKey, doneMs);
        this.accountStore.finishFailure(accountKey, doneMs);
      },
      commitSuccess: () => {
        if (settled) return;
        settled = true;
        const doneMs = this.now();
        this.globalInFlight = Math.max(0, this.globalInFlight - 1);
        // Release IP in-flight slot WITHOUT wiping aggregate IP failures accumulated against other accounts.
        this.ipStore.finishReleaseWithoutFailure(ipKey, doneMs);
        // Clear ONLY the authenticated account's failure bucket.
        this.accountStore.clearKey(accountKey);
      },
      abort: () => {
        if (settled) return;
        settled = true;
        const doneMs = this.now();
        this.globalInFlight = Math.max(0, this.globalInFlight - 1);
        this.ipStore.finishReleaseWithoutFailure(ipKey, doneMs);
        this.accountStore.finishReleaseWithoutFailure(accountKey, doneMs);
      },
    };
  }

  /**
   * Direct failure recording helper for unit testing counter transitions.
   */
  public recordFailure(clientIp: string, accountIdentity: string): void {
    const currentMs = this.now();
    this.ipStore.recordFailureDirect(this.normalizeIp(clientIp), currentMs);
    this.accountStore.recordFailureDirect(normalizeEmail(accountIdentity), currentMs);
  }

  /**
   * Resets failure counters ONLY for the authenticated account identity.
   */
  public recordSuccess(_clientIp: string, accountIdentity: string): void {
    this.accountStore.clearKey(normalizeEmail(accountIdentity));
  }

  public pruneExpired(): void {
    const currentMs = this.now();
    this.ipStore.pruneAllExpired(currentMs);
    this.accountStore.pruneAllExpired(currentMs);
  }

  public getStats(): {
    ipEntries: number;
    accountEntries: number;
    protectedIpEntries: number;
    protectedAccountEntries: number;
    globalInFlight: number;
  } {
    return {
      ipEntries: this.ipStore.size(),
      accountEntries: this.accountStore.size(),
      protectedIpEntries: this.ipStore.protectedSize(),
      protectedAccountEntries: this.accountStore.protectedSize(),
      globalInFlight: this.globalInFlight,
    };
  }

  public dispose(): void {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }
  }
}
