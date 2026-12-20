import { describe, expect, it } from "vitest";
import { InMemoryStore } from "../lib/store.js";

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
});
