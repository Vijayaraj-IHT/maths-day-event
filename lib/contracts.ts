import { z } from "zod";
import { MAX_TOTAL_MS, MIN_TOTAL_MS } from "../shared/constants.js";
import {
  ACCESS_CODE_REGEX,
  cleanDisplayName,
  DEPARTMENT_REGEX,
  DISPLAY_NAME_REGEX,
  normalizeAccessCode,
  normalizeRollNumber,
  ROLL_NUMBER_REGEX,
} from "./validate.js";

export const RegisterRequestSchema = z.object({
  name: z
    .string()
    .transform((s) => cleanDisplayName(s))
    .refine((s) => s.length >= 2 && s.length <= 24 && DISPLAY_NAME_REGEX.test(s), {
      message: "Invalid student name",
    }),
  rollNumber: z
    .string()
    .transform((s) => normalizeRollNumber(s))
    .refine((s) => ROLL_NUMBER_REGEX.test(s), {
      message: "Invalid roll number",
    }),
  year: z.enum(["I", "II", "III", "IV"]),
  department: z
    .string()
    .transform((s) => cleanDisplayName(s))
    .refine((s) => DEPARTMENT_REGEX.test(s), {
      message: "Invalid department",
    }),
  section: z.enum(["A", "B", "C"]),
  attending: z.enum(["Yes", "No"]),
});

export const StartRequestSchema = z.object({
  rollNumber: z
    .string()
    .transform((s) => normalizeRollNumber(s))
    .refine((s) => ROLL_NUMBER_REGEX.test(s), {
      message: "Invalid roll number",
    }),
  code: z
    .string()
    .transform((s) => normalizeAccessCode(s))
    .refine((s) => ACCESS_CODE_REGEX.test(s), {
      message: "Invalid access code",
    }),
  reattemptFeedback: z
    .string()
    .trim()
    .min(10, "Please explain why you are attempting again (at least 10 characters)")
    .max(300, "Feedback must be under 300 characters")
    .optional(),
});

export const RecoverCodeRequestSchema = z.object({
  rollNumber: z
    .string()
    .transform((s) => normalizeRollNumber(s))
    .refine((s) => ROLL_NUMBER_REGEX.test(s), {
      message: "Invalid roll number",
    }),
  name: z.string().trim().min(1).max(60),
});

export const CheckAnswerSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("option"),
    optionId: z.string().min(1).max(32),
  }),
  z.object({
    kind: z.literal("value"),
    value: z.number().finite().int().min(-1_000_000).max(1_000_000),
  }),
  z.object({
    kind: z.literal("timeout"),
  }),
]);

export const CheckRequestSchema = z.object({
  qid: z.string().regex(/^(?:[A-E](?:[1-9]|10)|R(?:[1-9]|1[0-5]))$/),
  answer: CheckAnswerSchema,
});

export const SubmitRequestSchema = z.object({
  totalMs: z.number().int().min(MIN_TOTAL_MS).max(MAX_TOTAL_MS),
});
