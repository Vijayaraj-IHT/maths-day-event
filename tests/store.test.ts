import { describe, expect, it } from "vitest";
import { generateAccessCode, InMemoryStore } from "../lib/store.js";

describe("leaderboard store", () => {
  it("orders by score desc, then earlier submittedAt first", async () => {
    const store = new InMemoryStore();
    await store.commitSubmission({
      sid: "sid:late-120",
      name: "Bob",
      score: 120,
      correct: 20,
      totalMs: 180_000,
      submittedAt: 1_797_750_002_000,
    });
    await store.commitSubmission({
      sid: "sid:early-120",
      name: "Alice",
      score: 120,
      correct: 20,
      totalMs: 210_000,
      submittedAt: 1_797_750_001_000,
    });
    await store.commitSubmission({
      sid: "sid:top-140",
      name: "Carol",
      score: 140,
      correct: 23,
      totalMs: 240_000,
      submittedAt: 1_797_750_005_000,
    });

    const top = await store.top(10);
    expect(top.map((e) => e.name)).toEqual(["Carol", "Alice", "Bob"]);
  });

  it("enforces single-use jti replay guard", async () => {
    const store = new InMemoryStore();
    expect(await store.markUsed("attempt-1")).toBe(true);
    expect(await store.markUsed("attempt-1")).toBe(false);
  });

  it("enforces unique roll numbers and single-use 8-character access codes", async () => {
    const store = new InMemoryStore();
    const code = generateAccessCode();
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);

    const first = await store.registerStudent({
      name: "Alice",
      rollNumber: "23CSE001",
      year: "II",
      department: "CSE",
      section: "A",
      attending: "Yes",
      accessCode: code,
      registeredAt: Date.now(),
    });
    expect(first).toEqual({ ok: true });

    const duplicate = await store.registerStudent({
      name: "Alice Clone",
      rollNumber: "23CSE001",
      year: "II",
      department: "CSE",
      section: "A",
      attending: "Yes",
      accessCode: generateAccessCode(),
      registeredAt: Date.now(),
    });
    expect(duplicate).toEqual({ ok: false, reason: "duplicate_roll" });

    const redeemed = await store.redeemAccessCode("23CSE001", code);
    expect(redeemed).toEqual({ ok: true, name: "Alice" });

    const replay = await store.redeemAccessCode("23CSE001", code);
    expect(replay).toEqual({ ok: false, reason: "already_used" });
  });
});
