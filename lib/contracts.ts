import { z } from "zod";
import { MAX_TOTAL_MS, MIN_TOTAL_MS } from "../shared/constants.js";
import { cleanDisplayName, DISPLAY_NAME_REGEX } from "./validate.js";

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
  qid: z.string().regex(/^[A-E][1-6]$/),
  answer: CheckAnswerSchema,
});

export const SubmitRequestSchema = z.object({
  name: z
    .string()
    .transform((s) => cleanDisplayName(s))
    .refine((s) => s.length >= 2 && s.length <= 24 && DISPLAY_NAME_REGEX.test(s), {
      message: "Invalid display name",
    }),
  totalMs: z.number().int().min(MIN_TOTAL_MS).max(MAX_TOTAL_MS),
});

export const CheckResponseSchema = z.object({
  correct: z.boolean(),
  points: z.number().int().min(0),
  feedback: z.string(),
  correctOptionId: z.string().optional(),
  correctValue: z.number().optional(),
});

export const SubmitResponseSchema = z.object({
  score: z.number().int().min(0).max(140),
  correct: z.number().int().min(0).max(23),
  rank: z.number().int().min(1),
  submittedAt: z.number().int().positive(),
  totalMs: z.number().int().min(MIN_TOTAL_MS).max(MAX_TOTAL_MS),
});
