import { z } from "zod";
const blankNull = z.preprocess(
  (v) => (v === "" || v === undefined ? null : v),
  z.coerce.number().int().positive().nullable(),
);
export const TicketRowSchema = z.object({
  ticket_id: z.string().min(1),
  created_at: z.string().min(1),
  customer_name: z.string().min(1),
  customer_email: z.string().min(1),
  store_name: z.string().min(1),
  platform: z.string().min(1),
  supplier: z.string().min(1),
  store_status: z.enum(["connected", "disconnected"]),
  products_in_monitoring: z.coerce.number().int().nonnegative(),
  plan_product_limit: z.coerce.number().int().nonnegative(),
  product_variants: blankNull,
  error_shown: z.preprocess(
    (v) => (v === "" || v === undefined ? null : v),
    z.string().nullable(),
  ),
  assigned_agent: z.string().min(1),
  message: z.string().min(1),
});
export type TicketRow = z.infer<typeof TicketRowSchema>;
export const LlmModifiersSchema = z.object({
  isBilling: z.boolean(),
  reconnectAttemptsExhausted: z.boolean(),
  isVague: z.boolean(),
  language: z
    .string()
    .transform((value) => {
      const trimmed = value.trim();
      const parts = trimmed.split("-");
      if (parts.length > 2) return trimmed;
      const [language, region] = parts;
      return region === undefined
        ? (language?.toLowerCase() ?? trimmed)
        : `${language?.toLowerCase() ?? ""}-${region.toUpperCase()}`;
    })
    .pipe(z.string().regex(/^[a-z]{2}(-[A-Z]{2})?$/)),
  draftReply: z.string(),
  internalNote: z.string(),
});
export type LlmModifiers = z.infer<typeof LlmModifiersSchema>;
export const LlmUsageSchema = z.object({
  inputTokens: z.number().int().nonnegative(),
  outputTokens: z.number().int().nonnegative(),
  costUsd: z.number().nonnegative(),
});
export const LlmTriageResponseSchema = z.object({
  modifiers: LlmModifiersSchema,
  usage: LlmUsageSchema,
  model: z.string().min(1),
});
export type LlmTriageResponse = z.infer<typeof LlmTriageResponseSchema>;
export const TriageRecordSchema = z.object({
  ticket_id: z.string(),
  created_at: z.string(),
  store_name: z.string(),
  platform: z.string(),
  supplier: z.string(),
  store_status: z.string(),
  products_in_monitoring: z.number(),
  plan_product_limit: z.number(),
  product_variants: z.number().nullable(),
  error_shown: z.string().nullable(),
  assigned_agent: z.string(),
  sanitized_message: z.string(),
  redactions_applied: z.array(z.string()),
  issueTypes: z.array(z.string()),
  issueTypeKey: z.string(),
  whoActs: z.string(),
  guideLinesUsed: z.array(z.string()),
  ...LlmModifiersSchema.shape,
});
export type TriageRecord = z.infer<typeof TriageRecordSchema>;
export const CheckpointEntrySchema = z.object({
  record: TriageRecordSchema,
  usage: LlmUsageSchema,
  model: z.string().min(1),
});
export type CheckpointEntry = z.infer<typeof CheckpointEntrySchema>;
export const BugSummarySchema = z.object({
  count: z.number(),
  earliestCreatedAt: z.string().nullable(),
  errorCounts: z.record(z.number()),
  sampleTicketIds: z.array(z.string()),
});
export const TriageOutputSchema = z.object({
  meta: z.object({
    generated_at: z.string(),
    model: z.string(),
    prompt_version: z.string(),
    total_tickets: z.number(),
    total_input_tokens: z.number(),
    total_output_tokens: z.number(),
    total_cost_usd: z.number(),
    bug_summary: BugSummarySchema,
  }),
  tickets: z.array(TriageRecordSchema),
});
export type TriageOutput = z.infer<typeof TriageOutputSchema>;
