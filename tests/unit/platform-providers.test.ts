import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  consumePublicRateLimit,
  InMemoryCacheProvider,
  InMemoryRateLimitProvider,
} from '@api/lib/platform-providers';

afterEach(() => vi.useRealTimers());

describe('platform provider abstractions', () => {
  it('expires cache values and supports explicit invalidation', async () => {
    vi.useFakeTimers();
    const cache = new InMemoryCacheProvider();
    await cache.set('product:one', 'value', 1);
    expect(await cache.get('product:one')).toBe('value');
    vi.advanceTimersByTime(1000);
    expect(await cache.get('product:one')).toBeNull();
    await cache.set('product:two', 'value', 30);
    expect(await cache.get('product:two')).toBe('value');
    await cache.delete('product:two');
    expect(await cache.get('product:two')).toBeNull();
  });

  it('enforces a fixed-window rate limit and resets at the window boundary', async () => {
    const limiter = new InMemoryRateLimitProvider();
    expect(await limiter.consume('account:ip', 2, 1000, 10)).toMatchObject({ allowed: true, remaining: 1, resetAt: 1010 });
    expect(await limiter.consume('account:ip', 2, 1000, 11)).toMatchObject({ allowed: true, remaining: 0 });
    expect(await limiter.consume('account:ip', 2, 1000, 12)).toMatchObject({ allowed: false, remaining: 0 });
    expect(await limiter.consume('account:ip', 2, 1000, 1010)).toMatchObject({ allowed: true, remaining: 1, resetAt: 2010 });
  });

  it('removes expired buckets when the in-memory limiter reaches its cleanup threshold', async () => {
    const limiter = new InMemoryRateLimitProvider();
    for (let index = 0; index < 10_000; index += 1) {
      await limiter.consume(`expired:${index}`, 1, 1000, 0);
    }

    expect(await limiter.consume('new-client', 1, 1000, 1000)).toMatchObject({
      allowed: true,
      remaining: 0,
      resetAt: 2000,
    });
    expect(await limiter.consume('new-client', 1, 1000, 1001)).toMatchObject({
      allowed: false,
      remaining: 0,
    });
  });

  it('uses the trusted proxy address rather than a client-supplied forwarded-for value', async () => {
    const request = (forwardedFor: string) => new Request('https://api.example.test', {
      headers: { 'x-real-ip': '192.0.2.10', 'x-forwarded-for': forwardedFor },
    });
    const scope = `tracking-ip-test-${Date.now()}`;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      expect(await consumePublicRateLimit(request(`198.51.100.${attempt}`), scope, 2, 60_000))
        .toMatchObject({ allowed: true });
    }
    expect(await consumePublicRateLimit(request('203.0.113.1'), scope, 2, 60_000))
      .toMatchObject({ allowed: false });
  });
});
