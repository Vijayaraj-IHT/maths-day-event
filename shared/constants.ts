import type { SectionId } from "../lib/types.js";

export interface SectionMeta {
  name: string;
  points: number;
  timeLimitSec: number;
}

export const SECTIONS: Record<SectionId, SectionMeta> = {
  A: { name: "Visual Teasers", points: 6, timeLimitSec: 45 },
  B: { name: "Graph Tricks", points: 6, timeLimitSec: 30 },
  C: { name: "Number Teasers", points: 5, timeLimitSec: 30 },
  D: { name: "Riddle Round", points: 5, timeLimitSec: 45 },
  E: { name: "Bonus", points: 20, timeLimitSec: 60 },
};

export const TOTAL_QUESTIONS = 30;
export const MAX_SCORE = 192;
export const MIN_TOTAL_MS = 60_000;
export const MAX_TOTAL_MS = 1_000_000;

export const PROGRESS_TTL_SEC = 1800; // 30 minutes
export const USED_JTI_TTL_SEC = 86_400; // 24 hours
export const LEADERBOARD_TTL_SEC = 30 * 86_400; // 30 days
export const LEADERBOARD_KEY = "lb:2026-12-22";
export const RATE_LIMIT_WINDOW_SEC = 60;
