import { StartRequestSchema } from "../lib/contracts.js";
import { PUBLIC_QUESTIONS } from "../lib/questions-public.js";
import { errorResponse, jsonResponse, withSecurity } from "../lib/security.js";
import { getRedisStore } from "../lib/store.js";
import { issueProgressToken, serializeProgressCookie } from "../lib/tokens.js";
import type { AttemptRecord } from "../lib/types.js";
import { readBoundedJsonBody } from "../lib/validate.js";

const MAX_START_BYTES = 512;

export const POST = withSecurity(
  {
    route: "start",
    method: "POST",
    rateLimitPerMin: 120,
    requireEventOpen: true,
  },
  async ({ req, cfg }) => {
    const bodyRes = await readBoundedJsonBody(req, MAX_START_BYTES);
    if (!bodyRes.ok) {
      return errorResponse("invalid_request", bodyRes.status === 413 ? 413 : 400);
    }

    const parsed = StartRequestSchema.safeParse(bodyRes.data);
    if (!parsed.success) {
      return errorResponse("invalid_request", 400);
    }

    const { rollNumber, code, reattemptFeedback } = parsed.data;
    const store = getRedisStore(cfg.upstashRedisRestUrl, cfg.upstashRedisRestToken);
    const redeemed = await store.redeemAccessCode(rollNumber, code, reattemptFeedback);
    if (!redeemed.ok) {
      if (redeemed.reason === "reattempt_feedback_required") {
        return jsonResponse(
          { error: "reattempt_feedback_required", requiresFeedback: true },
          403
        );
      }
      const codeErr = redeemed.reason === "max_attempts_reached" ? "already_used" : "invalid_code";
      return errorResponse(codeErr, 403);
    }

    const record: AttemptRecord = {
      jti: crypto.randomUUID(),
      rollNumber,
      name: redeemed.name,
      accessCode: code,
      attemptNumber: redeemed.attemptNumber,
      reattemptFeedback: redeemed.attemptNumber === 2 ? reattemptFeedback : undefined,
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
        attemptNumber: redeemed.attemptNumber,
        maxAttempts: 2,
        questions: PUBLIC_QUESTIONS,
      },
      200,
      { "Set-Cookie": serializeProgressCookie(token, isSecure) }
    );
  }
);
