export interface AppConfig {
  upstashRedisRestUrl: string;
  upstashRedisRestToken: string;
  tokenSecret: string;
  eventStartMs: number;
  eventEndMs: number;
  adminToken: string;
}

let cachedConfig: AppConfig | null = null;

function requireEnv(name: string): string {
  const val = process.env[name]?.trim();
  if (!val) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return val;
}

function requireAnyEnv(names: string[]): string {
  for (const name of names) {
    const val = process.env[name]?.trim();
    if (val) return val;
  }
  throw new Error(`Missing required environment variable: ${names[0]}`);
}

export function getConfig(): AppConfig {
  if (cachedConfig) return cachedConfig;

  const tokenSecret = requireEnv("TOKEN_SECRET");
  if (tokenSecret.length < 32) {
    throw new Error("TOKEN_SECRET must be at least 32 characters");
  }

  const eventStartStr = requireEnv("EVENT_START");
  const eventEndStr = requireEnv("EVENT_END");
  const eventStartMs = Date.parse(eventStartStr);
  const eventEndMs = Date.parse(eventEndStr);
  if (Number.isNaN(eventStartMs) || Number.isNaN(eventEndMs) || eventEndMs <= eventStartMs) {
    throw new Error("EVENT_START and EVENT_END must be valid ISO timestamps with EVENT_END > EVENT_START");
  }

  cachedConfig = {
    upstashRedisRestUrl: requireAnyEnv(["UPSTASH_REDIS_REST_URL", "KV_REST_API_URL"]),
    upstashRedisRestToken: requireAnyEnv(["UPSTASH_REDIS_REST_TOKEN", "KV_REST_API_TOKEN"]),
    tokenSecret,
    eventStartMs,
    eventEndMs,
    adminToken: requireEnv("ADMIN_TOKEN"),
  };

  return cachedConfig;
}

export function resetConfigCache(): void {
  cachedConfig = null;
}
