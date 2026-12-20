import { TriageError } from "./errors.js";
export type RedactionKind = "card" | "api_key" | "credentials" | "phone";
const passwordWords = "password|passwd|pwd|senha|contraseña";
const passwordLike = /[0-9!@#$%^&*+=~|<>/\\_-]/;

export function redactMessage(raw: string) {
  let text = raw;
  const kinds: RedactionKind[] = [];
  const tokens: string[] = [];
  const mark = (kind: RedactionKind) => {
    if (!kinds.includes(kind)) kinds.push(kind);
  };
  const swap = (re: RegExp, label: string, kind: RedactionKind) => {
    text = text.replace(re, (m) => {
      tokens.push(m);
      mark(kind);
      return label;
    });
  };
  const credentials = new RegExp(
    `\\b(?:user(?:name)?\\s*[:=]?\\s+([^\\s,;]+)\\s*,?\\s*)?(${passwordWords})(\\s*[:=]\\s*|\\s+(?:is|é|es)\\s+|(\\s+))(?:"([^"]+)"|'([^']+)'|([^\\s,;]+))`,
    "gi",
  );
  text = text.replace(
    credentials,
    (
      match,
      user: string,
      _word: string,
      separator: string,
      spaceOnly: string,
      dq: string,
      sq: string,
      plain: string,
    ) => {
      const value = dq ?? sq ?? plain ?? "";
      const paired = Boolean(user);
      const unquotedValue = dq || sq ? value : value.replace(/[.?!]+$/, "");
      if (
        !dq &&
        !sq &&
        /^\s+(?:is|é|es)\s+$/i.test(separator) &&
        !passwordLike.test(unquotedValue)
      )
        return match;
      if (!paired && spaceOnly && !passwordLike.test(unquotedValue))
        return match;
      tokens.push(value);
      if (user) tokens.push(user);
      mark("credentials");
      return "[REDACTED_CREDENTIALS]";
    },
  );
  swap(/\b(?:\d[ -]*?){13,19}\b/gi, "[REDACTED_CARD]", "card");
  swap(
    /\b(?:FAKEKEY-[A-Za-z0-9-]+|(?:shpat|shpca|sk_live|pk_live)_[A-Za-z0-9_-]+)/gi,
    "[REDACTED_API_KEY]",
    "api_key",
  );
  text = text.replace(
    /\b(?:api\s+key|access\s+key|key|token|secret)(\s*[:=]\s*|\s+(?:is|é|es)\s+)([^\s,;]+)/gi,
    (match, separator: string, secret: string) => {
      if (secret.startsWith("[REDACTED_")) return secret;
      if (/^\s+(?:is|é|es)\s+$/i.test(separator)) {
        const value = secret.replace(/[.?!]+$/, "");
        if (!passwordLike.test(value)) return match;
      }
      tokens.push(secret);
      mark("api_key");
      return "[REDACTED_API_KEY]";
    },
  );
  swap(/\b(?:cvv|cvc)\s*[:=]?\s*\d{3,4}\b/gi, "[REDACTED_CARD]", "card");
  swap(
    /\bexp(?:iry)?\s*[:=]?\s*\d{1,2}\/\d{2,4}\b/gi,
    "[REDACTED_CARD]",
    "card",
  );
  text = text.replace(/\+?\d[\d ()-]{7,}\d/g, (match) => {
    if (
      /^(?:\d{4}[-/]\d{2}[-/]\d{2}|\d{2}\/\d{2}\/\d{4}|\d{2}-\d{2}-\d{4})(?:\s+\d{2})?$/.test(
        match,
      )
    )
      return match;
    tokens.push(match);
    mark("phone");
    return "[REDACTED_PHONE]";
  });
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
  const lower = text.toLowerCase();
  const risky =
    /(?:FAKEKEY-|shpat_|shpca_|sk_live_|pk_live_)\S+|\b(?:\d[ -]*?){13,19}\b|\b(?:cvv|cvc)\s*[:=]?\s*\d{3,4}\b|\bexp(?:iry)?\s*[:=]?\s*\d{1,2}\/\d{2,4}\b|\b(?:api\s+key|access\s+key|key|token|secret|password|passwd|pwd|senha|contraseña)\s*[:=]\s*(?!\[REDACTED_)[^\s,;]+/i.test(
      text,
    ) ||
    /\b(?:api\s+key|access\s+key|key|token|secret|password|passwd|pwd|senha|contraseña)\s+(?:is|é|es)\s+(?!\[REDACTED_)(?=[^\s,;]*[0-9!@#$%^&*+=~|<>/\\_-])[^\s,;]+/i.test(
      text,
    );
  if (
    risky ||
    extractedTokens.some(
      (token) => token.length > 3 && lower.includes(token.toLowerCase()),
    )
  )
    throw new TriageError("SECRET_LEAK", "Secret detected in generated text.");
}
