import { readFileSync } from "node:fs";
import { parse } from "csv-parse/sync";
import { describe, expect, it } from "vitest";
import { TicketRowSchema } from "../src/core/schemas.js";
import { extractDeterministicSignals } from "../src/core/signals.js";
const rows = parse(readFileSync("data/tickets.csv", "utf8"), {
  columns: true,
  skip_empty_lines: true,
});
const byId = (id: string) =>
  TicketRowSchema.parse(
    rows.find((r: { ticket_id: string }) => r.ticket_id === id),
  );
describe("signals", () => {
  it("uses strict variant threshold and reports 500 independently", () => {
    expect(extractDeterministicSignals(byId("T041"))).toEqual(["platform_bug"]);
    expect(extractDeterministicSignals(byId("T089"))).toEqual([
      "variant_limit",
    ]);
  });
  it("keeps multiple account signals", () => {
    expect(extractDeterministicSignals(byId("T181"))).toEqual([
      "store_disconnected",
      "variant_limit",
    ]);
  });
  it("handles compound tickets and independent platform errors", () => {
    expect(extractDeterministicSignals(byId("T009"))).toEqual([
      "store_disconnected",
      "variant_limit",
    ]);
    expect(extractDeterministicSignals(byId("T028"))).toEqual([
      "supplier_removed",
      "plan_limit",
    ]);
    expect(extractDeterministicSignals(byId("T030"))).toEqual([
      "supplier_removed",
      "plan_limit",
    ]);
    expect(extractDeterministicSignals(byId("T152"))).toEqual([
      "store_disconnected",
      "supplier_removed",
      "plan_limit",
    ]);
    const synthetic = {
      ...byId("T101"),
      products_in_monitoring: 1200,
      plan_product_limit: 1000,
      error_shown: "Unexpected error (500)",
    };
    expect(extractDeterministicSignals(synthetic)).toEqual([
      "plan_limit",
      "platform_bug",
    ]);
  });
});
