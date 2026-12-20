import { TriageError } from "../core/errors.js";
export const CONCURRENCY = 10;
export async function runWithConcurrency<T, R>(
  items: T[],
  worker: (item: T) => Promise<R>,
  limit = CONCURRENCY,
): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        const item = items[i];
        if (item !== undefined) out[i] = await worker(item);
      }
    }),
  );
  return out;
}
export async function withRetry<T>(
  fn: () => Promise<T>,
  attempts = 3,
  delayMs = 100,
  isRetryable: (error: unknown) => boolean = (error) =>
    !(error instanceof TriageError) || error.code === "LLM_ERROR",
): Promise<T> {
  let error: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (e) {
      error = e;
      if (!isRetryable(e)) throw e;
      if (i + 1 < attempts)
        await new Promise((r) => setTimeout(r, delayMs * 2 ** i));
    }
  }
  throw error;
}
