import { TriageError } from "../core/errors.js";
import { LlmModifiersSchema } from "../core/schemas.js";
import type { LlmClient, LlmTriageInput, LlmTriageResponse } from "./types.js";
import { buildPrompt } from "./types.js";

type GeminiClientOptions = {
  apiKey: string;
  model: string;
  fetchFn?: typeof fetch;
};
type GeminiPart = { text?: unknown; thought?: boolean };
type GeminiResponse = {
  candidates?: Array<{ content?: { parts?: GeminiPart[] } }>;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    thoughtsTokenCount?: number;
  };
};
const systemInstruction = `Return ONLY a JSON object with exactly these keys and types: isBilling boolean; reconnectAttemptsExhausted boolean; isVague boolean; language canonical ISO-639-1 code (en, pt, es, de, fr); draftReply string in the customer's language (written for a support ticket, not live chat); internalNote concise string. Set isVague=true whenever the customer message itself is very short or non-specific (e.g., "not working", "???"), even if account data shows a likely cause—in that case explain the likely cause from Account data and end with one short confirmation question. Address every signal listed in Signals (including multi-issue tickets) and trust Account data over customer guesses. Follow every guide rule: do not promise restocks or bug ETAs, do not accept card details or credentials, do not resend reconnect steps after two failed attempts, and for billing tickets state that you are routing the ticket to the Billing team rather than telling the customer to open a new request.`;

function retryAfterMs(
  value: string | null,
  now = Date.now(),
): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const date = Date.parse(value);
  return Number.isNaN(date) ? undefined : Math.max(0, date - now);
}

function parseModifiers(
  result: GeminiResponse,
): LlmTriageResponse["modifiers"] {
  const text = result.candidates?.[0]?.content?.parts
    ?.filter((part) => !part.thought && typeof part.text === "string")
    .map((part) => part.text as string)
    .join("");
  if (!text)
    throw new TriageError("SCHEMA_INVALID", "Gemini returned no JSON text.");
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new TriageError("SCHEMA_INVALID", "Gemini returned malformed JSON.");
  }
  const validation = LlmModifiersSchema.safeParse(parsed);
  if (!validation.success)
    throw new TriageError("SCHEMA_INVALID", validation.error.message);
  return validation.data;
}

async function errorDetails(
  response: Response,
  apiKey: string,
): Promise<{ message: string; retryAfterMs?: number }> {
  let snippet = "";
  try {
    const body = (await response.json()) as {
      error?: { status?: unknown; message?: unknown };
    };
    const status =
      typeof body.error?.status === "string" ? body.error.status : "";
    const message =
      typeof body.error?.message === "string" ? body.error.message : "";
    snippet = [status, message].filter(Boolean).join(": ").slice(0, 180);
  } catch {
    /* HTTP status is sufficient when the provider body is not JSON. */
  }
  const retry = retryAfterMs(response.headers.get("Retry-After"));
  const safeSnippet = apiKey
    ? snippet.replaceAll(apiKey, "[REDACTED]")
    : snippet;
  return {
    message: safeSnippet.replace(/[\r\n\t]+/g, " ").trim(),
    retryAfterMs: retry,
  };
}

async function postGenerate(
  input: LlmTriageInput,
  apiKey: string,
  model: string,
  fetchFn: typeof fetch,
) {
  return fetchFn(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: "POST",
      signal: AbortSignal.timeout(30_000),
      headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents: [{ role: "user", parts: [{ text: buildPrompt(input) }] }],
        generationConfig: {
          responseMimeType: "application/json",
          temperature: 0.1,
          responseSchema: {
            type: "OBJECT",
            properties: {
              isBilling: { type: "BOOLEAN" },
              reconnectAttemptsExhausted: { type: "BOOLEAN" },
              isVague: { type: "BOOLEAN" },
              language: { type: "STRING" },
              draftReply: { type: "STRING" },
              internalNote: { type: "STRING" },
            },
            required: [
              "isBilling",
              "reconnectAttemptsExhausted",
              "isVague",
              "language",
              "draftReply",
              "internalNote",
            ],
          },
        },
      }),
    },
  );
}

export class GeminiClient implements LlmClient {
  private readonly fetchFn: typeof fetch;
  constructor(private readonly options: GeminiClientOptions) {
    this.fetchFn = options.fetchFn ?? fetch;
  }

  async triageTicket(input: LlmTriageInput): Promise<LlmTriageResponse> {
    const response = await postGenerate(
      input,
      this.options.apiKey,
      this.options.model,
      this.fetchFn,
    );
    if (!response.ok) {
      const details = await errorDetails(response, this.options.apiKey);
      throw new TriageError(
        "LLM_ERROR",
        `Gemini HTTP ${response.status}${details.message ? `: ${details.message}` : ""}`,
        response.status,
        details.retryAfterMs,
      );
    }
    const result = (await response.json()) as GeminiResponse;
    return {
      modifiers: parseModifiers(result),
      model: this.options.model,
      usage: {
        inputTokens: result.usageMetadata?.promptTokenCount ?? 0,
        outputTokens:
          (result.usageMetadata?.candidatesTokenCount ?? 0) +
          (result.usageMetadata?.thoughtsTokenCount ?? 0),
        costUsd: 0,
      },
    };
  }
}
