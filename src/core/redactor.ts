import { TriageError } from "./errors.js";
export type RedactionKind = "card" | "api_key" | "credentials" | "phone";
export function redactMessage(raw: string) {
  let text = raw;
  const kinds: RedactionKind[] = [];
  const tokens: string[] = [];
  const swap = (re: RegExp, label: string, kind: RedactionKind) => {
    text = text.replace(re, (m) => {
      tokens.push(m);
      if (!kinds.includes(kind)) kinds.push(kind);
      return label;
    });
  };
  swap(
    /\b(?:\d[ -]*?){13,19}\b(?:\s*,?\s*exp(?:iry)?\s*[:=]?\s*\d{1,2}\/\d{2,4})?(?:\s*,?\s*(?:cvv|cvc)\s*[:=]?\s*\d{3,4})?/gi,
    "[REDACTED_CARD]",
    "card",
  );
  swap(
    /\b(?:FAKEKEY-[A-Za-z0-9-]+|(?:shpat|shpca|sk_live|pk_live)_[A-Za-z0-9_-]+|(?:key|token|secret)\s*[:=]\s*[^\s,;]+)/gi,
    "[REDACTED_API_KEY]",
    "api_key",
  );
  swap(
    /\b(?:user(?:name)?\s+\S+\s*,?\s*)?(?:password|pwd)(?!\s+(?:yesterday|today|recently|last\b|change\b|changed\b|reset\b|updated\b))\s*[:=]?\s*(?!changed\b|change\b|reset\b|updated\b)(?:"[^"]+"|'[^']+'|[^\s,;]+)/gi,
    "[REDACTED_CREDENTIALS]",
    "credentials",
  );
  swap(/\+?\d[\d ()-]{7,}\d/g, "[REDACTED_PHONE]", "phone");
  return {
    sanitizedMessage: text,
    redactionsApplied: kinds,
    redactedTokens: tokens,
  };
}
export function assertNoSecretLeak(
  text: string,
  extractedTokens: string[] = [],
): void {
  const risky =
    /(?:FAKEKEY-|shpat_|shpca_|sk_live_|pk_live_)\S+|\b(?:\d[ -]*?){13,19}\b|\b(?:password|pwd)\s*[:=]\s*\S+|\b(?:cvv|cvc)\s*[:=]?\s*\d{3,4}\b|\bexp(?:iry)?\s*[:=]?\s*\d{1,2}\/\d{2,4}\b/i;
  if (
    risky.test(text) ||
    extractedTokens.some((t) => t.length > 3 && text.includes(t))
  )
    throw new TriageError("SECRET_LEAK", "Secret detected in generated text.");
}
