import { RegisterRequestSchema } from "../lib/contracts.js";
import { errorResponse, jsonResponse, withSecurity } from "../lib/security.js";
import { syncRegistrationToSheet } from "../lib/sheets.js";
import { generateAccessCode, getRedisStore } from "../lib/store.js";
import type { StudentRegistration } from "../lib/types.js";
import { readBoundedJsonBody } from "../lib/validate.js";

const MAX_REGISTER_BYTES = 1024;

export const POST = withSecurity(
  {
    route: "register",
    method: "POST",
    rateLimitPerMin: 120,
    requireEventOpen: false,
  },
  async ({ req, cfg }) => {
    const bodyRes = await readBoundedJsonBody(req, MAX_REGISTER_BYTES);
    if (!bodyRes.ok) {
      return errorResponse("invalid_request", bodyRes.status === 413 ? 413 : 400);
    }

    const parsed = RegisterRequestSchema.safeParse(bodyRes.data);
    if (!parsed.success) {
      return errorResponse("invalid_request", 400);
    }

    const data = parsed.data;
    const accessCode = data.attending === "Yes" ? generateAccessCode() : "";
    const reg: StudentRegistration = {
      name: data.name,
      rollNumber: data.rollNumber,
      year: data.year,
      department: data.department,
      section: data.section,
      attending: data.attending,
      accessCode,
      registeredAt: Date.now(),
    };

    const store = getRedisStore(cfg.upstashRedisRestUrl, cfg.upstashRedisRestToken);
    const saved = await store.registerStudent(reg);
    if (!saved.ok) {
      return errorResponse("duplicate_roll_number", 409);
    }

    await syncRegistrationToSheet(cfg, reg);

    if (reg.attending === "Yes") {
      return jsonResponse({
        registered: true,
        attending: "Yes",
        rollNumber: reg.rollNumber,
        accessCode: reg.accessCode,
        quizUrl: "/quiz.html",
      });
    }

    return jsonResponse({
      registered: true,
      attending: "No",
      rollNumber: reg.rollNumber,
    });
  }
);
