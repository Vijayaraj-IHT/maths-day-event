import { describe, expect, it } from "vitest";
import { issueProgressToken, verifyProgressToken } from "../lib/tokens.js";

const SECRET = "test-secret-key-at-least-32-bytes-long-123456";

describe("HMAC progress tokens", () => {
  it("issues and verifies a valid token", async () => {
    const now = 1_700_000_000;
    const token = await issueProgressToken({ jti: "11111111-2222-3333-4444-555555555555", n: 5 }, SECRET, now);
    const claims = await verifyProgressToken(token, SECRET, now + 60);
    expect(claims).not.toBeNull();
    expect(claims?.n).toBe(5);
    expect(claims?.jti).toBe("11111111-2222-3333-4444-555555555555");
  });

  it("rejects forged payload or signature", async () => {
    const now = 1_700_000_000;
    const token = await issueProgressToken({ jti: "11111111-2222-3333-4444-555555555555", n: 1 }, SECRET, now);
    const [payload, sig] = token.split(".");

    const tamperedPayload = btoa(JSON.stringify({ jti: "11111111-2222-3333-4444-555555555555", n: 23, exp: now + 1800 }))
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");

    expect(await verifyProgressToken(`${tamperedPayload}.${sig}`, SECRET, now)).toBeNull();
    expect(await verifyProgressToken(`${payload}.tampered_sig`, SECRET, now)).toBeNull();
    expect(await verifyProgressToken(token, "wrong-secret-key-at-least-32-bytes-long", now)).toBeNull();
  });

  it("rejects expired tokens", async () => {
    const now = 1_700_000_000;
    const token = await issueProgressToken(
      { jti: "11111111-2222-3333-4444-555555555555", n: 3, exp: now + 10 },
      SECRET,
      now
    );
    expect(await verifyProgressToken(token, SECRET, now + 10)).toBeNull();
    expect(await verifyProgressToken(token, SECRET, now + 100)).toBeNull();
  });
});
