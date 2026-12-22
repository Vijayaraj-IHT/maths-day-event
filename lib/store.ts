import { Redis } from "@upstash/redis";
import {
  LEADERBOARD_KEY,
  LEADERBOARD_TTL_SEC,
  PROGRESS_TTL_SEC,
  USED_JTI_TTL_SEC,
} from "../shared/constants.js";
import type {
  AccessCodeRecord,
  AttemptRecord,
  LeaderboardEntry,
  StudentRegistration,
} from "./types.js";

export interface LeaderboardStore {
  stageAttempt(rec: AttemptRecord): Promise<void>;
  getAttempt(jti: string): Promise<AttemptRecord | null>;
  commitSubmission(e: LeaderboardEntry & { sid: string }): Promise<{ rank: number }>;
  top(n: number): Promise<LeaderboardEntry[]>;
  markUsed(jti: string): Promise<boolean>;
  registerStudent(reg: StudentRegistration): Promise<{ ok: true } | { ok: false; reason: "duplicate_roll" }>;
  getRegistrationByRoll(rollNumber: string): Promise<StudentRegistration | null>;
  getCodeAttemptsUsed(code: string): Promise<number>;
  recordAttemptCompleted(code: string, attemptNumber: number): Promise<void>;
  hasCompletedRound2(code: string): Promise<boolean>;
  recordRound2Completed(code: string): Promise<void>;
  redeemRound2AccessCode(
    rollNumber: string,
    code: string
  ): Promise<{ ok: true; name: string } | { ok: false; reason: "invalid_code" | "round1_required" | "already_used" }>;
  redeemAccessCode(
    rollNumber: string,
    code: string,
    reattemptFeedback?: string
  ): Promise<
    | { ok: true; name: string; attemptNumber: 1 | 2 }
    | { ok: false; reason: "invalid_code" | "reattempt_feedback_required" | "max_attempts_reached" }
  >;
}

const SCORE_SCALE = 1e13;
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function generateAccessCode(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < 8; i++) {
    out += CODE_ALPHABET[bytes[i]! % CODE_ALPHABET.length]!;
  }
  return out;
}

export function computeCompositeScore(score: number, submittedAt: number): number {
  return score * SCORE_SCALE + (SCORE_SCALE - submittedAt);
}

export class RedisStore implements LeaderboardStore {
  private readonly redis: Redis;

  constructor(redis: Redis) {
    this.redis = redis;
  }

  async registerStudent(
    reg: StudentRegistration
  ): Promise<{ ok: true } | { ok: false; reason: "duplicate_roll" }> {
    const rollKey = `reg:roll:${reg.rollNumber}`;
    const inserted = await this.redis.set(rollKey, JSON.stringify(reg), {
      nx: true,
      ex: LEADERBOARD_TTL_SEC,
    });
    if (inserted !== "OK") {
      return { ok: false, reason: "duplicate_roll" };
    }

    if (reg.attending === "Yes" && reg.accessCode) {
      const codeRec: AccessCodeRecord = {
        code: reg.accessCode,
        rollNumber: reg.rollNumber,
        name: reg.name,
        createdAt: reg.registeredAt,
      };
      await this.redis.set(`code:${reg.accessCode}`, JSON.stringify(codeRec), {
        ex: LEADERBOARD_TTL_SEC,
      });
    }

    return { ok: true };
  }

  async getRegistrationByRoll(rollNumber: string): Promise<StudentRegistration | null> {
    const raw = await this.redis.get<unknown>(`reg:roll:${rollNumber}`);
    if (!raw) return null;
    return typeof raw === "string" ? (JSON.parse(raw) as StudentRegistration) : (raw as StudentRegistration);
  }

  async getCodeAttemptsUsed(code: string): Promise<number> {
    const countRaw = await this.redis.get<unknown>(`attempts:${code}`);
    if (countRaw !== null && countRaw !== undefined) {
      const n = Number(countRaw);
      if (Number.isFinite(n) && n >= 0) return n;
    }
    const legacyUsed = await this.redis.get<unknown>(`usedcode:${code}`);
    return legacyUsed ? 1 : 0;
  }

  async recordAttemptCompleted(code: string, attemptNumber: number): Promise<void> {
    const current = await this.getCodeAttemptsUsed(code);
    const next = Math.max(current, attemptNumber);
    await this.redis.set(`attempts:${code}`, String(next), { ex: LEADERBOARD_TTL_SEC });
  }

  async hasCompletedRound2(code: string): Promise<boolean> {
    const val = await this.redis.get<unknown>(`r2used:${code}`);
    return Boolean(val);
  }

  async recordRound2Completed(code: string): Promise<void> {
    await this.redis.set(`r2used:${code}`, "1", { ex: LEADERBOARD_TTL_SEC });
  }

  async redeemRound2AccessCode(
    rollNumber: string,
    code: string
  ): Promise<{ ok: true; name: string } | { ok: false; reason: "invalid_code" | "round1_required" | "already_used" }> {
    const raw = await this.redis.get<unknown>(`code:${code}`);
    if (!raw) {
      return { ok: false, reason: "invalid_code" };
    }
    const rec = typeof raw === "string" ? (JSON.parse(raw) as AccessCodeRecord) : (raw as AccessCodeRecord);
    if (rec.rollNumber !== rollNumber) {
      return { ok: false, reason: "invalid_code" };
    }
    const attemptsUsed = await this.getCodeAttemptsUsed(code);
    if (attemptsUsed < 1) {
      return { ok: false, reason: "round1_required" };
    }
    if (await this.hasCompletedRound2(code)) {
      return { ok: false, reason: "already_used" };
    }
    return { ok: true, name: rec.name };
  }

  async redeemAccessCode(
    rollNumber: string,
    code: string,
    reattemptFeedback?: string
  ): Promise<
    | { ok: true; name: string; attemptNumber: 1 | 2 }
    | { ok: false; reason: "invalid_code" | "reattempt_feedback_required" | "max_attempts_reached" }
  > {
    const raw = await this.redis.get<unknown>(`code:${code}`);
    if (!raw) {
      return { ok: false, reason: "invalid_code" };
    }
    const rec = typeof raw === "string" ? (JSON.parse(raw) as AccessCodeRecord) : (raw as AccessCodeRecord);
    if (rec.rollNumber !== rollNumber) {
      return { ok: false, reason: "invalid_code" };
    }

    const attemptsUsed = await this.getCodeAttemptsUsed(code);
    if (attemptsUsed >= 2) {
      return { ok: false, reason: "max_attempts_reached" };
    }
    if (attemptsUsed === 1) {
      if (!reattemptFeedback || reattemptFeedback.trim().length < 10) {
        return { ok: false, reason: "reattempt_feedback_required" };
      }
      return { ok: true, name: rec.name, attemptNumber: 2 };
    }

    return { ok: true, name: rec.name, attemptNumber: 1 };
  }

  async stageAttempt(rec: AttemptRecord): Promise<void> {
    const key = `ans:${rec.jti}`;
    await this.redis.hset(key, { record: JSON.stringify(rec) });
    await this.redis.expire(key, PROGRESS_TTL_SEC);
  }

  async getAttempt(jti: string): Promise<AttemptRecord | null> {
    const raw = await this.redis.hget<unknown>(`ans:${jti}`, "record");
    if (!raw) return null;
    if (typeof raw === "string") {
      return JSON.parse(raw) as AttemptRecord;
    }
    return raw as AttemptRecord;
  }

  async markUsed(jti: string): Promise<boolean> {
    const res = await this.redis.set(`used:${jti}`, "1", {
      nx: true,
      ex: USED_JTI_TTL_SEC,
    });
    return res === "OK";
  }

  async commitSubmission(e: LeaderboardEntry & { sid: string }): Promise<{ rank: number }> {
    const jti = e.sid.startsWith("sid:") ? e.sid.slice(4) : e.sid;
    const member = `sid:${jti}`;
    const metaKey = `lbmeta:${jti}`;
    const composite = computeCompositeScore(e.score, e.submittedAt);

    await this.redis.hset(metaKey, {
      name: e.name,
      rollNumber: e.rollNumber || "",
      score: e.score,
      correct: e.correct,
      totalMs: e.totalMs,
      submittedAt: e.submittedAt,
    });
    await this.redis.expire(metaKey, LEADERBOARD_TTL_SEC);

    await this.redis.zadd(LEADERBOARD_KEY, {
      score: composite,
      member,
    });
    await this.redis.expire(LEADERBOARD_KEY, LEADERBOARD_TTL_SEC);

    const zrevrank = await this.redis.zrevrank(LEADERBOARD_KEY, member);
    return { rank: (zrevrank ?? 0) + 1 };
  }

  async top(n: number): Promise<LeaderboardEntry[]> {
    if (n <= 0) return [];
    const members = await this.redis.zrange<string[]>(LEADERBOARD_KEY, 0, n - 1, {
      rev: true,
    });
    if (!members.length) return [];

    const entries: LeaderboardEntry[] = [];
    for (const member of members) {
      const jti = member.startsWith("sid:") ? member.slice(4) : member;
      const meta = await this.redis.hgetall<Record<string, unknown>>(`lbmeta:${jti}`);
      if (!meta || typeof meta.name !== "string") continue;
      entries.push({
        name: meta.name,
        rollNumber: typeof meta.rollNumber === "string" && meta.rollNumber ? meta.rollNumber : undefined,
        score: Number(meta.score),
        correct: Number(meta.correct),
        totalMs: Number(meta.totalMs),
        submittedAt: Number(meta.submittedAt),
      });
    }
    return entries;
  }
}

/** Deterministic in-memory store for unit tests without external Redis. */
export class InMemoryStore implements LeaderboardStore {
  private registrations = new Map<string, StudentRegistration>();
  private codes = new Map<string, AccessCodeRecord>();
  private codeAttempts = new Map<string, number>();
  private round2Used = new Set<string>();
  private attempts = new Map<string, AttemptRecord>();
  private used = new Set<string>();
  private board = new Map<string, { composite: number; entry: LeaderboardEntry }>();

  async registerStudent(
    reg: StudentRegistration
  ): Promise<{ ok: true } | { ok: false; reason: "duplicate_roll" }> {
    if (this.registrations.has(reg.rollNumber)) {
      return { ok: false, reason: "duplicate_roll" };
    }
    this.registrations.set(reg.rollNumber, structuredClone(reg));
    if (reg.attending === "Yes" && reg.accessCode) {
      this.codes.set(reg.accessCode, {
        code: reg.accessCode,
        rollNumber: reg.rollNumber,
        name: reg.name,
        createdAt: reg.registeredAt,
      });
    }
    return { ok: true };
  }

  async getRegistrationByRoll(rollNumber: string): Promise<StudentRegistration | null> {
    const reg = this.registrations.get(rollNumber);
    return reg ? structuredClone(reg) : null;
  }

  async getCodeAttemptsUsed(code: string): Promise<number> {
    return this.codeAttempts.get(code) ?? 0;
  }

  async recordAttemptCompleted(code: string, attemptNumber: number): Promise<void> {
    const current = this.codeAttempts.get(code) ?? 0;
    this.codeAttempts.set(code, Math.max(current, attemptNumber));
  }

  async hasCompletedRound2(code: string): Promise<boolean> {
    return this.round2Used.has(code);
  }

  async recordRound2Completed(code: string): Promise<void> {
    this.round2Used.add(code);
  }

  async redeemRound2AccessCode(
    rollNumber: string,
    code: string
  ): Promise<{ ok: true; name: string } | { ok: false; reason: "invalid_code" | "round1_required" | "already_used" }> {
    const rec = this.codes.get(code);
    if (!rec || rec.rollNumber !== rollNumber) {
      return { ok: false, reason: "invalid_code" };
    }
    const attemptsUsed = this.codeAttempts.get(code) ?? 0;
    if (attemptsUsed < 1) {
      return { ok: false, reason: "round1_required" };
    }
    if (this.round2Used.has(code)) {
      return { ok: false, reason: "already_used" };
    }
    return { ok: true, name: rec.name };
  }

  async redeemAccessCode(
    rollNumber: string,
    code: string,
    reattemptFeedback?: string
  ): Promise<
    | { ok: true; name: string; attemptNumber: 1 | 2 }
    | { ok: false; reason: "invalid_code" | "reattempt_feedback_required" | "max_attempts_reached" }
  > {
    const rec = this.codes.get(code);
    if (!rec || rec.rollNumber !== rollNumber) {
      return { ok: false, reason: "invalid_code" };
    }
    const attemptsUsed = this.codeAttempts.get(code) ?? 0;
    if (attemptsUsed >= 2) {
      return { ok: false, reason: "max_attempts_reached" };
    }
    if (attemptsUsed === 1) {
      if (!reattemptFeedback || reattemptFeedback.trim().length < 10) {
        return { ok: false, reason: "reattempt_feedback_required" };
      }
      return { ok: true, name: rec.name, attemptNumber: 2 };
    }
    return { ok: true, name: rec.name, attemptNumber: 1 };
  }

  async stageAttempt(rec: AttemptRecord): Promise<void> {
    this.attempts.set(rec.jti, structuredClone(rec));
  }

  async getAttempt(jti: string): Promise<AttemptRecord | null> {
    const rec = this.attempts.get(jti);
    return rec ? structuredClone(rec) : null;
  }

  async markUsed(jti: string): Promise<boolean> {
    if (this.used.has(jti)) return false;
    this.used.add(jti);
    return true;
  }

  async commitSubmission(e: LeaderboardEntry & { sid: string }): Promise<{ rank: number }> {
    const composite = computeCompositeScore(e.score, e.submittedAt);
    this.board.set(e.sid, {
      composite,
      entry: {
        name: e.name,
        rollNumber: e.rollNumber,
        score: e.score,
        correct: e.correct,
        totalMs: e.totalMs,
        submittedAt: e.submittedAt,
      },
    });
    const sorted = [...this.board.entries()].sort((a, b) => b[1].composite - a[1].composite);
    const idx = sorted.findIndex(([sid]) => sid === e.sid);
    return { rank: idx + 1 };
  }

  async top(n: number): Promise<LeaderboardEntry[]> {
    return [...this.board.values()]
      .sort((a, b) => b.composite - a.composite)
      .slice(0, n)
      .map((x) => x.entry);
  }
}

let cachedRedis: Redis | null = null;
let cachedStore: RedisStore | null = null;

export function getRedisClient(url: string, token: string): Redis {
  if (!cachedRedis) {
    cachedRedis = new Redis({ url, token });
  }
  return cachedRedis;
}

export function getRedisStore(url: string, token: string): RedisStore {
  if (!cachedStore) {
    cachedStore = new RedisStore(getRedisClient(url, token));
  }
  return cachedStore;
}
