import { describe, expect, it } from "vitest";
import { LlmModifiersSchema, TicketRowSchema } from "../src/core/schemas.js";

const validTicket = {
  ticket_id: "T1",
  created_at: "2026-01-01",
  customer_name: "A",
  customer_email: "a@example.test",
  store_name: "Shop",
  platform: "Shopify",
  supplier: "Source",
  store_status: "connected",
  products_in_monitoring: 1,
  plan_product_limit: 10,
  product_variants: "",
  error_shown: "",
  assigned_agent: "Agent A",
  message: "Help",
};
const validModifiers = {
  isBilling: false,
  reconnectAttemptsExhausted: false,
  isVague: false,
  language: "en",
  draftReply: "Reply",
  internalNote: "Note",
};

describe("schemas", () => {
  it("accepts nullable blank fields and rejects invalid ticket values", () => {
    expect(TicketRowSchema.parse(validTicket)).toMatchObject({
      product_variants: null,
      error_shown: null,
    });
    for (const patch of [
      { products_in_monitoring: -1 },
      { plan_product_limit: -1 },
      { product_variants: 0 },
      { store_status: "unknown" },
      { message: "" },
    ])
      expect(
        TicketRowSchema.safeParse({ ...validTicket, ...patch }).success,
      ).toBe(false);
  });
  it("normalizes language casing and whitespace before validation", () => {
    expect(
      LlmModifiersSchema.parse({ ...validModifiers, language: " EN " })
        .language,
    ).toBe("en");
    expect(
      LlmModifiersSchema.parse({ ...validModifiers, language: "pt-br" })
        .language,
    ).toBe("pt-BR");
    expect(
      LlmModifiersSchema.safeParse({ ...validModifiers, language: "english" })
        .success,
    ).toBe(false);
    expect(
      LlmModifiersSchema.safeParse({
        ...validModifiers,
        language: "en-US-extra",
      }).success,
    ).toBe(false);
  });
});
