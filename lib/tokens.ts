import { PROGRESS_TTL_SEC } from "../shared/constants.js";

export interface ProgressClaims {
  jti: string;
  n: number;
  exp: number;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]!);
  }
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(str: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(str)) return null;
  const pad = str.length % 4 === 0 ? "" : "=".repeat(4 - (str.length % 4));
  const b64 = str.replace(/-/g, "+").replace(/_/g, "/") + pad;
  try {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      out[i] = bin.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i]! ^ b[i]!;
  }
  return diff === 0;
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

export async function issueProgressToken(
  claims: Omit<ProgressClaims, "exp"> & { exp?: number },
  secret: string,
  nowSec = Math.floor(Date.now() / 1000)
): Promise<string> {
  const fullClaims: ProgressClaims = {
    jti: claims.jti,
    n: claims.n,
    exp: claims.exp ?? nowSec + PROGRESS_TTL_SEC,
  };
  const payload = toBase64Url(encoder.encode(JSON.stringify(fullClaims)));
  const key = await importHmacKey(secret);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(payload)));
  return `${payload}.${toBase64Url(sig)}`;
}

export async function verifyProgressToken(
  token: string,
  secret: string,
  nowSec = Math.floor(Date.now() / 1000)
): Promise<ProgressClaims | null> {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payload, sigB64] = parts;
  if (!payload || !sigB64) return null;

  const sigBytes = fromBase64Url(sigB64);
  const payloadBytes = fromBase64Url(payload);
  if (!sigBytes || !payloadBytes) return null;

  const key = await importHmacKey(secret);
  const expected = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(payload)));
  if (!constantTimeEqual(sigBytes, expected)) return null;

  try {
    const parsed = JSON.parse(decoder.decode(payloadBytes)) as Partial<ProgressClaims>;
    if (
      typeof parsed.jti !== "string" ||
      parsed.jti.length < 8 ||
      typeof parsed.n !== "number" ||
      !Number.isInteger(parsed.n) ||
      parsed.n < 0 ||
      parsed.n > 23 ||
      typeof parsed.exp !== "number" ||
      parsed.exp <= nowSec
    ) {
      return null;
    }
    return parsed as ProgressClaims;
  } catch {
    return null;
  }
}

export function parseCookies(cookieHeader: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(";")) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    const k = part.slice(0, eq).trim();
    const v = part.slice(eq + 1).trim();
    if (k) out[k] = v;
  }
  return out;
}

export function serializeProgressCookie(token: string, isSecure = true): string {
  const attrs = [
    `progress=${token}`,
    "HttpOnly",
    "SameSite=Strict",
    "Path=/api",
    `Max-Age=${PROGRESS_TTL_SEC}`,
  ];
  if (isSecure) attrs.splice(2, 0, "Secure");
  return attrs.join("; ");
}
