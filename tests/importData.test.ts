import { describe, expect, it } from "vitest";
import {
  fetchLocalProviderConfig,
  parseCsvRows,
  parseCsvTickets,
  parseTriageJson,
  runLocalLlmTriage,
} from "../src/web/lib/importData.js";

const csvHeader =
  "ticket_id,created_at,customer_name,customer_email,store_name,platform,supplier,store_status,products_in_monitoring,plan_product_limit,product_variants,error_shown,assigned_agent,message";
const validRow =
  'T1,2027-01-12,Test Customer,private@example.test,Test Store,Shopify,CJ,disconnected,2,10,120,,Agent A,"api key is FAKEKEY-abc, please reconnect"';

describe("browser import data", () => {
  it("parses quoted commas, escaped quotes, CRLF, BOM, and multiline messages", () => {
    const rows = parseCsvRows(
      '\uFEFF ticket_id , message , note\r\nT1,"comma, inside","said ""hello"""\r\n\r\nT2,"first line\r\nsecond line",ok\r\n',
    );
    expect(rows).toEqual([
      { ticket_id: "T1", message: "comma, inside", note: 'said "hello"' },
      { ticket_id: "T2", message: "first line\r\nsecond line", note: "ok" },
    ]);
  });

  it("validates CSV ticket rows and reports the source row number", () => {
    expect(parseCsvTickets(`${csvHeader}\n${validRow}`)[0]).toMatchObject({
      ticket_id: "T1",
      message: "api key is FAKEKEY-abc, please reconnect",
    });
    expect(() => parseCsvTickets("ticket_id,created_at\nT1,now")).toThrow(
      "CSV row 2 is invalid:",
    );
  });

  it("loads validated triage JSON and rejects malformed or invalid JSON clearly", async () => {
    const result = {
      meta: {
        generated_at: "2027-01-12T00:00:00.000Z",
        model: "stub",
        prompt_version: "v2-hybrid-checklist",
        total_tickets: 0,
        total_input_tokens: 0,
        total_output_tokens: 0,
        total_cost_usd: 0,
        bug_summary: {
          count: 0,
          earliestCreatedAt: null,
          errorCounts: {},
          sampleTicketIds: [],
        },
      },
      tickets: [],
    };
    expect(parseTriageJson(JSON.stringify(result))).toEqual(result);
    expect(() => parseTriageJson("{ invalid")).toThrow("Invalid JSON file.");
    expect(() => parseTriageJson("{}")).toThrow("Invalid triage JSON:");
  });

  it("exports direct CSV and triage JSON parsers", () => {
    expect(
      parseTriageJson(
        JSON.stringify({
          tickets: [],
          meta: {
            generated_at: "2027-01-12T00:00:00.000Z",
            model: "stub",
            prompt_version: "v2-hybrid-checklist",
            total_tickets: 0,
            total_input_tokens: 0,
            total_output_tokens: 0,
            total_cost_usd: 0,
            bug_summary: {
              count: 0,
              earliestCreatedAt: null,
              errorCounts: {},
              sampleTicketIds: [],
            },
          },
        }),
      ).tickets,
    ).toEqual([]);
    expect(parseCsvRows(`${csvHeader}\n${validRow}`)).toHaveLength(1);
    expect(parseCsvTickets(`${csvHeader}\n${validRow}`)[0]?.ticket_id).toBe(
      "T1",
    );
  });

  it("reads local provider config and streams local triage progress", async () => {
    const config = await fetchLocalProviderConfig(
      async () =>
        new Response(
          JSON.stringify({
            provider: "stub",
            model: "stub",
            concurrency: 10,
            delayMs: 0,
            ready: true,
          }),
        ),
    );
    expect(config).toMatchObject({ provider: "stub", ready: true });
    const output = {
      meta: {
        generated_at: "2027-01-12T00:00:00.000Z",
        model: "stub",
        prompt_version: "v2-hybrid-checklist",
        total_tickets: 0,
        total_input_tokens: 0,
        total_output_tokens: 0,
        total_cost_usd: 0,
        bug_summary: {
          count: 0,
          earliestCreatedAt: null,
          errorCounts: {},
          sampleTicketIds: [],
        },
      },
      tickets: [],
    };
    const encoded = new TextEncoder().encode(
      `${JSON.stringify({ type: "progress", completed: 1, total: 1, ticketId: "T1" })}\n${JSON.stringify({ type: "done", output })}\n`,
    );
    const progress: unknown[] = [];
    const result = await runLocalLlmTriage(
      [],
      (value) => progress.push(value),
      async () => new Response(encoded),
    );
    expect(result).toEqual(output);
    expect(progress).toEqual([
      { phase: "processing", completed: 1, total: 1, currentTicketId: "T1" },
    ]);
    await expect(
      runLocalLlmTriage(
        [],
        undefined,
        async () => new Response("Bad gateway", { status: 502 }),
      ),
    ).rejects.toThrow("Local triage request failed (HTTP 502).");
  });
});
