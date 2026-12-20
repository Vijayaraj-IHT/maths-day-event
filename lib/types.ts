export type SectionId = "A" | "B" | "C" | "D" | "E";
export type QuestionType = "mcq" | "tf" | "numeric";

export interface Option {
  id: string;
  label: string;
}

/** What the browser is allowed to see — deliberately has NO answer fields. */
export interface PublicQuestion {
  id: string;
  idx: number;
  sec: SectionId;
  type: QuestionType;
  text: string;
  image?: string;
  options?: Option[];
  timeLimitSec: number;
}

/** Server-only truth. Never serialized to the client. */
export interface AnswerKeyEntry {
  qid: string;
  idx: number;
  type: QuestionType;
  correctOptionId?: string;
  correctValue?: number;
  feedback: string;
  points: number;
}

/** What the client sends to /api/check — the player's pick for ONE question. */
export type CheckAnswer =
  | { kind: "option"; optionId: string }
  | { kind: "value"; value: number }
  | { kind: "timeout" };

/** Server-side staged record of one attempt (Redis `ans:{jti}`, TTL 30 min). */
export interface AttemptAnswer {
  qid: string;
  answer: CheckAnswer;
  correct: boolean;
}

export interface AttemptRecord {
  jti: string;
  startedAt: number;
  answers: AttemptAnswer[];
}

/** Leaderboard row (what players see). */
export interface LeaderboardEntry {
  name: string;
  score: number;
  correct: number;
  totalMs: number;
  submittedAt: number;
}
