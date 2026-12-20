import type { Redis } from "@upstash/redis";
import { describe, expect, it, vi } from "vitest";
import { checkRateLimit } from "../lib/ratelimit.js";
import { RATE_LIMIT_WINDOW_SEC } from "../shared/constants.js";

function createMockRedis() {
  const counts = new Map<string, number>();
  const incr = vi.fn(async (key: string) => {
    const next = (counts.get(key) ?? 0) + 1;
    counts.set(key, next);
    return next;
  });
  const expire = vi.fn(async (_key: string, _seconds: number) => 1);

  return {
    redis: { incr, expire } as unknown as Redis,
    incr,
    expire,
  };
}

describe("checkRateLimit", () => {
  it("allows up to limit requests and rejects limit + 1", async () => {
    const { redis } = createMockRedis();
    const limit = 3;
    const nowMs = 1_797_750_000_000;

    for (let i = 1; i <= limit; i++) {
      const res = await checkRateLimit(redis, "check", "iphash-1", limit, nowMs);
      expect(res).toEqual({ allowed: true, count: i, limit });
    }

    const rejected = await checkRateLimit(redis, "check", "iphash-1", limit, nowMs);
    expect(rejected).toEqual({ allowed: false, count: limit + 1, limit });
  });

  it("calls EXPIRE only when count === 1", async () => {
    const { redis, expire } = createMockRedis();
    const nowMs = 1_797_750_000_000;

    await checkRateLimit(redis, "submit", "iphash-2", 5, nowMs);
    expect(expire).toHaveBeenCalledTimes(1);
    expect(expire).toHaveBeenCalledWith(
      `rl:submit:iphash-2:${Math.floor(nowMs / (RATE_LIMIT_WINDOW_SEC * 1000))}`,
      RATE_LIMIT_WINDOW_SEC
    );

    await checkRateLimit(redis, "submit", "iphash-2", 5, nowMs + 1_000);
    await checkRateLimit(redis, "submit", "iphash-2", 5, nowMs + 2_000);
    expect(expire).toHaveBeenCalledTimes(1);
  });

  it("isolates buckets across routes, ipHashes, and time windows", async () => {
    const { redis, expire } = createMockRedis();
    const limit = 2;
    const windowMs = RATE_LIMIT_WINDOW_SEC * 1000;
    const t0 = Math.floor(1_797_750_000_000 / windowMs) * windowMs;

    expect((await checkRateLimit(redis, "check", "ip-a", limit, t0)).count).toBe(1);
    expect((await checkRateLimit(redis, "check", "ip-a", limit, t0 + 5_000)).count).toBe(2);
    expect((await checkRateLimit(redis, "check", "ip-a", limit, t0 + 10_000)).allowed).toBe(false);

    // Different route in same window
    const otherRoute = await checkRateLimit(redis, "submit", "ip-a", limit, t0);
    expect(otherRoute).toEqual({ allowed: true, count: 1, limit });

    // Different ipHash in same window
    const otherIp = await checkRateLimit(redis, "check", "ip-b", limit, t0);
    expect(otherIp).toEqual({ allowed: true, count: 1, limit });

    // Next time window bucket resets count and sets expire again
    const nextWindow = await checkRateLimit(redis, "check", "ip-a", limit, t0 + windowMs);
    expect(nextWindow).toEqual({ allowed: true, count: 1, limit });
    expect(expire).toHaveBeenCalledTimes(4);
  });
});
