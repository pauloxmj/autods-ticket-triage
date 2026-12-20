import { runTriagePipeline } from "@/cli/pipeline.js";
import { TicketRowSchema, TriageOutputSchema } from "@/core/schemas.js";
import type { TicketRow, TriageOutput } from "@/core/schemas.js";
import { StubLlmClient } from "@/llm/stubClient.js";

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

function parseJson(content: string): TriageOutput {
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

function parseTickets(content: string): TicketRow[] {
  const rows = parseCsvRows(content);
  if (rows.length === 0) throw new Error("CSV contains no ticket rows.");
  return rows.map((row, index) => {
    const parsed = TicketRowSchema.safeParse(row);
    if (!parsed.success)
      throw new Error(
        `CSV row ${index + 2} is invalid: ${parsed.error.issues[0]?.message}`,
      );
    return parsed.data;
  });
}

export async function parseUploadedFile(
  fileName: string,
  content: string,
): Promise<{ data: TriageOutput; source: "csv" | "json" }> {
  if (
    fileName.toLowerCase().endsWith(".json") ||
    content.trimStart().startsWith("{")
  )
    return { data: parseJson(content), source: "json" };
  const data = await runTriagePipeline({
    tickets: parseTickets(content),
    guideMarkdown: "",
    llmClient: new StubLlmClient(),
    clock: () => new Date(),
  });
  return { data, source: "csv" };
}
