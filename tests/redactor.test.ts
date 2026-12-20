import { readFileSync } from "node:fs";
import { parse } from "csv-parse/sync";
import { describe, expect, it } from "vitest";
import { TriageError } from "../src/core/errors.js";
import { assertNoSecretLeak, redactMessage } from "../src/core/redactor.js";
const rows = parse(readFileSync("data/tickets.csv", "utf8"), {
  columns: true,
  skip_empty_lines: true,
});
const message = (id: string) => {
  const row = rows.find((item: { ticket_id: string }) => item.ticket_id === id);
  if (!row) throw new Error(`Missing ticket ${id}`);
  return row.message as string;
};
describe("redactor", () => {
  it("fully scrubs the real secret-bearing tickets", () => {
    const cases: Record<string, string[]> = {
      T006: ["FAKEKEY"],
      T011: ["4111", "12/29", "CVV"],
      T136: ["Summer2027", "owner@store"],
      T173: ["5555"],
      T185: ["FAKEKEY"],
      T018: ["555 0142"],
      T063: ["7700 900123"],
      T102: ["7700 900123"],
    };
    for (const [id, secrets] of Object.entries(cases)) {
      const redacted = redactMessage(message(id));
      for (const secret of secrets)
        expect(redacted.sanitizedMessage, id).not.toContain(secret);
      expect(redacted.redactionsApplied.length, id).toBeGreaterThan(0);
    }
    const card = redactMessage(
      "4111 1111 1111 1111, exp 12/29, CVV 123",
    ).sanitizedMessage;
    expect(card).not.toMatch(/12\/29|CVV|123/);
  });
  it("preserves all narrative password-change tickets exactly", () => {
    for (const id of ["T034", "T073", "T119", "T126", "T134", "T156", "T167"]) {
      const raw = message(id);
      expect(redactMessage(raw)).toMatchObject({
        sanitizedMessage: raw,
        redactionsApplied: [],
      });
    }
  });
  it("rejects cards, keys, CVVs and extracted secrets", () => {
    for (const leaked of [
      "4111 1111 1111 1111",
      "FAKEKEY-abc",
      "CVV 123",
      "token-value",
    ]) {
      try {
        assertNoSecretLeak(
          `draft ${leaked}`,
          leaked === "token-value" ? [leaked] : [],
        );
      } catch (error) {
        expect(error).toBeInstanceOf(TriageError);
        expect((error as TriageError).code).toBe("SECRET_LEAK");
        continue;
      }
      throw new Error(`Expected leak rejection: ${leaked}`);
    }
  });
});
