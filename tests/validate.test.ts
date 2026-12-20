import { describe, expect, it } from "vitest";
import { CheckRequestSchema, SubmitRequestSchema } from "../lib/contracts.js";
import { validateDisplayName, validateTotalMs } from "../lib/validate.js";

describe("input validation", () => {
  it("rejects XSS and malformed display names", () => {
    const badNames = [
      "",
      "A",
      "<script>alert(1)</script>",
      "<img onerror=alert(1)>",
      "A".repeat(25),
      "   ",
      "-leading-dash",
      "bad/slash",
    ];
    for (const name of badNames) {
      expect(validateDisplayName(name).ok).toBe(false);
      expect(SubmitRequestSchema.safeParse({ name, totalMs: 120_000 }).success).toBe(false);
    }
  });

  it("accepts clean display names", () => {
    const goodNames = ["Alice", "Dr. Vijay_R", "Arjun-K 01", "Deepak Mepco"];
    for (const name of goodNames) {
      expect(validateDisplayName(name).ok).toBe(true);
      expect(SubmitRequestSchema.safeParse({ name, totalMs: 120_000 }).success).toBe(true);
    }
  });

  it("enforces totalMs bounds [60_000, 1_000_000]", () => {
    expect(validateTotalMs(5000)).toBe(false);
    expect(validateTotalMs(59_999)).toBe(false);
    expect(validateTotalMs(60_000)).toBe(true);
    expect(validateTotalMs(1_000_000)).toBe(true);
    expect(validateTotalMs(1_000_001)).toBe(false);
    expect(validateTotalMs(120_000.5)).toBe(false);
  });

  it("validates CheckRequestSchema and rejects extra/bad shapes", () => {
    expect(
      CheckRequestSchema.safeParse({
        qid: "A1",
        answer: { kind: "option", optionId: "opt-c" },
      }).success
    ).toBe(true);

    expect(
      CheckRequestSchema.safeParse({
        qid: "Z9",
        answer: { kind: "option", optionId: "opt-a" },
      }).success
    ).toBe(false);
  });
});
