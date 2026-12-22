import { describe, expect, it } from "vitest";
import {
  isRetryableError,
  runWithConcurrency,
  withRetry,
} from "../src/cli/withRetry.js";
import { TriageError } from "../src/core/errors.js";

const llmError = (
  status?: number,
  message = "provider error",
  retryAfterMs?: number,
) => new TriageError("LLM_ERROR", message, status, retryAfterMs);

describe("retry and concurrency", () => {
  it("retries transient statuses and network errors, but rejects permanent errors", async () => {
    expect(isRetryableError(llmError(429))).toBe(true);
    expect(isRetryableError(llmError(503))).toBe(true);
    expect(isRetryableError(new TypeError("network"))).toBe(true);
    for (const error of [
      llmError(401),
      llmError(400),
      llmError(429, "daily quota exceeded"),
      llmError(),
    ])
      expect(isRetryableError(error)).toBe(false);
    let calls = 0;
    await expect(
      withRetry(
        async () => {
          calls += 1;
          if (calls < 2) throw llmError(503);
          return "ok";
        },
        2,
        0,
      ),
    ).resolves.toBe("ok");
    expect(calls).toBe(2);
  });
  it("honors retry-after and exhausts the configured attempts", async () => {
    let calls = 0;
    await expect(
      withRetry(async () => {
        calls += 1;
        throw llmError(429, "busy", 0);
      }, 2),
    ).rejects.toThrow("busy");
    expect(calls).toBe(2);
    calls = 0;
    await expect(
      withRetry(
        async () => {
          calls += 1;
          throw llmError(503);
        },
        3,
        0,
      ),
    ).rejects.toBeInstanceOf(TriageError);
    expect(calls).toBe(3);
  });
  it("does not retry or sleep when the signal is aborted during a failure", async () => {
    const controller = new AbortController();
    let calls = 0;
    await expect(
      withRetry(
        async () => {
          calls += 1;
          controller.abort();
          throw llmError(503, "aborted request");
        },
        6,
        undefined,
        undefined,
        controller.signal,
      ),
    ).rejects.toThrow("aborted request");
    expect(calls).toBe(1);
  });
  it("preserves input order when workers resolve out of order", async () => {
    const result = await runWithConcurrency(
      [20, 1, 10],
      async (delay) => {
        await new Promise((resolve) => setTimeout(resolve, delay));
        return delay;
      },
      3,
    );
    expect(result).toEqual([20, 1, 10]);
  });
});
