import { ANSWER_KEY } from "./answer-key.js";
import type { AnswerKeyEntry, AttemptRecord, CheckAnswer } from "./types.js";

/** Evaluates a single answer against the server-only answer key. */
export function evaluateAnswer(
  qid: string,
  answer: CheckAnswer,
  answerKey: Record<string, AnswerKeyEntry> = ANSWER_KEY
): {
  correct: boolean;
  points: number;
  feedback: string;
  correctOptionId?: string;
  correctValue?: number;
} {
  const entry = answerKey[qid];
  if (!entry) {
    throw new Error(`Unknown question id: ${qid}`);
  }

  let correct = false;
  if (entry.type === "numeric" && answer.kind === "value") {
    correct = answer.value === entry.correctValue;
  } else if ((entry.type === "mcq" || entry.type === "tf") && answer.kind === "option") {
    correct = answer.optionId === entry.correctOptionId;
  }

  return {
    correct,
    points: correct ? entry.points : 0,
    feedback: entry.feedback,
    correctOptionId: entry.correctOptionId,
    correctValue: entry.correctValue,
  };
}

/**
 * Pure server-side scorer: recomputes total score and correct count from staged answers.
 * Deduplicates by qid so duplicate entries cannot inflate score.
 */
export function scoreAttempt(
  rec: AttemptRecord,
  answerKey: Record<string, AnswerKeyEntry> = ANSWER_KEY
): { score: number; correct: number } {
  const seen = new Set<string>();
  let score = 0;
  let correct = 0;

  for (const item of rec.answers) {
    if (seen.has(item.qid)) continue;
    seen.add(item.qid);
    const res = evaluateAnswer(item.qid, item.answer, answerKey);
    if (res.correct) {
      score += res.points;
      correct += 1;
    }
  }

  return { score, correct };
}
