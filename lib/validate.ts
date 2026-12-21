import { MAX_TOTAL_MS, MIN_TOTAL_MS } from "../shared/constants.js";

export const DISPLAY_NAME_REGEX = /^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,23}$/u;
export const ROLL_NUMBER_REGEX = /^[A-Z0-9][A-Z0-9-]{3,19}$/;
export const DEPARTMENT_REGEX = /^[\p{L}\p{N}][\p{L}\p{N} &._-]{1,39}$/u;
export const ACCESS_CODE_REGEX = /^[A-HJ-NP-Z2-9]{8}$/;

export function cleanDisplayName(raw: string): string {
  return raw
    .normalize("NFKC")
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .trim();
}

export function normalizeRollNumber(raw: string): string {
  return raw
    .normalize("NFKC")
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .trim()
    .toUpperCase();
}

export function normalizeAccessCode(raw: string): string {
  return raw
    .normalize("NFKC")
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .trim()
    .toUpperCase();
}

export function validateDisplayName(raw: unknown): { ok: true; value: string } | { ok: false } {
  if (typeof raw !== "string") return { ok: false };
  const cleaned = cleanDisplayName(raw);
  if (cleaned.length < 2 || cleaned.length > 24) return { ok: false };
  if (!DISPLAY_NAME_REGEX.test(cleaned)) return { ok: false };
  return { ok: true, value: cleaned };
}

export function validateRollNumber(raw: unknown): { ok: true; value: string } | { ok: false } {
  if (typeof raw !== "string") return { ok: false };
  const cleaned = normalizeRollNumber(raw);
  if (!ROLL_NUMBER_REGEX.test(cleaned)) return { ok: false };
  return { ok: true, value: cleaned };
}

export function validateTotalMs(raw: unknown): raw is number {
  return (
    typeof raw === "number" &&
    Number.isInteger(raw) &&
    raw >= MIN_TOTAL_MS &&
    raw <= MAX_TOTAL_MS
  );
}

export async function readBoundedJsonBody(
  req: Request,
  maxBytes: number
): Promise<{ ok: true; data: unknown } | { ok: false; status: 400 | 413 | 415 }> {
  const ct = req.headers.get("content-type") || "";
  if (!ct.toLowerCase().includes("application/json")) {
    return { ok: false, status: 415 };
  }

  const contentLength = req.headers.get("content-length");
  if (contentLength && Number(contentLength) > maxBytes) {
    return { ok: false, status: 413 };
  }

  const buf = await req.arrayBuffer();
  if (buf.byteLength > maxBytes) {
    return { ok: false, status: 413 };
  }

  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(buf);
    return { ok: true, data: JSON.parse(text) };
  } catch {
    return { ok: false, status: 400 };
  }
}
