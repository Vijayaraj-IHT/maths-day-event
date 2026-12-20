import { getConfig, type AppConfig } from "./config.js";
import { checkRateLimit } from "./ratelimit.js";
import { getRedisClient } from "./store.js";

const encoder = new TextEncoder();

export function jsonResponse(
  body: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {}
): Response {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...extraHeaders,
  });
  return new Response(JSON.stringify(body), { status, headers });
}

export function errorResponse(code: string, status: number): Response {
  return jsonResponse({ error: code }, status);
}

export function extractClientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) {
    const first = fwd.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "127.0.0.1";
}

export async function hashIp(ip: string, secret: string, nowMs = Date.now()): Promise<string> {
  const day = new Date(nowMs).toISOString().slice(0, 10);
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(`${day}:${ip}`));
  return Array.from(new Uint8Array(sig))
    .slice(0, 12)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function isEventWindowOpen(cfg: Pick<AppConfig, "eventStartMs" | "eventEndMs">, nowMs = Date.now()): boolean {
  return nowMs >= cfg.eventStartMs && nowMs < cfg.eventEndMs;
}

export function isOriginAllowed(req: Request): boolean {
  if (req.method === "GET" || req.method === "HEAD") return true;
  const origin = req.headers.get("origin");
  if (!origin) return false;
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
  if (!host) return false;
  const proto = req.headers.get("x-forwarded-proto") || (host.startsWith("localhost") ? "http" : "https");
  const expected = `${proto}://${host}`;
  return origin === expected;
}

export interface SecurityContext {
  req: Request;
  cfg: AppConfig;
  ipHash: string;
}

export function withSecurity(
  options: {
    route: string;
    method: "GET" | "POST";
    rateLimitPerMin: number;
    requireEventOpen?: boolean;
  },
  handler: (ctx: SecurityContext) => Promise<Response>
): (req: Request) => Promise<Response> {
  return async (req: Request): Promise<Response> => {
    if (req.method !== options.method) {
      return errorResponse("method_not_allowed", 405);
    }

    try {
      const cfg = getConfig();

      if (options.method === "POST" && !isOriginAllowed(req)) {
        return errorResponse("forbidden_origin", 403);
      }

      const ip = extractClientIp(req);
      const ipHash = await hashIp(ip, cfg.tokenSecret);
      const redis = getRedisClient(cfg.upstashRedisRestUrl, cfg.upstashRedisRestToken);

      const rl = await checkRateLimit(redis, options.route, ipHash, options.rateLimitPerMin);
      if (!rl.allowed) {
        console.warn(`[ratelimit] route=${options.route} ipHash=${ipHash} count=${rl.count}`);
        return errorResponse("rate_limited", 429);
      }

      if (options.requireEventOpen && !isEventWindowOpen(cfg)) {
        return errorResponse("event_closed", 403);
      }

      return await handler({ req, cfg, ipHash });
    } catch (err) {
      console.error(`[api:${options.route}] unhandled error`, err);
      return errorResponse("internal_error", 500);
    }
  };
}
