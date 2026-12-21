import { PUBLIC_QUESTIONS } from "../lib/questions-public.js";
import { errorResponse, jsonResponse, withSecurity } from "../lib/security.js";
import { parseCookies, verifyProgressToken } from "../lib/tokens.js";

export const GET = withSecurity(
  {
    route: "questions",
    method: "GET",
    rateLimitPerMin: 30,
    requireEventOpen: true,
  },
  async ({ req, cfg }) => {
    const rawToken = parseCookies(req.headers.get("cookie"))["progress"];
    if (!rawToken) {
      return errorResponse("access_code_required", 403);
    }
    const claims = await verifyProgressToken(rawToken, cfg.tokenSecret);
    if (!claims) {
      return errorResponse("access_code_required", 403);
    }
    return jsonResponse({ questions: PUBLIC_QUESTIONS });
  }
);
