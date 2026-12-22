import { TriageError } from "../core/errors.js";
import { assertNoSecretLeak, redactMessage } from "../core/redactor.js";
import { resolveTriage, summarizeBugIncidents } from "../core/resolver.js";
import {
  type CheckpointEntry,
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
    undefined,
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
  resumedEntries = [],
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
    entry: CheckpointEntry,
  ) => void | Promise<void>;
  resumedEntries?: CheckpointEntry[];
}): Promise<TriageOutput> {
  const ticketIds = new Set(tickets.map((ticket) => ticket.ticket_id));
  const completedMap = new Map<string, CheckpointEntry>();
  for (const entry of resumedEntries) {
    if (ticketIds.has(entry.record.ticket_id))
      completedMap.set(entry.record.ticket_id, entry);
  }
  let completed = completedMap.size;
  const pending = tickets.filter(
    (ticket) => !completedMap.has(ticket.ticket_id),
  );
  await runWithConcurrency(
    pending,
    async (ticket) => {
      const result = await triageSingleTicket(
        ticket,
        guideMarkdown,
        llmClient,
        signal,
      );
      const entry: CheckpointEntry = {
        record: toTriageRecord(result),
        usage: result.usage,
        model: result.model,
      };
      completedMap.set(ticket.ticket_id, entry);
      completed += 1;
      await onTicketDone?.(
        completed,
        tickets.length,
        ticket.ticket_id,
        entry.record,
        entry,
      );
      return entry;
    },
    concurrency,
    delayMs,
    signal,
  );
  const orderedEntries = tickets.map((ticket) =>
    completedMap.get(ticket.ticket_id),
  );
  const entries = orderedEntries.filter(
    (entry): entry is CheckpointEntry => entry !== undefined,
  );
  const records = entries.map((entry) => entry.record);
  return {
    meta: {
      generated_at: clock().toISOString(),
      model: entries[0]?.model ?? "unknown",
      prompt_version: "v2-hybrid-checklist",
      total_tickets: records.length,
      total_input_tokens: entries.reduce((n, r) => n + r.usage.inputTokens, 0),
      total_output_tokens: entries.reduce(
        (n, r) => n + r.usage.outputTokens,
        0,
      ),
      total_cost_usd: entries.reduce((n, r) => n + r.usage.costUsd, 0),
      bug_summary: summarizeBugIncidents(records),
    },
    tickets: records,
  };
}
