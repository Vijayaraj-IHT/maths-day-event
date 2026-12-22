import { ANSWER_KEY } from "../lib/answer-key.js";
import { CheckRequestSchema } from "../lib/contracts.js";
import { PUBLIC_QUESTIONS } from "../lib/questions-public.js";
import { ROUND2_ANSWER_KEY } from "../lib/round2-answer-key.js";
import { ROUND2_PUBLIC_QUESTIONS } from "../lib/round2-questions.js";
import { evaluateAnswer } from "../lib/scoring.js";
import { errorResponse, jsonResponse, withSecurity } from "../lib/security.js";
import { getRedisStore } from "../lib/store.js";
import {
  issueProgressToken,
  parseCookies,
  serializeProgressCookie,
  verifyProgressToken,
} from "../lib/tokens.js";
import { readBoundedJsonBody } from "../lib/validate.js";

const MAX_CHECK_BYTES = 512;

export const POST = withSecurity(
  {
    route: "check",
    method: "POST",
    rateLimitPerMin: 600,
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

    const rawToken = parseCookies(req.headers.get("cookie"))["progress"];
    if (!rawToken) {
      return errorResponse("invalid_progress", 403);
    }
    const claims = await verifyProgressToken(rawToken, cfg.tokenSecret);
    if (!claims) {
      return errorResponse("invalid_progress", 403);
    }

    const store = getRedisStore(cfg.upstashRedisRestUrl, cfg.upstashRedisRestToken);
    const record = await store.getAttempt(claims.jti);
    if (!record) {
      return errorResponse("attempt_not_found", 403);
    }

    const isRound2 = record.round === 2;
    const questions = isRound2 ? ROUND2_PUBLIC_QUESTIONS : PUBLIC_QUESTIONS;
    const answerKey = isRound2 ? ROUND2_ANSWER_KEY : ANSWER_KEY;

    const question = questions.find((q) => q.id === qid);
    if (!question) {
      return errorResponse("invalid_request", 400);
    }
    if (claims.n !== question.idx) {
      return errorResponse("invalid_progress", 403);
    }

    // Idempotent recovery: if the previous /api/check succeeded on the server
    // but the response/cookie was lost in transit, re-issue the next cookie
    // without overwriting the already-recorded answer.
    if (
      record.answers.length === question.idx + 1 &&
      record.answers[question.idx]?.qid === qid
    ) {
      const recoveredToken = await issueProgressToken(
        { jti: record.jti, n: question.idx + 1 },
        cfg.tokenSecret
      );
      const isSecureRecovered = (req.headers.get("x-forwarded-proto") || "https") === "https";
      return jsonResponse(
        { recorded: true },
        200,
        { "Set-Cookie": serializeProgressCookie(recoveredToken, isSecureRecovered) }
      );
    }

    if (record.answers.length !== question.idx) {
      return errorResponse("attempt_not_found", 403);
    }

    const result = evaluateAnswer(qid, answer, answerKey);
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
    const isSecure = (req.headers.get("x-forwarded-proto") || "https") === "https";

    // Blind mode: do not reveal correctness, points, or feedback to students.
    return jsonResponse(
      { recorded: true },
      200,
      { "Set-Cookie": serializeProgressCookie(nextToken, isSecure) }
    );
  }
);
