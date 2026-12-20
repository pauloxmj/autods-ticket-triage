import { TriageError } from "../core/errors.js";
import { GeminiClient } from "./geminiClient.js";
import { StubLlmClient } from "./stubClient.js";
export function createClient(
  provider = process.env.LLM_PROVIDER?.trim() || "stub",
  geminiOptions?: { apiKey?: string; model?: string; delayMs?: number },
) {
  if (provider === "stub") return new StubLlmClient();
  if (provider === "gemini") {
    const apiKey = geminiOptions?.apiKey ?? process.env.GEMINI_API_KEY;
    if (!apiKey)
      throw new TriageError(
        "LLM_ERROR",
        "GEMINI_API_KEY is required when LLM_PROVIDER=gemini.",
      );
    return new GeminiClient({
      apiKey,
      model:
        geminiOptions?.model ??
        (process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite"),
      delayMs: geminiOptions?.delayMs,
    });
  }
  throw new TriageError(
    "LLM_ERROR",
    `Provider "${provider}" is not implemented. Set LLM_PROVIDER=stub or add an LlmClient adapter.`,
  );
}
