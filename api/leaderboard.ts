import { errorResponse, jsonResponse, withSecurity } from "../lib/security.js";
import { getRedisStore } from "../lib/store.js";

function timingSafeEqualStr(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export const GET = withSecurity(
  {
    route: "leaderboard",
    method: "GET",
    rateLimitPerMin: 60,
    requireEventOpen: false,
  },
  async ({ req, cfg }) => {
    const auth = req.headers.get("authorization") || "";
    const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
    if (!token || !timingSafeEqualStr(token, cfg.adminToken)) {
      return errorResponse("leaderboard_disabled", 403);
    }

    const store = getRedisStore(cfg.upstashRedisRestUrl, cfg.upstashRedisRestToken);
    const entries = await store.top(50);
    return jsonResponse({ entries });
  }
);
