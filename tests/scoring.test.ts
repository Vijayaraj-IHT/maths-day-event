import { describe, expect, it } from "vitest";
import { ANSWER_KEY } from "../lib/answer-key.js";
import { PUBLIC_QUESTIONS } from "../lib/questions-public.js";
import { evaluateAnswer, scoreAttempt } from "../lib/scoring.js";
import type { AttemptAnswer, CheckAnswer } from "../lib/types.js";
import { MAX_SCORE, ROUND2_MAX_SCORE, ROUND2_TOTAL_QUESTIONS, TOTAL_QUESTIONS } from "../shared/constants.js";
import { ROUND2_ANSWER_KEY } from "../lib/round2-answer-key.js";
import { ROUND2_PUBLIC_QUESTIONS } from "../lib/round2-questions.js";

describe("scoring parity (V2.1 CSV)", () => {
  it("has 40 questions, 12 images, and no answer fields in public questions", () => {
    expect(PUBLIC_QUESTIONS).toHaveLength(TOTAL_QUESTIONS);
    expect(Object.keys(ANSWER_KEY)).toHaveLength(TOTAL_QUESTIONS);

    const imageCount = PUBLIC_QUESTIONS.filter((q) => Boolean(q.image)).length;
    expect(imageCount).toBe(12);

    PUBLIC_QUESTIONS.forEach((q, i) => {
      expect(q.idx).toBe(i);
      expect("correct" in q).toBe(false);
      expect("fb" in q).toBe(false);
      expect("feedback" in q).toBe(false);
      expect("answer" in q).toBe(false);
    });
  });

  it("scores every individual question correctly and wrong/timeout as 0", () => {
    for (const [qid, entry] of Object.entries(ANSWER_KEY)) {
      const rightAnswer: CheckAnswer =
        entry.type === "numeric"
          ? { kind: "value", value: entry.correctValue! }
          : { kind: "option", optionId: entry.correctOptionId! };

      const wrongAnswer: CheckAnswer =
        entry.type === "numeric"
          ? { kind: "value", value: (entry.correctValue ?? 0) + 1 }
          : { kind: "option", optionId: "opt-wrong" };

      const okRes = evaluateAnswer(qid, rightAnswer);
      expect(okRes.correct).toBe(true);
      expect(okRes.points).toBe(entry.points);

      const badRes = evaluateAnswer(qid, wrongAnswer);
      expect(badRes.correct).toBe(false);
      expect(badRes.points).toBe(0);

      const timeoutRes = evaluateAnswer(qid, { kind: "timeout" });
      expect(timeoutRes.correct).toBe(false);
      expect(timeoutRes.points).toBe(0);
    }
  });

  it("sums all 40 correct answers to exactly 276 points", () => {
    const answers: AttemptAnswer[] = Object.values(ANSWER_KEY).map((entry) => {
      const answer: CheckAnswer =
        entry.type === "numeric"
          ? { kind: "value", value: entry.correctValue! }
          : { kind: "option", optionId: entry.correctOptionId! };
      return { qid: entry.qid, answer, correct: true };
    });

    const result = scoreAttempt({
      jti: "test-attempt",
      startedAt: Date.now(),
      answers,
    });

    expect(result.correct).toBe(TOTAL_QUESTIONS);
    expect(result.score).toBe(MAX_SCORE);
  });

  it("does not double-count duplicate qid entries", () => {
    const a1: AttemptAnswer = {
      qid: "E1",
      answer: { kind: "option", optionId: ANSWER_KEY["E1"]!.correctOptionId! },
      correct: true,
    };
    const result = scoreAttempt({
      jti: "dup-test",
      startedAt: Date.now(),
      answers: [a1, a1, a1],
    });
    expect(result.correct).toBe(1);
    expect(result.score).toBe(20);
  });
});

describe("Round 2 scoring parity", () => {
  it("has 15 public questions with no answer fields and sums all-correct to 150", () => {
    expect(ROUND2_PUBLIC_QUESTIONS).toHaveLength(ROUND2_TOTAL_QUESTIONS);
    expect(Object.keys(ROUND2_ANSWER_KEY)).toHaveLength(ROUND2_TOTAL_QUESTIONS);

    for (const q of ROUND2_PUBLIC_QUESTIONS) {
      expect("correctOptionId" in q).toBe(false);
      expect("correctValue" in q).toBe(false);
      expect("feedback" in q).toBe(false);
    }

    const answers: AttemptAnswer[] = Object.values(ROUND2_ANSWER_KEY).map((entry) => {
      const answer: CheckAnswer =
        entry.type === "numeric"
          ? { kind: "value", value: entry.correctValue! }
          : { kind: "option", optionId: entry.correctOptionId! };
      return { qid: entry.qid, answer, correct: true };
    });

    const result = scoreAttempt(
      {
        jti: "round2-test",
        startedAt: Date.now(),
        answers,
        round: 2,
      },
      ROUND2_ANSWER_KEY
    );

    expect(result.correct).toBe(ROUND2_TOTAL_QUESTIONS);
    expect(result.score).toBe(ROUND2_MAX_SCORE);
  });
});
