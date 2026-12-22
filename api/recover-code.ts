import { RecoverCodeRequestSchema } from "../lib/contracts.js";
import { errorResponse, jsonResponse, withSecurity } from "../lib/security.js";
import { getRedisStore } from "../lib/store.js";
import { readBoundedJsonBody } from "../lib/validate.js";

const MAX_RECOVER_BYTES = 512;

function normalizeNameForMatch(raw: string): string {
  return raw.trim().replace(/\s+/g, " ").toLowerCase();
}

export const POST = withSecurity(
  {
    route: "recover-code",
    method: "POST",
    rateLimitPerMin: 5,
    requireEventOpen: false,
  },
  async ({ req, cfg }) => {
    const bodyRes = await readBoundedJsonBody(req, MAX_RECOVER_BYTES);
    if (!bodyRes.ok) {
      return errorResponse("invalid_request", bodyRes.status === 413 ? 413 : 400);
    }

    const parsed = RecoverCodeRequestSchema.safeParse(bodyRes.data);
    if (!parsed.success) {
      return errorResponse("invalid_request", 400);
    }

    const { rollNumber, name } = parsed.data;
    const store = getRedisStore(cfg.upstashRedisRestUrl, cfg.upstashRedisRestToken);
    const reg = await store.getRegistrationByRoll(rollNumber);

    if (
      !reg ||
      reg.attending !== "Yes" ||
      !reg.accessCode ||
      normalizeNameForMatch(reg.name) !== normalizeNameForMatch(name)
    ) {
      return errorResponse("not_found", 404);
    }

    const attemptsUsed = await store.getCodeAttemptsUsed(reg.accessCode);
    return jsonResponse({
      code: reg.accessCode,
      rollNumber: reg.rollNumber,
      attemptsUsed,
      maxAttempts: 2,
    });
  }
);
