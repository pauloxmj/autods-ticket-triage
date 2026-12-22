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
async function wait(ms: number, signal?: AbortSignal) {
  if (ms <= 0 || signal?.aborted) return;
  await new Promise<void>((resolve) => {
    const finish = () => {
      signal?.removeEventListener("abort", finish);
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(finish, ms);
    signal?.addEventListener("abort", finish, {
      once: true,
    });
  });
}
export async function runWithConcurrency<T, R>(
  items: T[],
  worker: (item: T) => Promise<R>,
  limit = CONCURRENCY,
  delayMs = 0,
  signal?: AbortSignal,
): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  let nextStart = Date.now();
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length && !signal?.aborted) {
        const i = next++;
        const item = items[i];
        const start = Math.max(nextStart, Date.now());
        nextStart = start + Math.max(0, delayMs);
        await wait(start - Date.now(), signal);
        if (signal?.aborted) return;
        if (item !== undefined) {
          out[i] = await worker(item);
        }
      }
    }),
  );
  if (signal?.aborted)
    throw new DOMException("Operation aborted", "AbortError");
  return out;
}
export async function withRetry<T>(
  fn: () => Promise<T>,
  attempts = 6,
  delayMs?: number,
  isRetryable: (error: unknown) => boolean = isRetryableError,
  signal?: AbortSignal,
): Promise<T> {
  let error: unknown;
  for (let i = 0; i < attempts; i++) {
    if (signal?.aborted)
      throw new DOMException("Operation aborted", "AbortError");
    try {
      return await fn();
    } catch (e) {
      error = e;
      if (signal?.aborted) throw e;
      if (!isRetryable(e)) throw e;
      const backoffs = [5000, 15000, 30000, 60000, 90000];
      const baseDelay =
        e instanceof TriageError && e.retryAfterMs !== undefined
          ? e.retryAfterMs
          : (delayMs ?? backoffs[i] ?? 90000);
      const retryDelay =
        delayMs !== undefined ||
        (e instanceof TriageError && e.retryAfterMs !== undefined)
          ? baseDelay
          : baseDelay * (0.8 + Math.random() * 0.4);
      if (i + 1 < attempts) {
        await wait(retryDelay, signal);
        if (signal?.aborted)
          throw new DOMException("Operation aborted", "AbortError");
      }
    }
  }
  throw error;
}
