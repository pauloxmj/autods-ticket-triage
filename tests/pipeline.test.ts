import { existsSync, readFileSync } from "node:fs";
import { parse } from "csv-parse/sync";
import { describe, expect, it, vi } from "vitest";
import { runTriagePipeline } from "../src/cli/pipeline.js";
import { parseCheckpointLines } from "../src/cli/runTriage.js";
import { evaluateAgainstLeadLabels } from "../src/core/evaluator.js";
import {
  type CheckpointEntry,
  type TicketRow,
  TicketRowSchema,
} from "../src/core/schemas.js";
import { StubLlmClient } from "../src/llm/stubClient.js";
import type { LlmTriageInput } from "../src/llm/types.js";

function makeTicket(
  ticket_id: string,
  overrides: Partial<TicketRow> = {},
): TicketRow {
  return TicketRowSchema.parse({
    ticket_id,
    created_at: "2027-01-12 09:00",
    customer_name: "Synthetic Customer",
    customer_email: `${ticket_id.toLowerCase()}@example.test`,
    store_name: `Store ${ticket_id}`,
    platform: "Shopify",
    supplier: "CJ",
    store_status: "connected",
    products_in_monitoring: 2,
    plan_product_limit: 10,
    product_variants: null,
    error_shown: null,
    assigned_agent: "Agent A",
    message: "Please help with my store.",
    ...overrides,
  });
}

function only<T>(items: T[]): T {
  const item = items[0];
  if (item === undefined) throw new Error("Expected one test item.");
  return item;
}

describe("offline pipeline", () => {
  it("resumes completed tickets, preserves input order, and aggregates usage", async () => {
    const tickets = [makeTicket("T-1"), makeTicket("T-2"), makeTicket("T-3")];
    const base = await runTriagePipeline({
      tickets: [only(tickets)],
      guideMarkdown: "",
      llmClient: new StubLlmClient(),
      clock: () => new Date("2027-01-12T00:00:00Z"),
    });
    const resumed: CheckpointEntry = {
      record: only(base.tickets),
      usage: { inputTokens: 7, outputTokens: 3, costUsd: 0.2 },
      model: "resume-model",
    };
    const triageTicket = vi.fn(async (_input: LlmTriageInput) => ({
      modifiers: {
        isBilling: false,
        reconnectAttemptsExhausted: false,
        isVague: false,
        language: "en",
        draftReply: "Thanks.",
        internalNote: "Review.",
      },
      usage: { inputTokens: 11, outputTokens: 5, costUsd: 0.4 },
      model: "new-model",
    }));
    const result = await runTriagePipeline({
      tickets,
      guideMarkdown: "",
      llmClient: { triageTicket },
      resumedEntries: [resumed],
      clock: () => new Date("2027-01-12T00:00:00Z"),
    });
    expect(triageTicket.mock.calls.map(([input]) => input.ticket_id)).toEqual([
      "T-2",
      "T-3",
    ]);
    expect(result.tickets.map((ticket) => ticket.ticket_id)).toEqual([
      "T-1",
      "T-2",
      "T-3",
    ]);
    expect(result.meta.total_input_tokens).toBe(29);
    expect(result.meta.total_output_tokens).toBe(13);
    expect(result.meta.total_cost_usd).toBeCloseTo(1);
  });

  it("parses checkpoint entries, legacy records, duplicates, and truncated lines", async () => {
    const generated = await runTriagePipeline({
      tickets: [makeTicket("T-CP")],
      guideMarkdown: "",
      llmClient: new StubLlmClient(),
      clock: () => new Date("2027-01-12T00:00:00Z"),
    });
    const record = only(generated.tickets);
    const first: CheckpointEntry = {
      record,
      usage: { inputTokens: 1, outputTokens: 2, costUsd: 0.1 },
      model: "first",
    };
    const latest: CheckpointEntry = {
      ...first,
      usage: { inputTokens: 9, outputTokens: 8, costUsd: 0.7 },
      model: "latest",
    };
    const parsed = parseCheckpointLines(
      [
        JSON.stringify(first),
        JSON.stringify(record),
        JSON.stringify(latest),
        "{truncated",
      ].join("\n"),
      "fallback-model",
    );
    expect(parsed.entries).toHaveLength(1);
    expect(parsed.entries[0]).toEqual(latest);
    expect(parsed.legacyCount).toBe(1);
    expect(parsed.skippedLines).toBe(1);
  });

  it("redacts synthetic secrets, aggregates incidents, and evaluates labels", async () => {
    const tickets = [
      makeTicket("T-SECRET", {
        message:
          "Card 4111 1111 1111 1111 exp 12/29 CVV 123 CVC 456; api key is abc123token FAKEKEY-test; username owner@store, password Summer2027!; call +1 (415) 555-0142.",
      }),
      makeTicket("T-TWO", {
        store_status: "disconnected",
        product_variants: 120,
        error_shown: "Too many variants",
      }),
      makeTicket("T-THREE", {
        store_status: "disconnected",
        products_in_monitoring: 11,
        error_shown: "Product unavailable at source",
      }),
      makeTicket("T-BUG-1", {
        error_shown: "Unexpected error (500)",
        product_variants: 100,
      }),
      makeTicket("T-BUG-2", {
        error_shown: "Unexpected error (500)",
      }),
      makeTicket("T-BILLING", {
        message: "I was charged twice; please refund the invoice.",
      }),
      makeTicket("T-RECONNECT", {
        store_status: "disconnected",
        message: "I reconnected the store twice already.",
      }),
    ];
    const result = await runTriagePipeline({
      tickets,
      guideMarkdown: "",
      llmClient: new StubLlmClient(),
      clock: () => new Date("2027-01-12T00:00:00Z"),
    });
    const serialized = JSON.stringify(result);
    for (const token of [
      "4111",
      "12/29",
      "CVV",
      "CVC",
      "123",
      "456",
      "abc123token",
      "FAKEKEY",
      "owner@store",
      "Summer2027",
      "415",
      "@example.test",
      "customer_email",
    ])
      expect(serialized).not.toContain(token);
    expect(result.meta.bug_summary.count).toBe(2);
    expect(result.meta.bug_summary.earliestCreatedAt).toBe("2027-01-12 09:00");
    expect(
      result.tickets.find((ticket) => ticket.ticket_id === "T-THREE")
        ?.issueTypes,
    ).toEqual(["store_disconnected", "supplier_removed", "plan_limit"]);
    expect(
      result.tickets.find((ticket) => ticket.ticket_id === "T-RECONNECT")
        ?.whoActs,
    ).toBe("agent");
    const evaluation = evaluateAgainstLeadLabels(result.tickets, [
      {
        ticket_id: "T-TWO",
        issue_type: "store_disconnected+variant_limit",
        who_acts: "customer",
      },
      {
        ticket_id: "T-BUG-1",
        issue_type: "platform_bug",
        who_acts: "dev",
      },
      {
        ticket_id: "T-BILLING",
        issue_type: "not_tech_billing",
        who_acts: "billing_team",
      },
    ]);
    expect(evaluation.combinedAccuracy).toBe(1);
  });

  it.skipIf(!existsSync("data/tickets.csv"))(
    "runs the local 200-ticket benchmark and matches its labels",
    async () => {
      const rows = parse(readFileSync("data/tickets.csv", "utf8"), {
        columns: true,
        skip_empty_lines: true,
      });
      const tickets = rows.map((row: unknown) => TicketRowSchema.parse(row));
      const result = await runTriagePipeline({
        tickets,
        guideMarkdown: readFileSync("data/product-issues-guide.md", "utf8"),
        llmClient: new StubLlmClient(),
        clock: () => new Date("2027-01-12T00:00:00Z"),
      });
      const serialized = JSON.stringify(result);
      for (const token of [
        "4111",
        "5555",
        "12/29",
        "CVV",
        "FAKEKEY",
        "Summer2027",
        "owner@store",
        "@example.com",
        "customer_email",
      ])
        expect(serialized).not.toContain(token);
      expect(result.tickets).toHaveLength(200);
      expect(result.meta.bug_summary.count).toBe(31);
      expect(result.meta.bug_summary.earliestCreatedAt).toBe(
        "2027-01-11 06:24",
      );
      const labels = parse(readFileSync("data/lead_labels.csv", "utf8"), {
        columns: true,
        skip_empty_lines: true,
      });
      expect(
        evaluateAgainstLeadLabels(result.tickets, labels).combinedAccuracy,
      ).toBe(1);
    },
  );
});
