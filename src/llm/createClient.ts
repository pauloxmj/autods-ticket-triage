import { TriageError } from "../core/errors.js";
import { StubLlmClient } from "./stubClient.js";
export function createClient(provider = process.env.LLM_PROVIDER ?? "stub") {
  if (provider === "stub") return new StubLlmClient();
  throw new TriageError(
    "LLM_ERROR",
    `Provider "${provider}" is not implemented. Set LLM_PROVIDER=stub or add an LlmClient adapter.`,
  );
}
