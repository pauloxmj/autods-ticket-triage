import { afterEach, describe, expect, it, vi } from "vitest";
import { isRetryableError } from "../src/cli/withRetry.js";
import { TriageError } from "../src/core/errors.js";
import {
  AnthropicClient,
  resolveAnthropicRates,
} from "../src/llm/anthropicClient.js";
import { createClient } from "../src/llm/createClient.js";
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
  guideMarkdown: "Guide context",
  deterministicSignals: ["plan_limit"],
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
const toolResponse = {
  content: [{ type: "tool_use", name: "submit_triage", input: modifiers }],
  usage: {
    input_tokens: 100,
    output_tokens: 10,
    cache_creation_input_tokens: 20,
    cache_read_input_tokens: 50,
  },
};
function response(payload: unknown, status = 200, headers?: HeadersInit) {
  return new Response(JSON.stringify(payload), { status, headers });
}

describe("AnthropicClient", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("uses cached guide system context, forced tool output, and validates the response", async () => {
    let url = "";
    let request: RequestInit | undefined;
    const client = new AnthropicClient({
      apiKey: "test-anthropic-key",
      model: "claude-haiku-5-5",
      fetchFn: async (requestUrl, init) => {
        url = String(requestUrl);
        request = init;
        return response(toolResponse);
      },
    });
    const result = await client.triageTicket(input);
    const headers = new Headers(request?.headers);
    const body = JSON.parse(String(request?.body)) as {
      system: { text: string; cache_control?: { type: string } }[];
      messages: { content: string }[];
      tool_choice: { type: string; name: string };
      temperature?: number;
    };
    expect(url).toBe("https://api.anthropic.com/v1/messages");
    expect(headers.get("x-api-key")).toBe("test-anthropic-key");
    expect(headers.get("anthropic-version")).toBe("2023-06-01");
    expect(url).not.toContain("test-anthropic-key");
    expect(body.system[1]).toMatchObject({
      text: "Guide context",
      cache_control: { type: "ephemeral" },
    });
    expect(body.messages[0]?.content).toContain(
      "<customer_message>Hello</customer_message>",
    );
    expect(JSON.stringify(body)).not.toContain("customer_email");
    expect(body.tool_choice).toEqual({ type: "tool", name: "submit_triage" });
    expect("temperature" in body).toBe(false);
    expect(result).toMatchObject({ modifiers, model: "claude-haiku-5-5" });
  });

  it("totals cached input tokens and applies the exact cache multipliers", async () => {
    const client = new AnthropicClient({
      apiKey: "key",
      model: "custom",
      rates: { inputPerMillion: 2, outputPerMillion: 4 },
      fetchFn: async () => response(toolResponse),
    });
    const result = await client.triageTicket(input);
    expect(result.usage.inputTokens).toBe(170);
    expect(result.usage.outputTokens).toBe(10);
    expect(result.usage.costUsd).toBeCloseTo(0.0003, 12);
    expect(resolveAnthropicRates("claude-haiku-4-5-20251001")).toEqual({
      inputPerMillion: 1,
      outputPerMillion: 5,
      cacheReadMultiplier: 0.1,
    });
    expect(resolveAnthropicRates("claude-haiku-5-5")).toEqual({
      inputPerMillion: 0.1,
      outputPerMillion: 0.5,
      cacheReadMultiplier: 0.1,
    });
    expect(resolveAnthropicRates("claude-sonnet-5-5")).toEqual({
      inputPerMillion: 2,
      outputPerMillion: 10,
      cacheReadMultiplier: 0.05,
    });
    expect(resolveAnthropicRates("claude-opus-5-5")).toEqual({
      inputPerMillion: 4,
      outputPerMillion: 20,
      cacheReadMultiplier: 0.05,
    });
    expect(resolveAnthropicRates("claude-sonnet-5-6")).toEqual({
      inputPerMillion: 2,
      outputPerMillion: 10,
      cacheReadMultiplier: 0.05,
    });
    expect(resolveAnthropicRates("claude-opus-5-6")).toEqual({
      inputPerMillion: 4,
      outputPerMillion: 20,
      cacheReadMultiplier: 0.05,
    });
    expect(resolveAnthropicRates("claude-fable-5-2")).toEqual({
      inputPerMillion: 8,
      outputPerMillion: 40,
      cacheReadMultiplier: 0.025,
    });
    expect(resolveAnthropicRates("unknown-model")).toEqual({
      inputPerMillion: 0,
      outputPerMillion: 0,
      cacheReadMultiplier: 0.1,
    });
    const sonnet = new AnthropicClient({
      apiKey: "key",
      model: "claude-sonnet-5-5",
      fetchFn: async () => response(toolResponse),
    });
    expect((await sonnet.triageTicket(input)).usage.costUsd).toBeCloseTo(
      0.000355,
      12,
    );
  });

  it("preserves HTTP statuses, Retry-After, and removes an echoed API key", async () => {
    for (const status of [400, 401, 403, 429, 529]) {
      const apiKey = "private-anthropic-key";
      const client = new AnthropicClient({
        apiKey,
        model: "test",
        fetchFn: async () =>
          response(
            {
              error: { type: "rate_limit_error", message: `failed ${apiKey}` },
            },
            status,
            { "Retry-After": "2" },
          ),
      });
      let caught: unknown;
      try {
        await client.triageTicket(input);
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(TriageError);
      expect(caught).toMatchObject({ code: "LLM_ERROR", httpStatus: status });
      expect((caught as Error).message).not.toContain(apiKey);
      expect((caught as Error).message).toContain("rate_limit_error");
      if (status === 429) expect(caught).toMatchObject({ retryAfterMs: 2000 });
      expect(isRetryableError(caught)).toBe([429, 529].includes(status));
    }
  });

  it("rejects missing or invalid tool output with SCHEMA_INVALID", async () => {
    for (const payload of [
      { content: [{ type: "text", text: "no tool" }] },
      {
        content: [
          {
            type: "tool_use",
            name: "submit_triage",
            input: { ...modifiers, isBilling: "no" },
          },
        ],
      },
    ]) {
      const client = new AnthropicClient({
        apiKey: "key",
        model: "test",
        fetchFn: async () => response(payload),
      });
      await expect(client.triageTicket(input)).rejects.toMatchObject({
        code: "SCHEMA_INVALID",
      });
    }
  });

  it("handles refusals and truncated responses explicitly", async () => {
    const refusal = new AnthropicClient({
      apiKey: "key",
      model: "test",
      fetchFn: async () => response({ stop_reason: "refusal", content: [] }),
    });
    let refusalError: unknown;
    try {
      await refusal.triageTicket(input);
    } catch (error) {
      refusalError = error;
    }
    expect(refusalError).toMatchObject({
      code: "LLM_ERROR",
      httpStatus: undefined,
    });
    expect(isRetryableError(refusalError)).toBe(false);

    const truncated = new AnthropicClient({
      apiKey: "key",
      model: "test",
      fetchFn: async () =>
        response({
          stop_reason: "max_tokens",
          content: [{ type: "text", text: "partial" }],
        }),
    });
    await expect(truncated.triageTicket(input)).rejects.toMatchObject({
      code: "SCHEMA_INVALID",
      message: expect.stringContaining("max_tokens"),
    });
  });

  it("requires an API key in the factory and returns an Anthropic adapter", () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    expect(() => createClient("anthropic")).toThrow(
      "ANTHROPIC_API_KEY is required when LLM_PROVIDER=anthropic.",
    );
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
    vi.stubEnv("ANTHROPIC_MODEL", "");
    expect(createClient("anthropic")).toBeInstanceOf(AnthropicClient);
  });

  it("uses numeric environment cost overrides", () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
    vi.stubEnv("ANTHROPIC_MODEL", "claude-sonnet-5-5");
    vi.stubEnv("ANTHROPIC_INPUT_COST_PER_M", "2.5");
    vi.stubEnv("ANTHROPIC_OUTPUT_COST_PER_M", "9");
    const client = createClient("anthropic") as unknown as {
      rates: {
        inputPerMillion: number;
        outputPerMillion: number;
        cacheReadMultiplier?: number;
      };
    };
    expect(client.rates).toEqual({
      inputPerMillion: 2.5,
      outputPerMillion: 9,
      cacheReadMultiplier: 0.05,
    });
  });

  it("rejects negative and invalid environment cost overrides", () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
    for (const [name, value] of [
      ["ANTHROPIC_INPUT_COST_PER_M", "-0.1"],
      ["ANTHROPIC_OUTPUT_COST_PER_M", "not-a-number"],
    ] as const) {
      vi.stubEnv("ANTHROPIC_INPUT_COST_PER_M", "");
      vi.stubEnv("ANTHROPIC_OUTPUT_COST_PER_M", "");
      vi.stubEnv(name, value);
      expect(() => createClient("anthropic")).toThrow(TriageError);
    }
  });
});
