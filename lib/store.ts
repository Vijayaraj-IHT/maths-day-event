import { Redis } from "@upstash/redis";
import {
  LEADERBOARD_KEY,
  LEADERBOARD_TTL_SEC,
  PROGRESS_TTL_SEC,
  USED_JTI_TTL_SEC,
} from "../shared/constants.js";
import type { AttemptRecord, LeaderboardEntry } from "./types.js";

export interface LeaderboardStore {
  stageAttempt(rec: AttemptRecord): Promise<void>;
  getAttempt(jti: string): Promise<AttemptRecord | null>;
  commitSubmission(e: LeaderboardEntry & { sid: string }): Promise<{ rank: number }>;
  top(n: number): Promise<LeaderboardEntry[]>;
  markUsed(jti: string): Promise<boolean>;
}

const SCORE_SCALE = 1e13;

export function computeCompositeScore(score: number, submittedAt: number): number {
  return score * SCORE_SCALE + (SCORE_SCALE - submittedAt);
}

export class RedisStore implements LeaderboardStore {
  private readonly redis: Redis;

  constructor(redis: Redis) {
    this.redis = redis;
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
  private attempts = new Map<string, AttemptRecord>();
  private used = new Set<string>();
  private board = new Map<string, { composite: number; entry: LeaderboardEntry }>();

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
