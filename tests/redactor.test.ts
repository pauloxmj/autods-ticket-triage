import { existsSync, readFileSync } from "node:fs";
import { parse } from "csv-parse/sync";
import { describe, expect, it } from "vitest";
import { TriageError } from "../src/core/errors.js";
import { assertNoSecretLeak, redactMessage } from "../src/core/redactor.js";

const narrativeMessages = [
  "I changed my Shopify password yesterday.",
  "I reset my password yesterday and tried reconnecting again.",
  "Changing my account password fixed the login last night.",
  "I updated my Shopify password before reconnecting the store.",
  "My password change was completed this morning.",
  "After I changed the password, the connection still failed.",
  "I changed my password yesterday, but the import is still pending.",
];

describe("redactor", () => {
  it("scrubs inline API keys, cards, credentials, and phone signatures", () => {
    const fixtures = [
      "Store key FAKEKEY-abc-123 was pasted here.",
      "Card 4111 1111 1111 1111, exp 12/29, CVV 123.",
      "Card 5555 5555 5555 4444, CVC 456.",
      "username owner@store, password Summer2027!",
      "Call me at +1 (415) 555-0142 after the import.",
      "api key is abc123token",
    ];
    const serialized = fixtures
      .map((input) => redactMessage(input).sanitizedMessage)
      .join("\n");
    for (const secret of [
      "FAKEKEY",
      "4111",
      "5555",
      "12/29",
      "CVV",
      "123",
      "456",
      "owner@store",
      "Summer2027",
      "415",
      "abc123token",
    ])
      expect(serialized).not.toContain(secret);
  });

  it("preserves seven narrative password-change statements", () => {
    for (const input of narrativeMessages)
      expect(redactMessage(input)).toMatchObject({
        sanitizedMessage: input,
        redactionsApplied: [],
      });
  });

  it.skipIf(!existsSync("data/tickets.csv"))(
    "scrubs real local secret-bearing tickets and preserves narratives",
    () => {
      const rows = parse(readFileSync("data/tickets.csv", "utf8"), {
        columns: true,
        skip_empty_lines: true,
      }) as { ticket_id: string; message: string }[];
      const byId = (id: string) => {
        const row = rows.find((item) => item.ticket_id === id);
        if (!row) throw new Error(`Missing ticket ${id}`);
        return row.message;
      };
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
        const result = redactMessage(byId(id));
        for (const secret of secrets)
          expect(result.sanitizedMessage, id).not.toContain(secret);
        expect(result.redactionsApplied.length, id).toBeGreaterThan(0);
      }
      for (const id of ["T034", "T073", "T119", "T126", "T134", "T156", "T167"])
        expect(redactMessage(byId(id)).redactionsApplied).toEqual([]);
    },
  );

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
      "user: owner@store, password: Summer2027!",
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
    const colonPaired = redactMessage(
      "user: owner@store, password: Summer2027!",
    );
    expect(colonPaired.sanitizedMessage).toBe("[REDACTED_CREDENTIALS]");
    expect(() =>
      assertNoSecretLeak("summer2027!", colonPaired.redactedTokens),
    ).toThrow(TriageError);
  });

  it("preserves prose, dates, and status words while redacting payment fields", () => {
    for (const input of [
      "I forgot my password and can't log in",
      "my password stopped working",
      "my password is expired",
      "my store access key is invalid",
      ...narrativeMessages,
    ])
      expect(redactMessage(input).sanitizedMessage).toBe(input);
    for (const date of ["2027-01-11", "2026/12/20", "11/01/2027"])
      expect(redactMessage(date).sanitizedMessage).toBe(date);
    for (const input of [
      "4111 1111 1111 1111, CVV 123, exp 12/29",
      "4111 1111 1111 1111, exp 12/29, CVC 456",
    ]) {
      const result = redactMessage(input).sanitizedMessage;
      expect(result).not.toMatch(/4111|123|456|12\/29|CVV|CVC|exp/i);
    }
    expect(() => assertNoSecretLeak("Your connection expired.")).not.toThrow();
  });

  it("redacts contextual API keys and leak-checks their bare values", () => {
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
    for (const input of ["senha: MinhaSenha1!", "contraseña es Clave123"])
      expect(() => assertNoSecretLeak(input)).toThrow(TriageError);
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

  it("preserves date timestamps while redacting standard phone numbers", () => {
    for (const input of ["11-01-2027", "2027-01-11 18:00"])
      expect(redactMessage(input).sanitizedMessage).toBe(input);
    for (const input of ["Call +1 (415) 555-0142.", "Call +44 7700 900123."])
      expect(redactMessage(input).sanitizedMessage).not.toContain(
        input.slice(5, -1),
      );
  });
});
