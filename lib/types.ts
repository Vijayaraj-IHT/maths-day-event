export type SectionId = "A" | "B" | "C" | "D" | "E";
export type QuestionType = "mcq" | "tf" | "numeric";
export type YearOption = "I" | "II" | "III" | "IV";
export type ClassSection = "A" | "B" | "C";
export type AttendanceChoice = "Yes" | "No";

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
  rollNumber?: string;
  name?: string;
  accessCode?: string;
  round?: 1 | 2;
  attemptNumber?: 1 | 2;
  reattemptFeedback?: string;
  startedAt: number;
  answers: AttemptAnswer[];
}

export interface StudentRegistration {
  name: string;
  rollNumber: string;
  year: YearOption;
  department: string;
  section: ClassSection;
  attending: AttendanceChoice;
  accessCode: string;
  registeredAt: number;
}

export interface AccessCodeRecord {
  code: string;
  rollNumber: string;
  name: string;
  createdAt: number;
}

/** Leaderboard row (admin/export only when blind mode is active). */
export interface LeaderboardEntry {
  name: string;
  rollNumber?: string;
  score: number;
  correct: number;
  totalMs: number;
  submittedAt: number;
}
