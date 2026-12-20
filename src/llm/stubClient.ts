import type { LlmClient, LlmTriageInput, LlmTriageResponse } from "./types.js";
// Dry-run/test stub. Heuristics here are intentionally not part of the pure core.
export class StubLlmClient implements LlmClient {
  async triageTicket(input: LlmTriageInput): Promise<LlmTriageResponse> {
    const s = input.sanitizedMessage.toLowerCase();
    const isBilling =
      /refund|charge|invoice|vat|renewal|card was declined|plan price|price go up/.test(
        s,
      );
    const reconnectAttemptsExhausted =
      /reconnected .*twice|reconnected twice/.test(s);
    const isVague = s.trim().length < 20;
    const language = /\b(hola|mi tienda|qué hago)\b/.test(s)
      ? "es"
      : /\b(olá|estoque|faixas)\b/.test(s)
        ? "pt"
        : /\b(hallo|der import)\b/.test(s)
          ? "de"
          : /\b(bonjour|mon produit)\b/.test(s)
            ? "fr"
            : "en";
    return {
      modifiers: {
        isBilling,
        reconnectAttemptsExhausted,
        isVague,
        language,
        draftReply: isBilling
          ? "I have routed this to our Billing team for review."
          : "Thanks for contacting us. Please follow the relevant steps in the support guide; our team can help if the issue continues.",
        internalNote: "Offline dry-run stub; review before sending.",
      },
      usage: { inputTokens: 0, outputTokens: 0, costUsd: 0 },
      model: "stub",
    };
  }
}
