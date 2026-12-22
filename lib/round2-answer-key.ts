import type { AnswerKeyEntry } from "./types.js";

/**
 * Server-only Round 2 answer key (15 questions × 10 pts = 150 pts).
 */
export const ROUND2_ANSWER_KEY: Record<string, AnswerKeyEntry> = {
  R1: { qid: "R1", idx: 0, type: "mcq", correctOptionId: "opt-b", feedback: "2³ ≡ 1 (mod 7), so 2¹⁰⁰ = (2³)³³ × 2 ≡ 2 (mod 7).", points: 10 },
  R2: { qid: "R2", idx: 1, type: "numeric", correctValue: 84, feedback: "Any 3 distinct digits from {1..9} form one strictly increasing number: C(9, 3) = 84.", points: 10 },
  R3: { qid: "R3", idx: 2, type: "mcq", correctOptionId: "opt-b", feedback: "x³ + 1/x³ = (x + 1/x)³ − 3(x + 1/x) = 27 − 9 = 18.", points: 10 },
  R4: { qid: "R4", idx: 3, type: "numeric", correctValue: 56, feedback: "28 is a perfect number: 1 + 2 + 4 + 7 + 14 + 28 = 56.", points: 10 },
  R5: { qid: "R5", idx: 4, type: "mcq", correctOptionId: "opt-c", feedback: "dy/dx = 3x² − 3 → at x = 2, slope = 12 − 3 = 9.", points: 10 },
  R6: { qid: "R6", idx: 5, type: "tf", correctOptionId: "opt-false", feedback: "FALSE — e.g. |x − 0.5| is continuous everywhere on [0, 1] but not differentiable at x = 0.5.", points: 10 },
  R7: { qid: "R7", idx: 6, type: "numeric", correctValue: 21, feedback: "Stars and bars: C(5 + 3 − 1, 3 − 1) = C(7, 2) = 21.", points: 10 },
  R8: { qid: "R8", idx: 7, type: "mcq", correctOptionId: "opt-b", feedback: "In 6 actual hours it loses 6 × 5 = 30 minutes, so it shows 5:30 PM.", points: 10 },
  R9: { qid: "R9", idx: 8, type: "numeric", correctValue: 15, feedback: "1000 = 2³ × 5³. Three factors of 5 appear by 15! (5, 10, 15).", points: 10 },
  R10: { qid: "R10", idx: 9, type: "mcq", correctOptionId: "opt-c", feedback: "log₂(x) + 0.5 log₂(x) = 6 → log₂(x) = 4 → x = 16.", points: 10 },
  R11: { qid: "R11", idx: 10, type: "numeric", correctValue: 30, feedback: "5–12–13 right triangle → area = ½ × 5 × 12 = 30.", points: 10 },
  R12: { qid: "R12", idx: 11, type: "mcq", correctOptionId: "opt-b", feedback: "(4/10) × (3/9) = 12/90 = 2/15.", points: 10 },
  R13: { qid: "R13", idx: 12, type: "numeric", correctValue: 18, feedback: "a / (1 − r) = 12 / (1 − 1/3) = 18.", points: 10 },
  R14: { qid: "R14", idx: 13, type: "mcq", correctOptionId: "opt-c", feedback: "Total 2⁵ = 32 minus even-only subsets 2² = 4 → 28.", points: 10 },
  R15: { qid: "R15", idx: 14, type: "numeric", correctValue: 49, feedback: "7⁴ = 2401 ≡ 01 (mod 100), so 7²⁰²⁶ = (7⁴)⁵⁰⁶ × 7² ≡ 49 (mod 100).", points: 10 },
};
