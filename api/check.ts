import { CheckRequestSchema } from "../lib/contracts.js";
import { PUBLIC_QUESTIONS } from "../lib/questions-public.js";
import { evaluateAnswer } from "../lib/scoring.js";
import { errorResponse, jsonResponse, withSecurity } from "../lib/security.js";
import { getRedisStore } from "../lib/store.js";
import {
  issueProgressToken,
  parseCookies,
  serializeProgressCookie,
  verifyProgressToken,
} from "../lib/tokens.js";
import type { AttemptRecord } from "../lib/types.js";
import { readBoundedJsonBody } from "../lib/validate.js";

const MAX_CHECK_BYTES = 512;

export const POST = withSecurity(
  {
    route: "check",
    method: "POST",
    rateLimitPerMin: 10,
    requireEventOpen: true,
  },
  async ({ req, cfg }) => {
    const bodyRes = await readBoundedJsonBody(req, MAX_CHECK_BYTES);
    if (!bodyRes.ok) {
      return errorResponse("invalid_request", bodyRes.status === 413 ? 413 : 400);
    }

    const parsed = CheckRequestSchema.safeParse(bodyRes.data);
    if (!parsed.success) {
      return errorResponse("invalid_request", 400);
    }

    const { qid, answer } = parsed.data;
    const question = PUBLIC_QUESTIONS.find((q) => q.id === qid);
    if (!question) {
      return errorResponse("invalid_request", 400);
    }

    const store = getRedisStore(cfg.upstashRedisRestUrl, cfg.upstashRedisRestToken);
    let record: AttemptRecord;

    if (question.idx === 0) {
      record = {
        jti: crypto.randomUUID(),
        startedAt: Date.now(),
        answers: [],
      };
    } else {
      const cookies = parseCookies(req.headers.get("cookie"));
      const rawToken = cookies["progress"];
      if (!rawToken) {
        return errorResponse("invalid_progress", 403);
      }
      const claims = await verifyProgressToken(rawToken, cfg.tokenSecret);
      if (!claims || claims.n !== question.idx) {
        return errorResponse("invalid_progress", 403);
      }
      const existing = await store.getAttempt(claims.jti);
      if (!existing || existing.answers.length !== question.idx) {
        return errorResponse("attempt_not_found", 403);
      }
      record = existing;
    }

    const result = evaluateAnswer(qid, answer);
    record.answers.push({
      qid,
      answer,
      correct: result.correct,
    });
    await store.stageAttempt(record);

    const nextToken = await issueProgressToken(
      { jti: record.jti, n: question.idx + 1 },
      cfg.tokenSecret
    );
    const proto = req.headers.get("x-forwarded-proto") || "https";
    const isSecure = proto === "https";

    return jsonResponse(
      {
        correct: result.correct,
        points: result.points,
        feedback: result.feedback,
        correctOptionId: result.correctOptionId,
        correctValue: result.correctValue,
      },
      200,
      { "Set-Cookie": serializeProgressCookie(nextToken, isSecure) }
    );
  }
);
