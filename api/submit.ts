import { MAX_TOTAL_MS, ROUND2_TOTAL_QUESTIONS, TOTAL_QUESTIONS } from "../shared/constants.js";
import { ANSWER_KEY } from "../lib/answer-key.js";
import { SubmitRequestSchema } from "../lib/contracts.js";
import { ROUND2_ANSWER_KEY } from "../lib/round2-answer-key.js";
import { scoreAttempt } from "../lib/scoring.js";
import { errorResponse, jsonResponse, withSecurity } from "../lib/security.js";
import { syncRound2ScoreToSheet, syncScoreToSheet } from "../lib/sheets.js";
import { getRedisStore } from "../lib/store.js";
import { parseCookies, verifyProgressToken } from "../lib/tokens.js";
import { readBoundedJsonBody } from "../lib/validate.js";

const MAX_SUBMIT_BYTES = 1024;

export const POST = withSecurity(
  {
    route: "submit",
    method: "POST",
    rateLimitPerMin: 120,
    requireEventOpen: true,
  },
  async ({ req, cfg }) => {
    const bodyRes = await readBoundedJsonBody(req, MAX_SUBMIT_BYTES);
    if (!bodyRes.ok) {
      return errorResponse("invalid_request", bodyRes.status === 413 ? 413 : 400);
    }

    const parsed = SubmitRequestSchema.safeParse(bodyRes.data);
    if (!parsed.success) {
      return errorResponse("invalid_request", 400);
    }

    const rawToken = parseCookies(req.headers.get("cookie"))["progress"];
    if (!rawToken) {
      return errorResponse("incomplete_attempt", 403);
    }

    const claims = await verifyProgressToken(rawToken, cfg.tokenSecret);
    if (!claims) {
      return errorResponse("incomplete_attempt", 403);
    }

    const store = getRedisStore(cfg.upstashRedisRestUrl, cfg.upstashRedisRestToken);
    const record = await store.getAttempt(claims.jti);
    if (!record) {
      return errorResponse("attempt_not_found", 403);
    }

    const isRound2 = record.round === 2;
    const expectedTotal = isRound2 ? ROUND2_TOTAL_QUESTIONS : TOTAL_QUESTIONS;
    if (claims.n !== expectedTotal || record.answers.length !== expectedTotal) {
      return errorResponse("incomplete_attempt", 403);
    }

    const unused = await store.markUsed(claims.jti);
    if (!unused) {
      return errorResponse("replay_detected", 403);
    }

    const { score, correct } = scoreAttempt(record, isRound2 ? ROUND2_ANSWER_KEY : ANSWER_KEY);
    const submittedAt = Date.now();
    const serverElapsedMs = Math.max(0, submittedAt - record.startedAt);
    const totalMs = Math.max(parsed.data.totalMs, Math.min(MAX_TOTAL_MS, serverElapsedMs));
    const studentName = record.name || "Student";
    const rollNumber = record.rollNumber || "";
    const accessCode = record.accessCode || "";

    if (isRound2) {
      if (accessCode) {
        await store.recordRound2Completed(accessCode);
      }
      await syncRound2ScoreToSheet(cfg, {
        rollNumber,
        name: studentName,
        accessCode,
        score,
        correct,
        totalMs,
        submittedAt,
      });
    } else {
      const attemptNumber = record.attemptNumber ?? 1;
      if (accessCode) {
        await store.recordAttemptCompleted(accessCode, attemptNumber);
      }
      await store.commitSubmission({
        sid: `sid:${claims.jti}`,
        name: studentName,
        rollNumber,
        score,
        correct,
        totalMs,
        submittedAt,
      });
      await syncScoreToSheet(cfg, {
        rollNumber,
        accessCode,
        score,
        correct,
        totalMs,
        submittedAt,
        attemptNumber,
        reattemptFeedback: record.reattemptFeedback,
      });
    }

    // Blind mode: individual marks are recorded in Redis/Sheet and never returned to students.
    return jsonResponse({
      recorded: true,
      submittedAt,
    });
  }
);
