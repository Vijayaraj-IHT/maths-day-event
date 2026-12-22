import { ROUND2_END_ISO, ROUND2_START_ISO } from "../shared/constants.js";
import { StartRequestSchema } from "../lib/contracts.js";
import { ROUND2_PUBLIC_QUESTIONS } from "../lib/round2-questions.js";
import { errorResponse, jsonResponse, withSecurity } from "../lib/security.js";
import { getRedisStore } from "../lib/store.js";
import { issueProgressToken, serializeProgressCookie } from "../lib/tokens.js";
import type { AttemptRecord } from "../lib/types.js";
import { readBoundedJsonBody } from "../lib/validate.js";

const MAX_START_BYTES = 512;

export const POST = withSecurity(
  {
    route: "round2-start",
    method: "POST",
    rateLimitPerMin: 120,
    requireEventOpen: false,
  },
  async ({ req, cfg }) => {
    const now = Date.now();
    const r2Start = Date.parse(ROUND2_START_ISO);
    const r2End = Date.parse(ROUND2_END_ISO);
    if (now < r2Start || now >= r2End) {
      return errorResponse("round2_closed", 403);
    }

    const bodyRes = await readBoundedJsonBody(req, MAX_START_BYTES);
    if (!bodyRes.ok) {
      return errorResponse("invalid_request", bodyRes.status === 413 ? 413 : 400);
    }

    const parsed = StartRequestSchema.safeParse(bodyRes.data);
    if (!parsed.success) {
      return errorResponse("invalid_request", 400);
    }

    const { rollNumber, code } = parsed.data;
    const store = getRedisStore(cfg.upstashRedisRestUrl, cfg.upstashRedisRestToken);
    const redeemed = await store.redeemRound2AccessCode(rollNumber, code);
    if (!redeemed.ok) {
      return errorResponse(redeemed.reason, 403);
    }

    const record: AttemptRecord = {
      jti: crypto.randomUUID(),
      rollNumber,
      name: redeemed.name,
      accessCode: code,
      round: 2,
      startedAt: Date.now(),
      answers: [],
    };
    await store.stageAttempt(record);

    const token = await issueProgressToken({ jti: record.jti, n: 0 }, cfg.tokenSecret);
    const isSecure = (req.headers.get("x-forwarded-proto") || "https") === "https";

    return jsonResponse(
      {
        name: redeemed.name,
        rollNumber,
        round: 2,
        questions: ROUND2_PUBLIC_QUESTIONS,
      },
      200,
      { "Set-Cookie": serializeProgressCookie(token, isSecure) }
    );
  }
);
