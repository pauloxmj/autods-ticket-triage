import { TicketRowSchema, TriageOutputSchema } from "@/core/schemas.js";
import type { TicketRow, TriageOutput } from "@/core/schemas.js";

export type ImportProgress = {
  phase: "reading" | "parsing" | "processing";
  completed: number;
  total: number;
  currentTicketId?: string;
};

export function parseCsvRows(text: string): Record<string, string>[] {
  const source = text.replace(/^\uFEFF/, "");
  const table: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const pushRow = () => {
    row.push(cell.trim());
    if (row.some((value) => value !== "")) table.push(row);
    row = [];
    cell = "";
  };
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (quoted && char === '"' && source[i + 1] === '"') {
      cell += '"';
      i += 1;
    } else if (char === '"') quoted = !quoted;
    else if (!quoted && char === ",") {
      row.push(cell.trim());
      cell = "";
    } else if (!quoted && (char === "\n" || char === "\r")) {
      if (char === "\r" && source[i + 1] === "\n") i += 1;
      pushRow();
    } else cell += char;
  }
  if (quoted) throw new Error("CSV contains an unterminated quoted field.");
  if (cell !== "" || row.length > 0) pushRow();
  const headers = table.shift();
  if (!headers) return [];
  return table.map((values) =>
    Object.fromEntries(headers.map((header, i) => [header, values[i] ?? ""])),
  );
}

export function parseTriageJson(content: string): TriageOutput {
  let value: unknown;
  try {
    value = JSON.parse(content);
  } catch {
    throw new Error("Invalid JSON file.");
  }
  const parsed = TriageOutputSchema.safeParse(value);
  if (!parsed.success)
    throw new Error(`Invalid triage JSON: ${parsed.error.issues[0]?.message}`);
  return parsed.data;
}

export function parseCsvTickets(content: string): TicketRow[] {
  const rows = parseCsvRows(content);
  if (rows.length === 0) throw new Error("CSV contains no ticket rows.");
  return rows.map((row, index) => {
    const parsed = TicketRowSchema.safeParse(row);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const field = issue?.path.length ? ` (${issue.path.join(".")})` : "";
      throw new Error(
        `CSV row ${index + 2}${field} is invalid: ${issue?.message}`,
      );
    }
    return parsed.data;
  });
}

export type LocalProviderConfig = {
  provider: string;
  model: string;
  concurrency: number;
  delayMs: number;
  ready: boolean;
  error?: string;
};

export async function fetchLocalProviderConfig(
  fetchFn: typeof fetch = fetch,
): Promise<LocalProviderConfig> {
  const response = await fetchFn("/api/local-triage/config");
  if (!response.ok)
    throw new Error("Unable to read local provider configuration.");
  return (await response.json()) as LocalProviderConfig;
}

type LocalEvent =
  | { type: "progress"; completed: number; total: number; ticketId: string }
  | { type: "done"; output: unknown }
  | { type: "error"; message: string };

function parseLocalEvent(line: string): LocalEvent {
  let value: unknown;
  try {
    value = JSON.parse(line);
  } catch {
    throw new Error("Invalid response from local triage server.");
  }
  if (!value || typeof value !== "object" || !("type" in value))
    throw new Error("Invalid response from local triage server.");
  const event = value as Record<string, unknown>;
  if (
    event.type === "progress" &&
    typeof event.completed === "number" &&
    typeof event.total === "number" &&
    typeof event.ticketId === "string"
  )
    return {
      type: "progress",
      completed: event.completed,
      total: event.total,
      ticketId: event.ticketId,
    };
  if (event.type === "done") return { type: "done", output: event.output };
  if (event.type === "error" && typeof event.message === "string")
    return { type: "error", message: event.message };
  throw new Error("Invalid response from local triage server.");
}

async function* readNdjson(body: ReadableStream<Uint8Array>) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let pending = "";
  while (true) {
    const { done, value } = await reader.read();
    if (value) pending += decoder.decode(value, { stream: !done });
    if (done) pending += decoder.decode();
    const lines = pending.split("\n");
    pending = lines.pop() ?? "";
    for (const line of lines) if (line.trim()) yield parseLocalEvent(line);
    if (done) break;
  }
  if (pending.trim()) yield parseLocalEvent(pending);
}

export async function runLocalLlmTriage(
  tickets: TicketRow[],
  onProgress?: (progress: ImportProgress) => void,
  fetchFn: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<TriageOutput> {
  const response = await fetchFn("/api/local-triage/run", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ tickets }),
    signal,
  });
  if (!response.ok) {
    let message = `Local triage request failed (HTTP ${response.status}).`;
    try {
      const body = (await response.json()) as { error?: string };
      if (body.error) message = body.error;
    } catch {
      message = `Local triage request failed (HTTP ${response.status}).`;
    }
    throw new Error(message);
  }
  if (!response.body) throw new Error("Local triage response has no stream.");
  let result: TriageOutput | undefined;
  for await (const event of readNdjson(response.body)) {
    if (event.type === "progress")
      onProgress?.({
        phase: "processing",
        completed: event.completed,
        total: event.total,
        currentTicketId: event.ticketId,
      });
    else if (event.type === "error") throw new Error(event.message);
    else result = TriageOutputSchema.parse(event.output);
  }
  if (!result) throw new Error("Local triage stream ended before completion.");
  return result;
}
