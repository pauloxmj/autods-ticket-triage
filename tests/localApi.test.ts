import type { IncomingMessage, ServerResponse } from "node:http";
import { PassThrough } from "node:stream";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createLocalTriageMiddleware } from "../src/cli/localApi.js";

const ticket = {
  ticket_id: "T018",
  created_at: "2027-01-12",
  customer_name: "Test Customer",
  customer_email: "private@example.test",
  store_name: "Test Store",
  platform: "Shopify",
  supplier: "CJ",
  store_status: "disconnected",
  products_in_monitoring: "2",
  plan_product_limit: "10",
  product_variants: "120",
  error_shown: "",
  assigned_agent: "Agent A",
  message: "Please reconnect my store. My api key is FAKEKEY-abc.",
};

async function requestLocalApi(
  method: string,
  url: string,
  env: Record<string, string | undefined>,
  body?: unknown,
  headers: Record<string, string> = {},
  rawBody?: string,
) {
  const req = new PassThrough() as PassThrough & IncomingMessage;
  req.method = method;
  req.url = url;
  req.headers = headers;
  const res = new PassThrough() as PassThrough & ServerResponse;
  res.statusCode = 200;
  let headersSent = false;
  Object.defineProperty(res, "headersSent", { get: () => headersSent });
  res.setHeader = () => res;
  res.flushHeaders = () => {
    headersSent = true;
  };
  const chunks: Buffer[] = [];
  res.on("data", (chunk: Buffer) => chunks.push(chunk));
  const finished = new Promise<string>((resolve) =>
    res.on("end", () => resolve(Buffer.concat(chunks).toString("utf8"))),
  );
  createLocalTriageMiddleware({ root: process.cwd(), loadEnv: () => env })(
    req,
    res,
    () => {
      res.statusCode = 404;
      res.end();
    },
  );
  if (rawBody !== undefined) req.end(rawBody);
  else if (body !== undefined) req.end(JSON.stringify(body));
  else req.end();
  return { res, text: await finished };
}

describe("local triage API", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("returns safe provider configuration and never exposes credentials", async () => {
    const { res, text } = await requestLocalApi(
      "GET",
      "/api/local-triage/config",
      {
        LLM_PROVIDER: "anthropic",
        ANTHROPIC_API_KEY: "server-only-secret",
        GEMINI_API_KEY: "also-server-only-secret",
      },
    );
    expect(res.statusCode).toBe(200);
    expect(text).toContain('"ready":true');
    expect(text).not.toContain("server-only-secret");
    expect(text).not.toContain("also-server-only-secret");
  });

  it("validates CSV rows before processing", async () => {
    const { res, text } = await requestLocalApi(
      "POST",
      "/api/local-triage/run",
      { LLM_PROVIDER: "stub" },
      { tickets: [{ ticket_id: "bad" }] },
      { "content-type": "application/json" },
    );
    expect(res.statusCode).toBe(400);
    expect(JSON.parse(text)).toMatchObject({
      error: expect.stringContaining("Ticket 1 (created_at) is invalid"),
    });
  });

  it("streams progress and a redacted result for a valid row", async () => {
    const { res, text } = await requestLocalApi(
      "POST",
      "/api/local-triage/run",
      { LLM_PROVIDER: "stub" },
      { tickets: [ticket] },
      { "content-type": "application/json" },
    );
    expect(res.statusCode).toBe(200);
    expect(text).toContain('"type":"progress"');
    expect(text).toContain('"type":"done"');
    expect(text).toContain("[REDACTED_API_KEY]");
    expect(text).not.toContain("FAKEKEY-abc");
    expect(text).not.toContain("private@example.test");
    expect(text).not.toContain("customer_email");
  });

  it("blocks cross-origin and non-JSON run requests", async () => {
    const crossOrigin = await requestLocalApi(
      "POST",
      "/api/local-triage/run",
      { LLM_PROVIDER: "stub" },
      { tickets: [ticket] },
      { origin: "https://evil.example", "content-type": "application/json" },
    );
    expect(crossOrigin.res.statusCode).toBe(403);
    expect(crossOrigin.text).toContain(
      "Cross-origin requests are not allowed.",
    );
    const textRequest = await requestLocalApi(
      "POST",
      "/api/local-triage/run",
      { LLM_PROVIDER: "stub" },
      { tickets: [ticket] },
      { "content-type": "text/plain" },
    );
    expect(textRequest.res.statusCode).toBe(415);
  });

  it("rejects empty tickets, malformed JSON, over-limit requests, and missing provider credentials", async () => {
    for (const body of [
      { tickets: [] },
      { tickets: Array(501).fill(ticket) },
    ]) {
      const result = await requestLocalApi(
        "POST",
        "/api/local-triage/run",
        { LLM_PROVIDER: "stub" },
        body,
        { "content-type": "application/json" },
      );
      expect(result.res.statusCode).toBe(400);
    }
    const malformed = await requestLocalApi(
      "POST",
      "/api/local-triage/run",
      { LLM_PROVIDER: "stub" },
      undefined,
      { "content-type": "application/json" },
      "{",
    );
    expect(malformed.res.statusCode).toBe(400);
    const unconfigured = await requestLocalApi(
      "POST",
      "/api/local-triage/run",
      { LLM_PROVIDER: "anthropic" },
      { tickets: [ticket] },
      { "content-type": "application/json" },
    );
    expect(unconfigured.res.statusCode).toBe(400);
    expect(unconfigured.text).toContain("ANTHROPIC_API_KEY is required");
  });

  it("redacts echoed API keys from streamed error events", async () => {
    const apiKey = "server-only-api-key";
    vi.stubGlobal(
      "fetch",
      async () =>
        new Response(
          JSON.stringify({
            error: {
              type: "authentication_error",
              message: `Rejected ${apiKey}`,
            },
          }),
          { status: 401 },
        ),
    );
    const { res, text } = await requestLocalApi(
      "POST",
      "/api/local-triage/run",
      {
        LLM_PROVIDER: "anthropic",
        ANTHROPIC_API_KEY: apiKey,
        ANTHROPIC_MODEL: "claude-haiku-5-5",
      },
      { tickets: [ticket] },
      { "content-type": "application/json" },
    );
    expect(res.statusCode).toBe(200);
    expect(text).toContain('"type":"error"');
    expect(text).not.toContain(apiKey);
    expect(text).toContain("[REDACTED]");
  });
});
