export interface ContactRateLimiterOptions {
  /** Fixed tracking window in milliseconds. */
  windowMs: number;
  /** Maximum submissions permitted per client IP within `windowMs`. */
  maxSubmissionsPerIp: number;
  /** Hard maximum tracked IP entries to strictly bound RAM. */
  maxEntries: number;
  /** Optional periodic expired-entry sweep interval (0 disables timer). */
  cleanupIntervalMs?: number;
  /** Optional deterministic clock override for unit tests. */
  now?: () => number;
}

interface IpWindowBucket {
  count: number;
  expiresAtMs: number;
}

export interface ContactRateLimitDecision {
  allowed: boolean;
  retryAfterSeconds: number;
}

/**
 * Collision-free, non-evicting, memory-bounded per-IP fixed-window rate limiter
 * protecting `POST /api/contact` against automated spam floods without external Redis.
 *
 * Unexpired IP counters are NEVER evicted early (avoiding LRU reset bypasses);
 * if `maxEntries` saturates with unexpired entries, new keys fail closed (`429`)
 * until oldest head entries expire (`O(1)` amortized pruning).
 */
export class ContactRateLimiter {
  private readonly buckets = new Map<string, IpWindowBucket>();
  private readonly windowMs: number;
  private readonly maxSubmissionsPerIp: number;
  private readonly maxEntries: number;
  private readonly now: () => number;
  private cleanupTimer: ReturnType<typeof setInterval> | null = null;

  constructor(options: ContactRateLimiterOptions) {
    if (!Number.isInteger(options.windowMs) || options.windowMs < 1000) {
      throw new Error("windowMs must be an integer >= 1000");
    }
    if (!Number.isInteger(options.maxSubmissionsPerIp) || options.maxSubmissionsPerIp < 1) {
      throw new Error("maxSubmissionsPerIp must be an integer >= 1");
    }
    if (!Number.isInteger(options.maxEntries) || options.maxEntries < 1) {
      throw new Error("maxEntries must be an integer >= 1");
    }

    this.windowMs = options.windowMs;
    this.maxSubmissionsPerIp = options.maxSubmissionsPerIp;
    this.maxEntries = options.maxEntries;
    this.now = options.now ?? (() => Date.now());

    const intervalMs = options.cleanupIntervalMs ?? Math.min(options.windowMs, 60_000);
    if (intervalMs > 0) {
      this.cleanupTimer = setInterval(() => {
        this.pruneExpired();
      }, intervalMs);
      this.cleanupTimer.unref();
    }
  }

  private normalizeIp(clientIp: string | undefined): string {
    const trimmed = (clientIp ?? "").trim();
    return trimmed.length > 0 ? trimmed.slice(0, 128) : "unknown";
  }

  private pruneExpiredFromHead(currentMs: number): void {
    for (const [key, bucket] of this.buckets) {
      if (bucket.expiresAtMs <= currentMs) {
        this.buckets.delete(key);
      } else {
        break;
      }
    }
  }

  public consume(clientIp: string | undefined): ContactRateLimitDecision {
    const currentMs = this.now();
    const key = this.normalizeIp(clientIp);
    const existing = this.buckets.get(key);

    if (existing) {
      if (existing.expiresAtMs <= currentMs) {
        this.buckets.delete(key);
      } else {
        if (existing.count >= this.maxSubmissionsPerIp) {
          return {
            allowed: false,
            retryAfterSeconds: Math.max(1, Math.ceil((existing.expiresAtMs - currentMs) / 1000)),
          };
        }
        existing.count += 1;
        return { allowed: true, retryAfterSeconds: 0 };
      }
    }

    if (this.buckets.size >= this.maxEntries) {
      this.pruneExpiredFromHead(currentMs);
      if (this.buckets.size >= this.maxEntries) {
        const oldest = this.buckets.values().next().value;
        const retryAfter = oldest
          ? Math.max(1, Math.ceil((oldest.expiresAtMs - currentMs) / 1000))
          : Math.max(1, Math.ceil(this.windowMs / 1000));
        return { allowed: false, retryAfterSeconds: retryAfter };
      }
    }

    this.buckets.set(key, {
      count: 1,
      expiresAtMs: currentMs + this.windowMs,
    });
    return { allowed: true, retryAfterSeconds: 0 };
  }

  public pruneExpired(): void {
    this.pruneExpiredFromHead(this.now());
  }

  public size(): number {
    return this.buckets.size;
  }

  public dispose(): void {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }
  }
}
