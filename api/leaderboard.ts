import { jsonResponse, withSecurity } from "../lib/security.js";
import { getRedisStore } from "../lib/store.js";

export const GET = withSecurity(
  {
    route: "leaderboard",
    method: "GET",
    rateLimitPerMin: 60,
    requireEventOpen: false,
  },
  async ({ cfg }) => {
    const store = getRedisStore(cfg.upstashRedisRestUrl, cfg.upstashRedisRestToken);
    const entries = await store.top(10);
    return jsonResponse({ entries });
  }
);
