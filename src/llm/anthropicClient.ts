import { TriageError } from "../core/errors.js";
import { LlmModifiersSchema } from "../core/schemas.js";
import type { LlmClient, LlmTriageInput, LlmTriageResponse } from "./types.js";
import { SYSTEM_INSTRUCTION, buildUserMessage } from "./types.js";

export type ModelRates = {
  inputPerMillion: number;
  outputPerMillion: number;
  cacheReadMultiplier?: number;
};
export type AnthropicClientOptions = {
  apiKey: string;
  model: string;
  rates?: ModelRates;
  fetchFn?: typeof fetch;
};
type MessageResponse = {
  stop_reason?: unknown;
  content?: { type?: unknown; name?: unknown; input?: unknown }[];
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
    cache_creation_input_tokens?: number;
    cache_read_input_tokens?: number;
  };
};
const toolSchema = {
  type: "object",
  properties: {
    isBilling: { type: "boolean" },
    reconnectAttemptsExhausted: { type: "boolean" },
    isVague: { type: "boolean" },
    language: { type: "string", pattern: "^[a-z]{2}(-[A-Z]{2})?$" },
    draftReply: { type: "string" },
    internalNote: { type: "string" },
  },
  required: [
    "isBilling",
    "reconnectAttemptsExhausted",
    "isVague",
    "language",
    "draftReply",
    "internalNote",
  ],
  additionalProperties: false,
} as const;

export function resolveAnthropicRates(model: string): ModelRates {
  if (model.startsWith("claude-sonnet-5-6"))
    return {
      inputPerMillion: 2,
      outputPerMillion: 10,
      cacheReadMultiplier: 0.05,
    };
  if (model.startsWith("claude-opus-5-6"))
    return {
      inputPerMillion: 4,
      outputPerMillion: 20,
      cacheReadMultiplier: 0.05,
    };
  if (model.startsWith("claude-haiku-5-5"))
    return {
      inputPerMillion: 0.1,
      outputPerMillion: 0.5,
      cacheReadMultiplier: 0.1,
    };
  if (model.startsWith("claude-haiku-4-5"))
    return {
      inputPerMillion: 1,
      outputPerMillion: 5,
      cacheReadMultiplier: 0.1,
    };
  if (model.startsWith("claude-sonnet-5-5"))
    return {
      inputPerMillion: 2,
      outputPerMillion: 10,
      cacheReadMultiplier: 0.05,
    };
  if (model.startsWith("claude-opus-5-5"))
    return {
      inputPerMillion: 4,
      outputPerMillion: 20,
      cacheReadMultiplier: 0.05,
    };
  if (model.startsWith("claude-fable-5-2"))
    return {
      inputPerMillion: 8,
      outputPerMillion: 40,
      cacheReadMultiplier: 0.025,
    };
  if (model.startsWith("claude-sonnet-4"))
    return {
      inputPerMillion: 3,
      outputPerMillion: 15,
      cacheReadMultiplier: 0.1,
    };
  return {
    inputPerMillion: 0,
    outputPerMillion: 0,
    cacheReadMultiplier: 0.1,
  };
}

function parseRetryAfter(value: string | null, now = Date.now()) {
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const date = Date.parse(value);
  return Number.isNaN(date) ? undefined : Math.max(0, date - now);
}

async function readErrorMessage(response: Response): Promise<string> {
  try {
    const body: unknown = await response.json();
    if (typeof body !== "object" || body === null || !("error" in body))
      return "";
    const error = body.error;
    if (typeof error !== "object" || error === null) return "";
    const type =
      "type" in error && typeof error.type === "string" ? error.type : "";
    const message =
      "message" in error && typeof error.message === "string"
        ? error.message
        : "";
    return [type, message].filter(Boolean).join(": ");
  } catch {
    return "";
  }
}

async function throwHttpError(
  response: Response,
  apiKey: string,
): Promise<never> {
  const message = await readErrorMessage(response);
  const safeMessage = apiKey
    ? message.replaceAll(apiKey, "[REDACTED]")
    : message;
  const snippet = safeMessage
    .replace(/[\r\n\t]+/g, " ")
    .slice(0, 180)
    .trim();
  throw new TriageError(
    "LLM_ERROR",
    `Anthropic HTTP ${response.status}${snippet ? `: ${snippet}` : ""}`,
    response.status,
    parseRetryAfter(response.headers.get("Retry-After")),
  );
}

async function requestMessage(
  input: LlmTriageInput,
  options: AnthropicClientOptions,
  fetchFn: typeof fetch,
  signal?: AbortSignal,
) {
  const timeoutSignal = AbortSignal.timeout(30_000);
  const requestSignal = signal
    ? AbortSignal.any([signal, timeoutSignal])
    : timeoutSignal;
  return fetchFn("https://api.anthropic.com/v1/messages", {
    method: "POST",
    signal: requestSignal,
    headers: {
      "x-api-key": options.apiKey,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: options.model,
      system: [
        { type: "text", text: SYSTEM_INSTRUCTION },
        {
          type: "text",
          text: input.guideMarkdown,
          cache_control: { type: "ephemeral" },
        },
      ],
      messages: [{ role: "user", content: buildUserMessage(input) }],
      max_tokens: 1024,
      tools: [
        {
          name: "submit_triage",
          description: "Return triage modifiers.",
          input_schema: toolSchema,
        },
      ],
      tool_choice: { type: "tool", name: "submit_triage" },
    }),
  });
}

function parseToolInput(
  result: MessageResponse,
): LlmTriageResponse["modifiers"] {
  const stopReason =
    typeof result.stop_reason === "string" ? result.stop_reason : "";
  if (stopReason === "refusal")
    throw new TriageError(
      "LLM_ERROR",
      "Anthropic refused the request (stop_reason: refusal).",
    );
  const tool = (Array.isArray(result.content) ? result.content : []).find(
    (block) => block.type === "tool_use" && block.name === "submit_triage",
  );
  if (!tool) {
    if (stopReason === "max_tokens")
      throw new TriageError(
        "SCHEMA_INVALID",
        "Anthropic truncated output before completing submit_triage (stop_reason: max_tokens).",
      );
    throw new TriageError(
      "SCHEMA_INVALID",
      stopReason
        ? `Anthropic returned no submit_triage tool block (stop_reason: ${stopReason}).`
        : "Anthropic returned no submit_triage tool block.",
    );
  }
  const parsed = LlmModifiersSchema.safeParse(tool.input);
  if (!parsed.success)
    throw new TriageError("SCHEMA_INVALID", parsed.error.message);
  return parsed.data;
}

function responseUsage(
  result: MessageResponse,
  rates: ModelRates,
): LlmTriageResponse["usage"] {
  const usage = result.usage;
  const input = usage?.input_tokens ?? 0;
  const creation = usage?.cache_creation_input_tokens ?? 0;
  const read = usage?.cache_read_input_tokens ?? 0;
  const output = usage?.output_tokens ?? 0;
  const inputRate = rates.inputPerMillion / 1_000_000;
  const outputRate = rates.outputPerMillion / 1_000_000;
  const cacheReadMultiplier = rates.cacheReadMultiplier ?? 0.1;
  return {
    inputTokens: input + creation + read,
    outputTokens: output,
    costUsd:
      input * inputRate +
      creation * inputRate * 1.25 +
      read * inputRate * cacheReadMultiplier +
      output * outputRate,
  };
}

export class AnthropicClient implements LlmClient {
  private readonly fetchFn: typeof fetch;
  private readonly rates: ModelRates;
  constructor(private readonly options: AnthropicClientOptions) {
    this.fetchFn = options.fetchFn ?? fetch;
    this.rates = options.rates ?? resolveAnthropicRates(options.model);
  }

  async triageTicket(
    input: LlmTriageInput,
    signal?: AbortSignal,
  ): Promise<LlmTriageResponse> {
    const response = await requestMessage(
      input,
      this.options,
      this.fetchFn,
      signal,
    );
    if (!response.ok) await throwHttpError(response, this.options.apiKey);
    let result: MessageResponse;
    try {
      result = (await response.json()) as MessageResponse;
    } catch {
      throw new TriageError(
        "SCHEMA_INVALID",
        "Anthropic returned malformed JSON.",
      );
    }
    return {
      modifiers: parseToolInput(result),
      model: this.options.model,
      usage: responseUsage(result, this.rates),
    };
  }
}
