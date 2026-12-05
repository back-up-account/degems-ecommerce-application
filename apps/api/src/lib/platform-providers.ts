import { createHash } from 'node:crypto';

export interface CacheProvider {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds: number): Promise<void>;
  delete(key: string): Promise<void>;
}

export interface RateLimitProvider {
  consume(key: string, limit: number, windowMs: number, now?: number): Promise<{
    allowed: boolean;
    remaining: number;
    resetAt: number;
  }>;
}

export class InMemoryCacheProvider implements CacheProvider {
  private readonly entries = new Map<string, { value: string; expiresAt: number }>();

  async get(key: string) {
    const entry = this.entries.get(key);
    if (!entry || entry.expiresAt <= Date.now()) {
      this.entries.delete(key);
      return null;
    }
    return entry.value;
  }

  async set(key: string, value: string, ttlSeconds: number) {
    if (!Number.isSafeInteger(ttlSeconds) || ttlSeconds <= 0) throw new RangeError('Cache TTL must be positive.');
    this.entries.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
  }

  async delete(key: string) {
    this.entries.delete(key);
  }
}

export class InMemoryRateLimitProvider implements RateLimitProvider {
  private readonly windows = new Map<string, { count: number; resetAt: number }>();
  private lastCleanupAt = Number.NEGATIVE_INFINITY;

  async consume(key: string, limit: number, windowMs: number, now = Date.now()) {
    if (!Number.isSafeInteger(limit) || limit < 1 || !Number.isSafeInteger(windowMs) || windowMs < 1) {
      throw new RangeError('Rate limit and window must be positive whole numbers.');
    }
    if (this.windows.size >= 10_000 && now - this.lastCleanupAt >= 60_000) {
      for (const [windowKey, entry] of this.windows) {
        if (entry.resetAt <= now) this.windows.delete(windowKey);
      }
      this.lastCleanupAt = now;
    }
    const current = this.windows.get(key);
    const window = !current || current.resetAt <= now
      ? { count: 0, resetAt: now + windowMs }
      : current;
    window.count += 1;
    this.windows.set(key, window);
    return {
      allowed: window.count <= limit,
      remaining: Math.max(0, limit - window.count),
      resetAt: window.resetAt,
    };
  }
}

export const cacheProvider: CacheProvider = new InMemoryCacheProvider();
export const rateLimitProvider: RateLimitProvider = new InMemoryRateLimitProvider();

export async function consumePublicRateLimit(
  request: Request,
  scope: string,
  limit: number,
  windowMs: number,
) {
  const remoteAddress = request.headers.get('x-real-ip')?.trim() || 'unknown';
  const addressHash = createHash('sha256').update(remoteAddress).digest('hex');
  return rateLimitProvider.consume(`public:${scope}:${addressHash}`, limit, windowMs);
}
