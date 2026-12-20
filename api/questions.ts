import { PUBLIC_QUESTIONS } from "../lib/questions-public.js";
import { jsonResponse, withSecurity } from "../lib/security.js";

export const GET = withSecurity(
  {
    route: "questions",
    method: "GET",
    rateLimitPerMin: 30,
    requireEventOpen: true,
  },
  async () => {
    return jsonResponse({ questions: PUBLIC_QUESTIONS });
  }
);
