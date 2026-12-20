import { describe, expect, it } from "vitest";
import { type TicketRow, TicketRowSchema } from "../src/core/schemas.js";
import { extractDeterministicSignals } from "../src/core/signals.js";

function makeTicket(overrides: Partial<TicketRow> = {}): TicketRow {
  return TicketRowSchema.parse({
    ticket_id: "T-SYNTHETIC",
    created_at: "2027-01-12 09:00",
    customer_name: "Test Customer",
    customer_email: "customer@example.test",
    store_name: "Test Store",
    platform: "Shopify",
    supplier: "CJ",
    store_status: "connected",
    products_in_monitoring: 2,
    plan_product_limit: 10,
    product_variants: null,
    error_shown: null,
    assigned_agent: "Agent A",
    message: "Please help with this import.",
    ...overrides,
  });
}

describe("signals", () => {
  it("covers each single signal and the strict 100 versus 101 boundary", () => {
    expect(
      extractDeterministicSignals(makeTicket({ store_status: "disconnected" })),
    ).toEqual(["store_disconnected"]);
    expect(
      extractDeterministicSignals(
        makeTicket({ error_shown: "Product unavailable at source" }),
      ),
    ).toEqual(["supplier_removed"]);
    expect(
      extractDeterministicSignals(makeTicket({ product_variants: 100 })),
    ).toEqual([]);
    expect(
      extractDeterministicSignals(makeTicket({ product_variants: 101 })),
    ).toEqual(["variant_limit"]);
    expect(
      extractDeterministicSignals(
        makeTicket({ products_in_monitoring: 11, plan_product_limit: 10 }),
      ),
    ).toEqual(["plan_limit"]);
  });

  it("detects platform errors independently at exactly 100 variants", () => {
    expect(
      extractDeterministicSignals(
        makeTicket({
          product_variants: 100,
          error_shown: "Unexpected error (500)",
        }),
      ),
    ).toEqual(["platform_bug"]);
    expect(
      extractDeterministicSignals(
        makeTicket({
          product_variants: 101,
          error_shown: "Unexpected error (500)",
        }),
      ),
    ).toEqual(["variant_limit", "platform_bug"]);
  });

  it("preserves compound two-issue and three-issue tickets", () => {
    expect(
      extractDeterministicSignals(
        makeTicket({ store_status: "disconnected", product_variants: 120 }),
      ),
    ).toEqual(["store_disconnected", "variant_limit"]);
    expect(
      extractDeterministicSignals(
        makeTicket({
          error_shown: "Product unavailable at source",
          products_in_monitoring: 11,
        }),
      ),
    ).toEqual(["supplier_removed", "plan_limit"]);
    expect(
      extractDeterministicSignals(
        makeTicket({
          store_status: "disconnected",
          error_shown: "Product unavailable at source",
          products_in_monitoring: 11,
        }),
      ),
    ).toEqual(["store_disconnected", "supplier_removed", "plan_limit"]);
  });
});
