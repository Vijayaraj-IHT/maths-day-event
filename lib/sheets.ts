import type { AppConfig } from "./config.js";
import type { StudentRegistration } from "./types.js";

export interface ScoreSyncPayload {
  rollNumber: string;
  accessCode: string;
  score: number;
  correct: number;
  totalMs: number;
  submittedAt: number;
  attemptNumber?: 1 | 2;
  reattemptFeedback?: string;
}

async function postToSheets(
  cfg: Pick<AppConfig, "sheetsWebhookUrl" | "sheetsSecret">,
  payload: Record<string, unknown>
): Promise<boolean> {
  if (!cfg.sheetsWebhookUrl) {
    return false;
  }
  const body = JSON.stringify({ secret: cfg.sheetsSecret || "", ...payload });
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(cfg.sheetsWebhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
        signal: AbortSignal.timeout(6000),
      });
      if (res.ok) {
        return true;
      }
      console.warn(`[sheets] webhook returned HTTP ${res.status} (attempt ${attempt + 1})`);
      if (res.status < 500) {
        return false;
      }
    } catch (err) {
      console.warn(`[sheets] webhook sync failed (attempt ${attempt + 1})`, err);
    }
  }
  return false;
}

export async function syncRegistrationToSheet(
  cfg: Pick<AppConfig, "sheetsWebhookUrl" | "sheetsSecret">,
  reg: StudentRegistration
): Promise<boolean> {
  return postToSheets(cfg, {
    action: "register",
    name: reg.name,
    rollNumber: reg.rollNumber,
    year: reg.year,
    department: reg.department,
    section: reg.section,
    attending: reg.attending,
    accessCode: reg.accessCode,
    registeredAt: new Date(reg.registeredAt).toISOString(),
  });
}

export async function syncScoreToSheet(
  cfg: Pick<AppConfig, "sheetsWebhookUrl" | "sheetsSecret">,
  scoreData: ScoreSyncPayload
): Promise<boolean> {
  return postToSheets(cfg, {
    action: "score",
    rollNumber: scoreData.rollNumber,
    accessCode: scoreData.accessCode,
    score: scoreData.score,
    correct: scoreData.correct,
    totalMs: scoreData.totalMs,
    submittedAt: new Date(scoreData.submittedAt).toISOString(),
    attemptNumber: scoreData.attemptNumber ?? 1,
    reattemptFeedback: scoreData.reattemptFeedback || "",
  });
}

export async function syncRound2ScoreToSheet(
  cfg: Pick<AppConfig, "sheetsWebhookUrl" | "sheetsSecret">,
  scoreData: ScoreSyncPayload & { name: string }
): Promise<boolean> {
  return postToSheets(cfg, {
    action: "round2_score",
    rollNumber: scoreData.rollNumber,
    name: scoreData.name,
    accessCode: scoreData.accessCode,
    score: scoreData.score,
    correct: scoreData.correct,
    totalMs: scoreData.totalMs,
    submittedAt: new Date(scoreData.submittedAt).toISOString(),
  });
}
