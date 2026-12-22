import type { PublicQuestion } from "./types.js";

/**
 * Round 2 public questions (no correct answers, no feedback).
 * Unlocked only for students who have already completed Round 1.
 */
export const ROUND2_PUBLIC_QUESTIONS: PublicQuestion[] = [
  { id: "R1", idx: 0, sec: "C", type: "mcq", text: "What is the remainder when 2¹⁰⁰ is divided by 7?", options: [{ id: "opt-a", label: "1" }, { id: "opt-b", label: "2" }, { id: "opt-c", label: "4" }, { id: "opt-d", label: "6" }], timeLimitSec: 45 },
  { id: "R2", idx: 1, sec: "C", type: "numeric", text: "NUMERIC — How many 3-digit positive integers have NO digit equal to 0 and all digits strictly increasing from left to right (e.g., 149)?", timeLimitSec: 45 },
  { id: "R3", idx: 2, sec: "C", type: "mcq", text: "If x + 1/x = 3, what is the value of x³ + 1/x³?", options: [{ id: "opt-a", label: "9" }, { id: "opt-b", label: "18" }, { id: "opt-c", label: "24" }, { id: "opt-d", label: "27" }], timeLimitSec: 45 },
  { id: "R4", idx: 3, sec: "C", type: "numeric", text: "NUMERIC — What is the sum of all positive divisors of 28 (including 1 and 28)?", timeLimitSec: 45 },
  { id: "R5", idx: 4, sec: "B", type: "mcq", text: "What is the slope of the tangent line to y = x³ − 3x + 2 at x = 2?", options: [{ id: "opt-a", label: "3" }, { id: "opt-b", label: "6" }, { id: "opt-c", label: "9" }, { id: "opt-d", label: "12" }], timeLimitSec: 45 },
  { id: "R6", idx: 5, sec: "B", type: "tf", text: "TRUE / FALSE — Every continuous function on [0, 1] is differentiable at every point in (0, 1).", options: [{ id: "opt-true", label: "True" }, { id: "opt-false", label: "False" }], timeLimitSec: 45 },
  { id: "R7", idx: 6, sec: "D", type: "numeric", text: "NUMERIC — In how many ways can 5 identical balls be placed into 3 distinct boxes if empty boxes are allowed?", timeLimitSec: 60 },
  { id: "R8", idx: 7, sec: "D", type: "mcq", text: "A clock loses 5 minutes every real hour. If set to the correct time at 12:00 PM, what time does it show when the actual time is 6:00 PM?", options: [{ id: "opt-a", label: "5:25 PM" }, { id: "opt-b", label: "5:30 PM" }, { id: "opt-c", label: "5:35 PM" }, { id: "opt-d", label: "6:30 PM" }], timeLimitSec: 45 },
  { id: "R9", idx: 8, sec: "C", type: "numeric", text: "NUMERIC — Find the smallest positive integer n such that n! (n factorial) is divisible by 1000.", timeLimitSec: 60 },
  { id: "R10", idx: 9, sec: "C", type: "mcq", text: "If log₂(x) + log₄(x) = 6, what is x?", options: [{ id: "opt-a", label: "4" }, { id: "opt-b", label: "8" }, { id: "opt-c", label: "16" }, { id: "opt-d", label: "32" }], timeLimitSec: 45 },
  { id: "R11", idx: 10, sec: "A", type: "numeric", text: "NUMERIC — A right triangle has integer side lengths and hypotenuse 13. What is its area?", timeLimitSec: 60 },
  { id: "R12", idx: 11, sec: "D", type: "mcq", text: "A bag has 4 red and 6 blue marbles. Two marbles are drawn without replacement. What is the probability that both are red?", options: [{ id: "opt-a", label: "4/25" }, { id: "opt-b", label: "2/15" }, { id: "opt-c", label: "1/5" }, { id: "opt-d", label: "1/6" }], timeLimitSec: 45 },
  { id: "R13", idx: 12, sec: "C", type: "numeric", text: "NUMERIC — What is the sum of the infinite geometric series 12 + 4 + 4/3 + 4/9 + … ?", timeLimitSec: 60 },
  { id: "R14", idx: 13, sec: "D", type: "mcq", text: "How many subsets of {1, 2, 3, 4, 5} contain at least one odd number?", options: [{ id: "opt-a", label: "16" }, { id: "opt-b", label: "24" }, { id: "opt-c", label: "28" }, { id: "opt-d", label: "30" }], timeLimitSec: 45 },
  { id: "R15", idx: 14, sec: "E", type: "numeric", text: "BONUS NUMERIC — What is the remainder when 7²⁰²⁶ is divided by 100 (i.e., its last two digits)?", timeLimitSec: 60 },
];
