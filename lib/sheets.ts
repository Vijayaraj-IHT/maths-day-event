import type { AppConfig } from "./config.js";
import type { StudentRegistration } from "./types.js";

export interface ScoreSyncPayload {
  rollNumber: string;
  accessCode: string;
  score: number;
  correct: number;
  totalMs: number;
  submittedAt: number;
}

async function postToSheets(
  cfg: Pick<AppConfig, "sheetsWebhookUrl" | "sheetsSecret">,
  payload: Record<string, unknown>
): Promise<boolean> {
  if (!cfg.sheetsWebhookUrl) {
    return false;
  }
  try {
    const res = await fetch(cfg.sheetsWebhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ secret: cfg.sheetsSecret || "", ...payload }),
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) {
      console.warn(`[sheets] webhook returned HTTP ${res.status}`);
      return false;
    }
    return true;
  } catch (err) {
    console.warn("[sheets] webhook sync failed", err);
    return false;
  }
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
  });
}
