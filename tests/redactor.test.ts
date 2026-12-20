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
  it("redacts explicit multilingual credentials and paired usernames", () => {
    for (const input of [
      "my password is Summer2027!",
      "senha: MinhaSenha1!",
      "contraseña es Clave123",
      "password Summer2027",
      "user owner@store, password Summer2027!",
      "pwd=letmein123",
    ]) {
      const result = redactMessage(input);
      expect(result.sanitizedMessage).toContain("[REDACTED_CREDENTIALS]");
      expect(result.redactedTokens.length).toBeGreaterThan(0);
    }
    const paired = redactMessage("user owner@store, password Summer2027!");
    expect(() =>
      assertNoSecretLeak(
        "Reply to owner@store or Summer2027!",
        paired.redactedTokens,
      ),
    ).toThrow(TriageError);
  });
  it("preserves password prose and dates while redacting payment fields in either order", () => {
    for (const input of [
      "I forgot my password and can't log in",
      "my password stopped working",
    ]) {
      expect(redactMessage(input).sanitizedMessage).toBe(input);
    }
    for (const date of ["2027-01-11", "2026/12/20", "11/01/2027"]) {
      expect(redactMessage(date).sanitizedMessage).toBe(date);
    }
    for (const input of [
      "4111 1111 1111 1111, CVV 123, exp 12/29",
      "4111 1111 1111 1111, exp 12/29, CVC 456",
    ]) {
      const result = redactMessage(input).sanitizedMessage;
      expect(result).not.toMatch(/4111|123|456|12\/29|CVV|CVC|exp/i);
    }
  });
  it("redacts contextual API assignments and standalone payment fields", () => {
    for (const input of [
      "api key is abc123token",
      "access key is access-123",
      "token is token-123",
      "secret is secret-123",
      "CVV: 123 exp: 12/29",
    ]) {
      const result = redactMessage(input).sanitizedMessage;
      expect(result).not.toMatch(
        /abc123token|access-123|token-123|secret-123|123|12\/29/i,
      );
    }
    const apiKey = redactMessage("api key is abc123token");
    expect(apiKey.redactedTokens).toContain("abc123token");
    expect(() =>
      assertNoSecretLeak("Use abc123token", apiKey.redactedTokens),
    ).toThrow(TriageError);
    for (const input of ["senha: MinhaSenha1!", "contraseña es Clave123"]) {
      expect(() => assertNoSecretLeak(input)).toThrow(TriageError);
    }
  });
  it("handles accented Spanish/Portuguese separators without matching only the separator", () => {
    const input = "minha senha é MinhaSenha1!";
    const redacted = redactMessage(input);
    expect(redacted.sanitizedMessage).toBe("minha [REDACTED_CREDENTIALS]");
    expect(redacted.redactedTokens).toContain("MinhaSenha1!");
    expect(() => assertNoSecretLeak("sua senha é MinhaSenha1!")).toThrow(
      TriageError,
    );
  });
  it("does not leak-check redaction placeholders or ordinary credential prose", () => {
    const apiKey = redactMessage("api key: FAKEKEY-abc");
    expect(apiKey.redactedTokens).not.toContain("[REDACTED_API_KEY]");
    expect(() =>
      assertNoSecretLeak(
        "Customer sent [REDACTED_API_KEY]",
        apiKey.redactedTokens,
      ),
    ).not.toThrow();
    expect(() =>
      assertNoSecretLeak(
        "Your Shopify access token is expired and your password is not stored.",
      ),
    ).not.toThrow();
  });
  it("preserves status words after unquoted password and API key prose", () => {
    for (const input of [
      "my password is expired",
      "my store access key is invalid",
    ]) {
      const result = redactMessage(input);
      expect(result.sanitizedMessage).toBe(input);
      expect(result.redactedTokens).toEqual([]);
    }
    expect(() => assertNoSecretLeak("Your connection expired.")).not.toThrow();
  });
  it("preserves prose punctuation and date timestamps while redacting phones", () => {
    for (const input of [
      "I changed my password yesterday.",
      "My password doesn't work",
    ]) {
      expect(redactMessage(input).sanitizedMessage).toBe(input);
    }
    for (const input of ["11-01-2027", "2027-01-11 18:00"]) {
      expect(redactMessage(input).sanitizedMessage).toBe(input);
    }
    expect(redactMessage(message("T018")).sanitizedMessage).not.toContain(
      "555 0142",
    );
    expect(redactMessage(message("T063")).sanitizedMessage).not.toContain(
      "7700 900123",
    );
    expect(redactMessage(message("T102")).sanitizedMessage).not.toContain(
      "7700 900123",
    );
  });
});
