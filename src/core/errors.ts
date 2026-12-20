export type TriageErrorCode =
  | "CSV_INVALID"
  | "SECRET_LEAK"
  | "LLM_ERROR"
  | "SCHEMA_INVALID";
export class TriageError extends Error {
  constructor(
    public readonly code: TriageErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "TriageError";
  }
}
