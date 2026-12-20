import { readFileSync } from "node:fs";
import { parse } from "csv-parse/sync";
import { describe, expect, it } from "vitest";
import { runTriagePipeline } from "../src/cli/pipeline.js";
import { evaluateAgainstLeadLabels } from "../src/core/evaluator.js";
import { TicketRowSchema } from "../src/core/schemas.js";
import { StubLlmClient } from "../src/llm/stubClient.js";
describe("offline pipeline", () => {
  it("processes 200 tickets without retaining secrets and matches the lead labels", async () => {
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
    expect(result.meta.bug_summary.earliestCreatedAt).toBe("2027-01-11 06:24");
    const labels = parse(readFileSync("data/lead_labels.csv", "utf8"), {
      columns: true,
      skip_empty_lines: true,
    });
    const evaluation = evaluateAgainstLeadLabels(result.tickets, labels);
    expect(evaluation.combinedAccuracy).toBe(1);
  });
});
