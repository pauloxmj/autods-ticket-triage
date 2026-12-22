import { TriageError } from "../core/errors.js";
import { assertNoSecretLeak, redactMessage } from "../core/redactor.js";
import { resolveTriage, summarizeBugIncidents } from "../core/resolver.js";
import {
  LlmTriageResponseSchema,
  type TicketRow,
  type TriageOutput,
  type TriageRecord,
} from "../core/schemas.js";
import { extractDeterministicSignals } from "../core/signals.js";
import type { LlmClient } from "../llm/types.js";
import { CONCURRENCY, runWithConcurrency, withRetry } from "./withRetry.js";

async function triageSingleTicket(
  ticket: TicketRow,
  guideMarkdown: string,
  llmClient: LlmClient,
  signal?: AbortSignal,
) {
  const redacted = redactMessage(ticket.message);
  const signals = extractDeterministicSignals(ticket);
  const response = await withRetry(
    () =>
      llmClient.triageTicket(
        {
          ticket_id: ticket.ticket_id,
          store_name: ticket.store_name,
          platform: ticket.platform,
          supplier: ticket.supplier,
          store_status: ticket.store_status,
          products_in_monitoring: ticket.products_in_monitoring,
          plan_product_limit: ticket.plan_product_limit,
          product_variants: ticket.product_variants,
          error_shown: ticket.error_shown,
          sanitizedMessage: redacted.sanitizedMessage,
          guideMarkdown,
          deterministicSignals: signals,
          redactionsApplied: redacted.redactionsApplied,
        },
        signal,
      ),
    4,
    undefined,
    undefined,
    signal,
  );
  const parsed = LlmTriageResponseSchema.safeParse(response);
  if (!parsed.success)
    throw new TriageError("SCHEMA_INVALID", parsed.error.message);
  const { modifiers, usage, model } = parsed.data;
  assertNoSecretLeak(modifiers.draftReply, redacted.redactedTokens);
  assertNoSecretLeak(modifiers.internalNote, redacted.redactedTokens);
  return {
    ticket,
    redacted,
    modifiers,
    usage,
    model,
    resolved: resolveTriage(signals, modifiers),
  };
}

function toTriageRecord(
  result: Awaited<ReturnType<typeof triageSingleTicket>>,
): TriageRecord {
  const { ticket, redacted, modifiers, resolved } = result;
  return {
    ticket_id: ticket.ticket_id,
    created_at: ticket.created_at,
    store_name: ticket.store_name,
    platform: ticket.platform,
    supplier: ticket.supplier,
    store_status: ticket.store_status,
    products_in_monitoring: ticket.products_in_monitoring,
    plan_product_limit: ticket.plan_product_limit,
    product_variants: ticket.product_variants,
    error_shown: ticket.error_shown,
    assigned_agent: ticket.assigned_agent,
    sanitized_message: redacted.sanitizedMessage,
    redactions_applied: redacted.redactionsApplied,
    ...resolved,
    ...modifiers,
  };
}

export async function runTriagePipeline({
  tickets,
  guideMarkdown,
  llmClient,
  clock,
  concurrency = CONCURRENCY,
  delayMs = 0,
  signal,
  onTicketDone,
}: {
  tickets: TicketRow[];
  guideMarkdown: string;
  llmClient: LlmClient;
  clock: () => Date;
  concurrency?: number;
  delayMs?: number;
  signal?: AbortSignal;
  onTicketDone?: (
    completed: number,
    total: number,
    ticketId: string,
    record: TriageRecord,
  ) => void | Promise<void>;
}): Promise<TriageOutput> {
  let completed = 0;
  const results = await runWithConcurrency(
    tickets,
    async (ticket) => {
      const result = await triageSingleTicket(
        ticket,
        guideMarkdown,
        llmClient,
        signal,
      );
      completed += 1;
      await onTicketDone?.(
        completed,
        tickets.length,
        ticket.ticket_id,
        toTriageRecord(result),
      );
      return result;
    },
    concurrency,
    delayMs,
    signal,
  );
  const records = results.map(toTriageRecord);
  return {
    meta: {
      generated_at: clock().toISOString(),
      model: results[0]?.model ?? "unknown",
      prompt_version: "v2-hybrid-checklist",
      total_tickets: records.length,
      total_input_tokens: results.reduce((n, r) => n + r.usage.inputTokens, 0),
      total_output_tokens: results.reduce(
        (n, r) => n + r.usage.outputTokens,
        0,
      ),
      total_cost_usd: results.reduce((n, r) => n + r.usage.costUsd, 0),
      bug_summary: summarizeBugIncidents(records),
    },
    tickets: records,
  };
}
