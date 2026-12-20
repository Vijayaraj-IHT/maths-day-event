import type { Redis } from "@upstash/redis";
import { RATE_LIMIT_WINDOW_SEC } from "../shared/constants.js";

export interface RateLimitResult {
  allowed: boolean;
  count: number;
  limit: number;
}

export async function checkRateLimit(
  redis: Redis,
  route: string,
  ipHash: string,
  limit: number,
  nowMs = Date.now()
): Promise<RateLimitResult> {
  const windowBucket = Math.floor(nowMs / (RATE_LIMIT_WINDOW_SEC * 1000));
  const key = `rl:${route}:${ipHash}:${windowBucket}`;
  const count = await redis.incr(key);
  if (count === 1) {
    await redis.expire(key, RATE_LIMIT_WINDOW_SEC);
  }
  return {
    allowed: count <= limit,
    count,
    limit,
  };
}
