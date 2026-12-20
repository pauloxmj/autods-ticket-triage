import { describe, expect, it } from "vitest";
import { parseCsvRows, parseUploadedFile } from "../src/web/lib/importData.js";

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

  it("redacts and triages a valid CSV locally without leaking secrets or email", async () => {
    const result = await parseUploadedFile(
      "tickets.csv",
      `${csvHeader}\n${validRow}`,
    );
    const serialized = JSON.stringify(result.data);
    expect(result.source).toBe("csv");
    expect(result.data.tickets[0]).toMatchObject({
      ticket_id: "T1",
      issueTypes: ["store_disconnected", "variant_limit"],
      redactions_applied: ["api_key"],
    });
    expect(serialized).not.toContain("FAKEKEY");
    expect(serialized).not.toContain("private@example.test");
    expect(serialized).not.toContain("customer_email");
  });

  it("reports CSV validation errors with the source row number", async () => {
    await expect(
      parseUploadedFile("bad.csv", "ticket_id,created_at\nT1,now"),
    ).rejects.toThrow("CSV row 2 is invalid:");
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
    await expect(
      parseUploadedFile("triage.json", JSON.stringify(result)),
    ).resolves.toEqual({
      data: result,
      source: "json",
    });
    await expect(parseUploadedFile("broken.json", "{ invalid")).rejects.toThrow(
      "Invalid JSON file.",
    );
    await expect(parseUploadedFile("invalid.json", "{}")).rejects.toThrow(
      "Invalid triage JSON:",
    );
  });
});
