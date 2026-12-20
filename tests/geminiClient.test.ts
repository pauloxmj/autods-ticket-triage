import { describe, expect, it } from "vitest";
import { isRetryableError } from "../src/cli/withRetry.js";
import { TriageError } from "../src/core/errors.js";
import { GeminiClient } from "../src/llm/geminiClient.js";
import type { LlmTriageInput } from "../src/llm/types.js";
const input: LlmTriageInput = {
  ticket_id: "T1",
  store_name: "Shop",
  platform: "Shopify",
  supplier: "CJ",
  store_status: "connected",
  products_in_monitoring: 1,
  plan_product_limit: 10,
  product_variants: null,
  error_shown: null,
  sanitizedMessage: "Hello",
  guideMarkdown: "Guide",
  deterministicSignals: [],
  redactionsApplied: [],
};
const modifiers = {
  isBilling: false,
  reconnectAttemptsExhausted: false,
  isVague: false,
  language: "en",
  draftReply: "Hello",
  internalNote: "Clear",
};
describe("GeminiClient", () => {
  it("sends the key in a header, omits customer email, and maps JSON usage", async () => {
    let requestUrl = "";
    let request: RequestInit | undefined;
    const client = new GeminiClient({
      apiKey: "test-secret-key",
      model: "gemini-test",
      fetchFn: async (url, init) => {
        requestUrl = String(url);
        request = init;
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    { thought: true, text: "ignore" },
                    { text: JSON.stringify(modifiers) },
                  ],
                },
              },
            ],
            usageMetadata: {
              promptTokenCount: 12,
              candidatesTokenCount: 4,
              thoughtsTokenCount: 2,
            },
          }),
          { status: 200 },
        );
      },
    });
    const result = await client.triageTicket(input);
    expect(requestUrl).not.toContain("test-secret-key");
    expect(new Headers(request?.headers).get("x-goog-api-key")).toBe(
      "test-secret-key",
    );
    expect(String(request?.body)).not.toContain("customer_email");
    expect(result).toMatchObject({
      modifiers,
      usage: { inputTokens: 12, outputTokens: 6, costUsd: 0 },
      model: "gemini-test",
    });
  });
  it("makes auth failures non-retryable and marks rate limits retryable", async () => {
    const unauthorized = new GeminiClient({
      apiKey: "key",
      model: "test",
      fetchFn: async () => new Response("", { status: 401 }),
    });
    await expect(unauthorized.triageTicket(input)).rejects.toMatchObject({
      code: "LLM_ERROR",
      httpStatus: 401,
    });
    const limited = new GeminiClient({
      apiKey: "key",
      model: "test",
      fetchFn: async () =>
        new Response("", { status: 429, headers: { "Retry-After": "2" } }),
    });
    await expect(limited.triageTicket(input)).rejects.toMatchObject({
      code: "LLM_ERROR",
      httpStatus: 429,
      retryAfterMs: 2000,
    });
    expect(
      isRetryableError(new TriageError("LLM_ERROR", "unauthorized", 401)),
    ).toBe(false);
  });
  it("rejects missing, malformed and invalid modifier JSON", async () => {
    const responses = [
      {
        candidates: [
          {
            content: {
              parts: [{ thought: true, text: JSON.stringify(modifiers) }],
            },
          },
        ],
      },
      { candidates: [{ content: { parts: [{ text: "not json" }] } }] },
      {
        candidates: [
          {
            content: {
              parts: [
                { text: JSON.stringify({ ...modifiers, isBilling: "no" }) },
              ],
            },
          },
        ],
      },
    ];
    for (const payload of responses) {
      const client = new GeminiClient({
        apiKey: "key",
        model: "test",
        fetchFn: async () =>
          new Response(JSON.stringify(payload), { status: 200 }),
      });
      await expect(client.triageTicket(input)).rejects.toMatchObject({
        code: "SCHEMA_INVALID",
      });
    }
  });
  it("maps a malformed HTTP 200 response body to SCHEMA_INVALID", async () => {
    const client = new GeminiClient({
      apiKey: "key",
      model: "test",
      fetchFn: async () => new Response("not JSON", { status: 200 }),
    });
    await expect(client.triageTicket(input)).rejects.toMatchObject({
      code: "SCHEMA_INVALID",
      message: "Gemini returned malformed JSON.",
    });
  });
  it("treats daily quota 429 responses as non-retryable", async () => {
    const client = new GeminiClient({
      apiKey: "key",
      model: "test",
      fetchFn: async () =>
        new Response(
          JSON.stringify({
            error: {
              status: "RESOURCE_EXHAUSTED",
              message: "PerDay daily quota exceeded",
            },
          }),
          { status: 429 },
        ),
    });
    await expect(client.triageTicket(input)).rejects.toSatisfy(
      (error: unknown) => !isRetryableError(error),
    );
  });
});
