export type TriageErrorCode =
  | "CSV_INVALID"
  | "SECRET_LEAK"
  | "LLM_ERROR"
  | "SCHEMA_INVALID";
export class TriageError extends Error {
  constructor(
    public readonly code: TriageErrorCode,
    message: string,
    public readonly httpStatus?: number,
    public readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = "TriageError";
  }
}
