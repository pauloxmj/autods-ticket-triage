import { TriageError } from "../core/errors.js";
import {
  AnthropicClient,
  type ModelRates,
  resolveAnthropicRates,
} from "./anthropicClient.js";
import { GeminiClient } from "./geminiClient.js";
import { StubLlmClient } from "./stubClient.js";

export type ClientOptions = {
  apiKey?: string;
  model?: string;
  rates?: ModelRates;
  env?: Record<string, string | undefined>;
};

function envRate(
  name: string,
  env: Record<string, string | undefined>,
): number | undefined {
  const value = env[name]?.trim();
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
  const env = options?.env ?? process.env;
  if (provider === "stub") return new StubLlmClient();
  if (provider === "gemini") {
    const apiKey = (options?.apiKey ?? env.GEMINI_API_KEY)?.trim();
    if (!apiKey)
      throw new TriageError(
        "LLM_ERROR",
        "GEMINI_API_KEY is required when LLM_PROVIDER=gemini.",
      );
    return new GeminiClient({
      apiKey,
      model:
        options?.model ?? (env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite"),
    });
  }
  if (provider === "anthropic") {
    const apiKey = (options?.apiKey ?? env.ANTHROPIC_API_KEY)?.trim();
    if (!apiKey)
      throw new TriageError(
        "LLM_ERROR",
        "ANTHROPIC_API_KEY is required when LLM_PROVIDER=anthropic.",
      );
    const model =
      options?.model ?? (env.ANTHROPIC_MODEL?.trim() || "claude-haiku-5-5");
    const defaults = resolveAnthropicRates(model);
    const rates = options?.rates ?? {
      inputPerMillion:
        envRate("ANTHROPIC_INPUT_COST_PER_M", env) ?? defaults.inputPerMillion,
      outputPerMillion:
        envRate("ANTHROPIC_OUTPUT_COST_PER_M", env) ??
        defaults.outputPerMillion,
      cacheReadMultiplier: defaults.cacheReadMultiplier,
    };
    return new AnthropicClient({ apiKey, model, rates });
  }
  throw new TriageError(
    "LLM_ERROR",
    `Provider "${provider}" is not implemented. Set LLM_PROVIDER to "stub", "anthropic", or "gemini".`,
  );
}

function integerSetting(
  value: string | undefined,
  fallback: number,
  allowZero: boolean,
): number {
  if (value === undefined || value.trim() === "") return fallback;
  const parsed = Number(value);
  return Number.isInteger(parsed) && (allowZero ? parsed >= 0 : parsed > 0)
    ? parsed
    : fallback;
}

export function describeProviderConfig(
  env: Record<string, string | undefined> = process.env,
) {
  const provider = env.LLM_PROVIDER?.trim() || "stub";
  const model =
    provider === "anthropic"
      ? env.ANTHROPIC_MODEL?.trim() || "claude-haiku-5-5"
      : provider === "gemini"
        ? env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite"
        : provider;
  const concurrency = integerSetting(
    env.LLM_CONCURRENCY,
    provider === "gemini" ? 1 : provider === "anthropic" ? 5 : 10,
    false,
  );
  const delayMs = integerSetting(
    env.LLM_DELAY_MS,
    provider === "gemini" ? 4500 : 0,
    true,
  );
  try {
    createClient(provider, { env });
    return { provider, model, concurrency, delayMs, ready: true as const };
  } catch (error) {
    return {
      provider,
      model,
      concurrency,
      delayMs,
      ready: false as const,
      error:
        error instanceof Error
          ? error.message
          : "Provider configuration is invalid.",
    };
  }
}
