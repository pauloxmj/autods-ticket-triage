import { appendFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "csv-parse/sync";
import { TriageError } from "../core/errors.js";
import {
  type CheckpointEntry,
  CheckpointEntrySchema,
  type TicketRow,
  TicketRowSchema,
  TriageRecordSchema,
} from "../core/schemas.js";
import type { TriageOutput } from "../core/schemas.js";
import { createClient, describeProviderConfig } from "../llm/createClient.js";
import { runTriagePipeline } from "./pipeline.js";

async function loadTickets(
  root: string,
  inputPath: string,
  onlyLabels: boolean,
): Promise<TicketRow[]> {
  let input: string;
  try {
    input = await readFile(inputPath, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    throw new TriageError(
      "CSV_INVALID",
      `Input CSV not found at ${inputPath}. Pass --in <path/to/tickets.csv> or place tickets.csv in data/.`,
    );
  }
  const rows = parse(input, {
    columns: true,
    skip_empty_lines: true,
    trim: true,
  });
  const tickets: TicketRow[] = rows.map((row: unknown, i: number) => {
    const parsed = TicketRowSchema.safeParse(row);
    if (!parsed.success)
      throw new TriageError(
        "CSV_INVALID",
        `CSV row ${i + 2}: ${parsed.error.message}`,
      );
    return parsed.data;
  });
  if (!onlyLabels) return tickets;
  const labels = parse(await readFile(`${root}/data/lead_labels.csv`, "utf8"), {
    columns: true,
    skip_empty_lines: true,
  });
  const ids = new Set(
    labels.map((label: { ticket_id: string }) => label.ticket_id),
  );
  return tickets.filter((ticket) => ids.has(ticket.ticket_id));
}

export function parseCheckpointLines(
  content: string,
  fallbackModel: string,
): { entries: CheckpointEntry[]; legacyCount: number; skippedLines: number } {
  const byId = new Map<string, CheckpointEntry>();
  let legacyCount = 0;
  let skippedLines = 0;
  for (const line of content.split("\n")) {
    if (!line.trim()) continue;
    let value: unknown;
    try {
      value = JSON.parse(line);
    } catch {
      skippedLines += 1;
      continue;
    }
    const entry = CheckpointEntrySchema.safeParse(value);
    if (entry.success) {
      byId.set(entry.data.record.ticket_id, entry.data);
      continue;
    }
    const record = TriageRecordSchema.safeParse(value);
    if (record.success) {
      byId.set(record.data.ticket_id, {
        record: record.data,
        usage: { inputTokens: 0, outputTokens: 0, costUsd: 0 },
        model: fallbackModel,
      });
      legacyCount += 1;
    } else skippedLines += 1;
  }
  return { entries: [...byId.values()], legacyCount, skippedLines };
}

function parseArgs(args: string[]) {
  let input: string | undefined;
  let out: string | undefined;
  let onlyLabels = false;
  let resume = false;
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === "--") continue;
    if (args[i] === "--in" && args[i + 1]) {
      input = args[++i];
    } else if (args[i] === "--only-labels") onlyLabels = true;
    else if (args[i] === "--resume") resume = true;
    else if (args[i] === "--out" && args[i + 1]) {
      out = args[++i];
    } else throw new Error(`Unknown or incomplete argument: ${args[i]}`);
  }
  return { input, out, onlyLabels, resume };
}
async function main() {
  const root = process.cwd();
  const args = parseArgs(process.argv.slice(2));
  const config = describeProviderConfig(process.env);
  if (!config.ready)
    throw new TriageError(
      "LLM_ERROR",
      config.error ?? "Provider configuration is invalid.",
    );
  const inputPath = resolve(root, args.input ?? "data/tickets.csv");
  const tickets = await loadTickets(root, inputPath, args.onlyLabels);
  const guideMarkdown = await readFile(
    `${root}/data/product-issues-guide.md`,
    "utf8",
  );
  const outPath = resolve(root, args.out ?? "output/triage_results.json");
  const progressPath = `${outPath}.progress.jsonl`;
  await mkdir(dirname(outPath), { recursive: true });
  let progressWrites = Promise.resolve();
  let resumedEntries: CheckpointEntry[] = [];
  if (args.resume) {
    try {
      const parsed = parseCheckpointLines(
        await readFile(progressPath, "utf8"),
        config.model,
      );
      const ticketIds = new Set(tickets.map((ticket) => ticket.ticket_id));
      resumedEntries = parsed.entries.filter((entry) =>
        ticketIds.has(entry.record.ticket_id),
      );
      console.log(
        `Resuming: ${resumedEntries.length}/${tickets.length} tickets loaded from ${progressPath}.`,
      );
      if (parsed.legacyCount)
        console.warn(
          `Warning: ${parsed.legacyCount} legacy checkpoint lines do not contain token counts.`,
        );
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      console.log(
        `No existing checkpoint found at ${progressPath}; starting fresh.`,
      );
    }
  } else await rm(progressPath, { force: true });
  let output: TriageOutput;
  try {
    output = await runTriagePipeline({
      tickets,
      guideMarkdown,
      llmClient: createClient(config.provider, { env: process.env }),
      clock: () => new Date(),
      concurrency: config.concurrency,
      delayMs: config.delayMs,
      resumedEntries,
      onTicketDone: async (done, total, ticketId, _record, entry) => {
        progressWrites = progressWrites.then(() =>
          appendFile(progressPath, `${JSON.stringify(entry)}\n`),
        );
        await progressWrites;
        console.log(`[${done}/${total}] ${ticketId} done`);
      },
    });
  } catch (error) {
    console.error(
      `Progress saved to ${progressPath}. Re-run with --resume to continue from where it stopped.`,
    );
    throw error;
  }
  await writeFile(outPath, JSON.stringify(output, null, 2));
  await rm(progressPath, { force: true });
  console.log(`Processed ${output.tickets.length} tickets.`);
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
