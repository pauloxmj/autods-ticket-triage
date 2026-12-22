import { readFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { resolve } from "node:path";
import { TriageError } from "../core/errors.js";
import { TicketRowSchema } from "../core/schemas.js";
import { createClient, describeProviderConfig } from "../llm/createClient.js";
import { runTriagePipeline } from "./pipeline.js";

const bodyLimit = 10 * 1024 * 1024;
const maxTickets = 500;
type LocalApiError = Error & { statusCode?: number };
type Middleware = (
  req: IncomingMessage,
  res: ServerResponse,
  next: () => void,
) => void;

function isAllowedLocalOrigin(origin: string | undefined): boolean {
  if (!origin) return true;
  try {
    return ["localhost", "127.0.0.1", "[::1]"].includes(
      new URL(origin).hostname,
    );
  } catch {
    return false;
  }
}

function sendJson(res: ServerResponse, status: number, value: unknown) {
  res.statusCode = status;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("x-content-type-options", "nosniff");
  res.end(JSON.stringify(value));
}

function readBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolveBody, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let settled = false;
    const fail = (message: string, statusCode: number) => {
      if (settled) return;
      settled = true;
      reject(Object.assign(new Error(message), { statusCode }));
    };
    req.on("data", (chunk: Buffer | string) => {
      if (settled) return;
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      size += buffer.length;
      if (size > bodyLimit) {
        fail("Request body exceeds the 10 MB limit.", 413);
        req.resume();
        return;
      }
      chunks.push(buffer);
    });
    req.on("error", (error) => fail(error.message, 400));
    req.on("end", () => {
      if (settled) return;
      try {
        resolveBody(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        fail("Request body must be valid JSON.", 400);
      }
    });
  });
}

function safeMessage(error: unknown, env: Record<string, string | undefined>) {
  let message = error instanceof Error ? error.message : "Local triage failed.";
  for (const key of [env.ANTHROPIC_API_KEY, env.GEMINI_API_KEY].map((value) =>
    value?.trim(),
  ))
    if (key) message = message.replaceAll(key, "[redacted API key]");
  return message;
}

async function runRequest(
  req: IncomingMessage,
  res: ServerResponse,
  root: string,
  loadEnv: () => Record<string, string | undefined>,
) {
  let env: Record<string, string | undefined> = {};
  try {
    const body = await readBody(req);
    const ticketsInput =
      body && typeof body === "object" && "tickets" in body
        ? body.tickets
        : undefined;
    if (!Array.isArray(ticketsInput) || ticketsInput.length === 0) {
      sendJson(res, 400, {
        error: "Request must include a non-empty tickets array.",
      });
      return;
    }
    if (ticketsInput.length > maxTickets) {
      sendJson(res, 400, {
        error: `Request cannot exceed ${maxTickets} tickets.`,
      });
      return;
    }
    const tickets = ticketsInput.map((ticket, index) => {
      const parsed = TicketRowSchema.safeParse(ticket);
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        const field = issue?.path.length ? ` (${issue.path.join(".")})` : "";
        throw Object.assign(
          new Error(
            `Ticket ${index + 1}${field} is invalid: ${issue?.message}`,
          ),
          { statusCode: 400 },
        );
      }
      return parsed.data;
    });
    env = loadEnv();
    const config = describeProviderConfig(env);
    if (!config.ready) {
      sendJson(res, 400, {
        error: config.error ?? "Provider configuration is not ready.",
      });
      return;
    }
    const guideMarkdown = await readFile(
      resolve(root, "data/product-issues-guide.md"),
      "utf8",
    );
    const llmClient = createClient(config.provider, { env });
    res.statusCode = 200;
    res.setHeader("content-type", "application/x-ndjson; charset=utf-8");
    res.setHeader("cache-control", "no-cache");
    res.setHeader("x-content-type-options", "nosniff");
    res.flushHeaders();
    const controller = new AbortController();
    res.on("close", () => {
      if (!res.writableEnded) controller.abort();
    });
    const output = await runTriagePipeline({
      tickets,
      guideMarkdown,
      llmClient,
      clock: () => new Date(),
      concurrency: config.concurrency,
      delayMs: config.delayMs,
      signal: controller.signal,
      onTicketDone: (completed, total, ticketId) => {
        if (!res.writableEnded)
          res.write(
            `${JSON.stringify({ type: "progress", completed, total, ticketId })}\n`,
          );
      },
    });
    if (!res.writableEnded) {
      res.write(`${JSON.stringify({ type: "done", output })}\n`);
      res.end();
    }
  } catch (error) {
    const message = safeMessage(error, env);
    if (res.headersSent) {
      if (!res.writableEnded) {
        res.write(`${JSON.stringify({ type: "error", message })}\n`);
        res.end();
      }
      return;
    }
    const status =
      (error as LocalApiError).statusCode ??
      (error instanceof TriageError && error.code !== "LLM_ERROR" ? 400 : 500);
    sendJson(res, status, { error: message });
  }
}

export function createLocalTriageMiddleware(options: {
  root: string;
  loadEnv: () => Record<string, string | undefined>;
}): Middleware {
  return (req, res, next) => {
    const pathname = new URL(req.url ?? "/", "http://localhost").pathname;
    if (req.method === "GET" && pathname === "/api/local-triage/config") {
      sendJson(res, 200, describeProviderConfig(options.loadEnv()));
      return;
    }
    if (req.method === "POST" && pathname === "/api/local-triage/run") {
      if (!isAllowedLocalOrigin(req.headers.origin)) {
        sendJson(res, 403, { error: "Cross-origin requests are not allowed." });
        return;
      }
      const contentType = req.headers["content-type"];
      if (
        contentType &&
        !contentType.toLowerCase().includes("application/json")
      ) {
        sendJson(res, 415, { error: "Content-Type must be application/json." });
        return;
      }
      void runRequest(req, res, options.root, options.loadEnv);
      return;
    }
    next();
  };
}
