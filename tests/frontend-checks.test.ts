import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { PUBLIC_QUESTIONS } from "../lib/questions-public.js";
import { DISPLAY_NAME_REGEX, validateDisplayName } from "../lib/validate.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PUBLIC_DIR = path.join(ROOT, "public");

interface QuizSanitizeApi {
  escapeHtml(s: unknown): string;
  cleanName(raw: unknown): string;
  validateName(raw: unknown): { ok: boolean; error: string; value: string };
}

function collectFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFiles(full));
    } else if (entry.isFile()) {
      results.push(full);
    }
  }
  return results;
}

function loadSanitizeModule(): QuizSanitizeApi {
  const code = readFileSync(path.join(PUBLIC_DIR, "js", "sanitize.js"), "utf8");
  const win: { QUIZ_SANITIZE?: QuizSanitizeApi } = {};
  const init = new Function("window", code) as (w: { QUIZ_SANITIZE?: QuizSanitizeApi }) => void;
  init(win);
  if (!win.QUIZ_SANITIZE) {
    throw new Error("public/js/sanitize.js did not attach window.QUIZ_SANITIZE");
  }
  return win.QUIZ_SANITIZE;
}

describe("CSP compliance", () => {
  it("HTML pages contain zero inline <script> tags, <style> tags, or style= attributes", () => {
    for (const file of ["index.html", "quiz.html", "register.html"]) {
      const html = readFileSync(path.join(PUBLIC_DIR, file), "utf8");

      const scriptTags = html.match(/<script\b[^>]*>[\s\S]*?<\/script>/gi) ?? [];
      expect(scriptTags.length).toBeGreaterThan(0);
      for (const tag of scriptTags) {
        expect(tag).toMatch(/^<script\b[^>]*\bsrc\s*=\s*["'][^"']+["'][^>]*>\s*<\/script>$/i);
      }

      expect(html).not.toMatch(/<style\b/i);
      expect(html).not.toMatch(/\sstyle\s*=/i);
      expect(html).not.toMatch(/\son[a-z]+\s*=/i);
    }
  });

  it("vercel.json defines strict CSP without unsafe-inline or unsafe-eval", () => {
    const raw = readFileSync(path.join(ROOT, "vercel.json"), "utf8");
    const parsed = JSON.parse(raw) as {
      headers?: Array<{
        source?: string;
        headers?: Array<{ key?: string; value?: string }>;
      }>;
    };

    const allHeaders = (parsed.headers ?? []).flatMap((rule) => rule.headers ?? []);
    const cspHeader = allHeaders.find((h) => h.key?.toLowerCase() === "content-security-policy");
    expect(cspHeader).toBeDefined();

    const csp = cspHeader?.value ?? "";
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("style-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toContain("unsafe-inline");
    expect(csp).not.toContain("unsafe-eval");
  });
});

describe("zero answer-key leakage (R1)", () => {
  it("public/ files contain no answer-key definitions or explanation strings", () => {
    const textExtensions = new Set([".html", ".js", ".css", ".json", ".svg", ".txt"]);
    const publicFiles = collectFiles(PUBLIC_DIR).filter((f) =>
      textExtensions.has(path.extname(f).toLowerCase())
    );
    expect(publicFiles.length).toBeGreaterThan(0);

    const forbiddenPatterns: RegExp[] = [
      /\bANSWER_KEY\b/,
      /\bcorrectValue:\s*\d/,
      /\bcorrectOptionId:\s*["']/,
      /\bfeedback:\s*["']/,
      /16 \+ 9 \+ 4 \+ 1/,
    ];

    for (const filePath of publicFiles) {
      const content = readFileSync(filePath, "utf8");
      for (const pattern of forbiddenPatterns) {
        expect(content, `${path.relative(ROOT, filePath)} matched ${pattern}`).not.toMatch(pattern);
      }
    }
  });
});

describe("asset completeness", () => {
  it("every image referenced in PUBLIC_QUESTIONS exists under public/images/", () => {
    const images = PUBLIC_QUESTIONS.map((q) => q.image).filter(
      (img): img is string => typeof img === "string" && img.length > 0
    );
    expect(images).toHaveLength(12);

    for (const imgPath of images) {
      expect(imgPath).toMatch(/^\/images\/[^/]+\.png$/);
      const diskPath = path.join(PUBLIC_DIR, imgPath.slice(1));
      expect(existsSync(diskPath), `Missing image asset: ${imgPath}`).toBe(true);
      expect(statSync(diskPath).size).toBeGreaterThan(0);
    }
  });
});

describe("sanitization parity", () => {
  it("public/js/sanitize.js matches lib/validate.ts DISPLAY_NAME_REGEX for XSS payloads and Unicode names", () => {
    const sanitizeSrc = readFileSync(path.join(PUBLIC_DIR, "js", "sanitize.js"), "utf8");
    expect(sanitizeSrc).toContain(DISPLAY_NAME_REGEX.source);

    const sanitize = loadSanitizeModule();

    const xssAndBadNames = [
      "",
      "A",
      "   ",
      "<script>alert(1)</script>",
      "<img onerror=alert(1)>",
      '"><svg onload=alert(1)>',
      "javascript:alert(1)",
      "bob' OR '1'='1",
      "-leading-dash",
      ".leading-dot",
      "_leading-underscore",
      "bad/slash",
      "A".repeat(25),
      "\u0000\u0007\u001f",
    ];

    for (const name of xssAndBadNames) {
      expect(sanitize.validateName(name).ok, `sanitize accepted bad name: ${name}`).toBe(false);
      expect(validateDisplayName(name).ok, `server accepted bad name: ${name}`).toBe(false);
    }

    const validUnicodeNames = [
      "Alice",
      "Dr. Vijay_R",
      "Arjun-K 01",
      "Deepak Mepco",
      "Élodie",
      "José María",
      "Αλέξανδρος",
      "太郎 123",
    ];

    for (const name of validUnicodeNames) {
      const clientRes = sanitize.validateName(name);
      const serverRes = validateDisplayName(name);
      expect(clientRes.ok, `sanitize rejected valid name: ${name}`).toBe(true);
      expect(serverRes.ok, `server rejected valid name: ${name}`).toBe(true);
      if (serverRes.ok) {
        expect(clientRes.value).toBe(serverRes.value);
      }
    }

    expect(sanitize.escapeHtml(`<script>"&'</script>`)).toBe(
      "&lt;script&gt;&quot;&amp;&#39;&lt;/script&gt;"
    );
  });
});
