import { describe, expect, it } from "vitest";
import { hashIp, isEventWindowOpen, isOriginAllowed } from "../lib/security.js";
import { InMemoryStore } from "../lib/store.js";
import { readBoundedJsonBody } from "../lib/validate.js";

describe("isOriginAllowed", () => {
  it("allows GET and HEAD requests without Origin header", () => {
    const getReq = new Request("https://quiz.example.com/api/questions", { method: "GET" });
    const headReq = new Request("https://quiz.example.com/api/questions", { method: "HEAD" });
    expect(isOriginAllowed(getReq)).toBe(true);
    expect(isOriginAllowed(headReq)).toBe(true);
  });

  it("rejects POST without Origin header", () => {
    const req = new Request("https://quiz.example.com/api/check", {
      method: "POST",
      headers: { host: "quiz.example.com" },
    });
    expect(isOriginAllowed(req)).toBe(false);
  });

  it("rejects POST with mismatched Origin header", () => {
    const req = new Request("https://quiz.example.com/api/check", {
      method: "POST",
      headers: {
        host: "quiz.example.com",
        origin: "https://evil.example.com",
      },
    });
    expect(isOriginAllowed(req)).toBe(false);
  });

  it("allows POST with matching Origin header", () => {
    const prodReq = new Request("https://quiz.example.com/api/check", {
      method: "POST",
      headers: {
        host: "quiz.example.com",
        origin: "https://quiz.example.com",
      },
    });
    expect(isOriginAllowed(prodReq)).toBe(true);

    const localReq = new Request("http://localhost:3000/api/submit", {
      method: "POST",
      headers: {
        host: "localhost:3000",
        origin: "http://localhost:3000",
      },
    });
    expect(isOriginAllowed(localReq)).toBe(true);

    const forwardedReq = new Request("https://internal.local/api/submit", {
      method: "POST",
      headers: {
        "x-forwarded-host": "quiz.example.com",
        "x-forwarded-proto": "https",
        origin: "https://quiz.example.com",
      },
    });
    expect(isOriginAllowed(forwardedReq)).toBe(true);
  });
});

describe("isEventWindowOpen", () => {
  const cfg = {
    eventStartMs: Date.parse("2026-12-20T09:00:00+05:30"),
    eventEndMs: Date.parse("2026-12-20T18:00:00+05:30"),
  };

  it("returns false before eventStartMs", () => {
    expect(isEventWindowOpen(cfg, cfg.eventStartMs - 1)).toBe(false);
  });

  it("returns true at exact eventStartMs", () => {
    expect(isEventWindowOpen(cfg, cfg.eventStartMs)).toBe(true);
  });

  it("returns true inside the IST event window", () => {
    const midWindow = Date.parse("2026-12-20T13:30:00+05:30");
    expect(isEventWindowOpen(cfg, midWindow)).toBe(true);
  });

  it("returns false at exact eventEndMs", () => {
    expect(isEventWindowOpen(cfg, cfg.eventEndMs)).toBe(false);
  });

  it("returns false after eventEndMs", () => {
    expect(isEventWindowOpen(cfg, cfg.eventEndMs + 1)).toBe(false);
  });
});

describe("hashIp", () => {
  const secret = "test-secret-key-for-hmac";

  it("is deterministic within the same UTC day", async () => {
    const morning = Date.parse("2026-12-20T02:00:00Z");
    const night = Date.parse("2026-12-20T22:59:59Z");
    const h1 = await hashIp("203.0.113.10", secret, morning);
    const h2 = await hashIp("203.0.113.10", secret, night);

    expect(h1).toBe(h2);
    expect(h1).toMatch(/^[0-9a-f]{24}$/);
  });

  it("differs across UTC days and across IPs", async () => {
    const day1 = Date.parse("2026-12-20T23:59:59Z");
    const day2 = Date.parse("2026-12-21T00:00:00Z");

    const hDay1 = await hashIp("203.0.113.10", secret, day1);
    const hDay2 = await hashIp("203.0.113.10", secret, day2);
    const hOtherIp = await hashIp("203.0.113.11", secret, day1);

    expect(hDay1).not.toBe(hDay2);
    expect(hDay1).not.toBe(hOtherIp);
  });
});

describe("readBoundedJsonBody", () => {
  it("returns 415 for non-JSON content-type", async () => {
    const req = new Request("https://quiz.example.com/api/check", {
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: JSON.stringify({ qid: "A1", answer: "1" }),
    });
    expect(await readBoundedJsonBody(req, 512)).toEqual({ ok: false, status: 415 });
  });

  it("returns 413 when body exceeds 512B or 1KB limit", async () => {
    const over512 = JSON.stringify({ pad: "a".repeat(510) });
    const req512 = new Request("https://quiz.example.com/api/check", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: over512,
    });
    expect(await readBoundedJsonBody(req512, 512)).toEqual({ ok: false, status: 413 });

    const over1kb = JSON.stringify({ pad: "b".repeat(1020) });
    const req1kb = new Request("https://quiz.example.com/api/submit", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: over1kb,
    });
    expect(await readBoundedJsonBody(req1kb, 1024)).toEqual({ ok: false, status: 413 });
  });

  it("returns 400 for malformed JSON", async () => {
    const req = new Request("https://quiz.example.com/api/check", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{bad json",
    });
    expect(await readBoundedJsonBody(req, 512)).toEqual({ ok: false, status: 400 });
  });

  it("returns parsed data for valid JSON within limit", async () => {
    const payload = { qid: "A1", answer: "42" };
    const req = new Request("https://quiz.example.com/api/check", {
      method: "POST",
      headers: { "content-type": "application/json; charset=utf-8" },
      body: JSON.stringify(payload),
    });
    expect(await readBoundedJsonBody(req, 512)).toEqual({ ok: true, data: payload });
  });
});

describe("InMemoryStore retry & recovery flow", () => {
  it("allows code recovery, Attempt 1, Attempt 2 with feedback, and blocks Attempt 3", async () => {
    const store = new InMemoryStore();
    await store.registerStudent({
      name: "Arjun Kumar",
      rollNumber: "24CSE042",
      year: "II",
      department: "CSE",
      section: "A",
      attending: "Yes",
      accessCode: "A7K9P2QX",
      registeredAt: Date.now(),
    });

    const reg = await store.getRegistrationByRoll("24CSE042");
    expect(reg?.accessCode).toBe("A7K9P2QX");

    // Attempt 1 succeeds without feedback
    const a1 = await store.redeemAccessCode("24CSE042", "A7K9P2QX");
    expect(a1).toEqual({ ok: true, name: "Arjun Kumar", attemptNumber: 1 });
    await store.recordAttemptCompleted("A7K9P2QX", 1);

    // Attempt 2 requires feedback
    const a2Missing = await store.redeemAccessCode("24CSE042", "A7K9P2QX");
    expect(a2Missing).toEqual({ ok: false, reason: "reattempt_feedback_required" });

    // Attempt 2 succeeds with feedback
    const a2Ok = await store.redeemAccessCode("24CSE042", "A7K9P2QX", "Internet disconnected during question 5");
    expect(a2Ok).toEqual({ ok: true, name: "Arjun Kumar", attemptNumber: 2 });
    await store.recordAttemptCompleted("A7K9P2QX", 2);

    // Attempt 3 is blocked
    const a3 = await store.redeemAccessCode("24CSE042", "A7K9P2QX", "Trying a third time");
    expect(a3).toEqual({ ok: false, reason: "max_attempts_reached" });
  });

  it("enforces Round 1 completion before allowing Round 2, and allows Round 2 once", async () => {
    const store = new InMemoryStore();
    await store.registerStudent({
      name: "Priya S",
      rollNumber: "24ECE019",
      year: "II",
      department: "ECE",
      section: "B",
      attending: "Yes",
      accessCode: "B8M4Q7RZ",
      registeredAt: Date.now(),
    });

    // Blocked before Round 1 attempt is completed
    const beforeR1 = await store.redeemRound2AccessCode("24ECE019", "B8M4Q7RZ");
    expect(beforeR1).toEqual({ ok: false, reason: "round1_required" });

    // Complete Round 1 Attempt 1
    const r1Start = await store.redeemAccessCode("24ECE019", "B8M4Q7RZ");
    expect(r1Start).toEqual({ ok: true, name: "Priya S", attemptNumber: 1 });
    await store.recordAttemptCompleted("B8M4Q7RZ", 1);

    // Round 2 now allowed once
    const r2Ok = await store.redeemRound2AccessCode("24ECE019", "B8M4Q7RZ");
    expect(r2Ok).toEqual({ ok: true, name: "Priya S" });
    await store.recordRound2Completed("B8M4Q7RZ");

    // Second Round 2 attempt is blocked
    const r2Again = await store.redeemRound2AccessCode("24ECE019", "B8M4Q7RZ");
    expect(r2Again).toEqual({ ok: false, reason: "already_used" });
  });
});
