import { TriageError } from "../core/errors.js";
export const CONCURRENCY = 10;
export function isRetryableError(error: unknown): boolean {
  if (!(error instanceof TriageError)) {
    return (
      error instanceof TypeError ||
      (error instanceof Error &&
        ["AbortError", "TimeoutError"].includes(error.name))
    );
  }
  if (error.code !== "LLM_ERROR") return false;
  if (/perday|daily[ -]?quota|quota.*per day/i.test(error.message))
    return false;
  return (
    error.httpStatus === 429 ||
    (error.httpStatus !== undefined && error.httpStatus >= 500)
  );
}
async function wait(ms: number) {
  if (ms > 0) await new Promise((resolve) => setTimeout(resolve, ms));
}
export async function runWithConcurrency<T, R>(
  items: T[],
  worker: (item: T) => Promise<R>,
  limit = CONCURRENCY,
  delayMs = 0,
): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  let nextStart = Date.now();
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        const item = items[i];
        const start = Math.max(nextStart, Date.now());
        nextStart = start + Math.max(0, delayMs);
        await wait(start - Date.now());
        if (item !== undefined) {
          out[i] = await worker(item);
        }
      }
    }),
  );
  return out;
}
export async function withRetry<T>(
  fn: () => Promise<T>,
  attempts = 4,
  delayMs?: number,
  isRetryable: (error: unknown) => boolean = isRetryableError,
): Promise<T> {
  let error: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (e) {
      error = e;
      if (!isRetryable(e)) throw e;
      const backoffs = [5000, 15000, 30000];
      const baseDelay =
        e instanceof TriageError && e.retryAfterMs !== undefined
          ? e.retryAfterMs
          : (delayMs ?? backoffs[i] ?? 30000);
      const retryDelay =
        delayMs !== undefined ||
        (e instanceof TriageError && e.retryAfterMs !== undefined)
          ? baseDelay
          : baseDelay * (0.8 + Math.random() * 0.4);
      if (i + 1 < attempts) await wait(retryDelay);
    }
  }
  throw error;
}
