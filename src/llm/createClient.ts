import { TriageError } from "../core/errors.js";
import {
  AnthropicClient,
  type ModelRates,
  resolveAnthropicRates,
} from "./anthropicClient.js";
import { GeminiClient } from "./geminiClient.js";
import { StubLlmClient } from "./stubClient.js";

type ClientOptions = { apiKey?: string; model?: string; rates?: ModelRates };

function envRate(name: string): number | undefined {
  const value = process.env[name]?.trim();
  if (!value) return undefined;
  const rate = Number(value);
  if (!Number.isFinite(rate) || rate < 0)
    throw new TriageError(
      "LLM_ERROR",
      `${name} must be a non-negative number.`,
    );
  return rate;
}

export function createClient(
  provider = process.env.LLM_PROVIDER?.trim() || "stub",
  options?: ClientOptions,
) {
  if (provider === "stub") return new StubLlmClient();
  if (provider === "gemini") {
    const apiKey = options?.apiKey ?? process.env.GEMINI_API_KEY;
    if (!apiKey)
      throw new TriageError(
        "LLM_ERROR",
        "GEMINI_API_KEY is required when LLM_PROVIDER=gemini.",
      );
    return new GeminiClient({
      apiKey,
      model:
        options?.model ??
        (process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite"),
    });
  }
  if (provider === "anthropic") {
    const apiKey = options?.apiKey ?? process.env.ANTHROPIC_API_KEY;
    if (!apiKey)
      throw new TriageError(
        "LLM_ERROR",
        "ANTHROPIC_API_KEY is required when LLM_PROVIDER=anthropic.",
      );
    const model =
      options?.model ??
      (process.env.ANTHROPIC_MODEL?.trim() || "claude-haiku-5-5");
    const defaults = resolveAnthropicRates(model);
    const rates = options?.rates ?? {
      inputPerMillion:
        envRate("ANTHROPIC_INPUT_COST_PER_M") ?? defaults.inputPerMillion,
      outputPerMillion:
        envRate("ANTHROPIC_OUTPUT_COST_PER_M") ?? defaults.outputPerMillion,
      cacheReadMultiplier: defaults.cacheReadMultiplier,
    };
    return new AnthropicClient({ apiKey, model, rates });
  }
  throw new TriageError(
    "LLM_ERROR",
    `Provider "${provider}" is not implemented. Set LLM_PROVIDER to "stub", "anthropic", or "gemini".`,
  );
}
