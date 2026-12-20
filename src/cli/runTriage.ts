import {
  appendFile,
  mkdir,
  readFile,
  unlink,
  writeFile,
} from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { parse } from "csv-parse/sync";
import { TriageError } from "../core/errors.js";
import { type TicketRow, TicketRowSchema } from "../core/schemas.js";
import { createClient } from "../llm/createClient.js";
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

function parseArgs(args: string[]) {
  let input: string | undefined;
  let out: string | undefined;
  let onlyLabels = false;
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === "--") continue;
    if (args[i] === "--in" && args[i + 1]) {
      input = args[++i];
    } else if (args[i] === "--only-labels") onlyLabels = true;
    else if (args[i] === "--out" && args[i + 1]) {
      out = args[++i];
    } else throw new Error(`Unknown or incomplete argument: ${args[i]}`);
  }
  return { input, out, onlyLabels };
}
function integerSetting(
  value: string | undefined,
  fallback: number,
  allowZero: boolean,
) {
  if (value === undefined || value.trim() === "") return fallback;
  const parsed = Number(value);
  return Number.isInteger(parsed) && (allowZero ? parsed >= 0 : parsed > 0)
    ? parsed
    : fallback;
}

async function main() {
  const root = process.cwd();
  const args = parseArgs(process.argv.slice(2));
  const provider = process.env.LLM_PROVIDER?.trim() || "stub";
  const inputPath = resolve(root, args.input ?? "data/tickets.csv");
  const tickets = await loadTickets(root, inputPath, args.onlyLabels);
  const guideMarkdown = await readFile(
    `${root}/data/product-issues-guide.md`,
    "utf8",
  );
  const concurrency = integerSetting(
    process.env.LLM_CONCURRENCY,
    provider === "gemini" ? 1 : provider === "anthropic" ? 5 : 10,
    false,
  );
  const delayMs = integerSetting(
    process.env.LLM_DELAY_MS,
    provider === "gemini" ? 4500 : 0,
    true,
  );
  const outPath = resolve(root, args.out ?? "output/triage_results.json");
  const progressPath = `${outPath}.progress.jsonl`;
  await mkdir(dirname(outPath), { recursive: true });
  let progressWrites = Promise.resolve();
  const output = await runTriagePipeline({
    tickets,
    guideMarkdown,
    llmClient: createClient(provider),
    clock: () => new Date(),
    concurrency,
    delayMs,
    onTicketDone: async (done, total, ticketId, record) => {
      progressWrites = progressWrites.then(() =>
        appendFile(progressPath, `${JSON.stringify(record)}\n`),
      );
      await progressWrites;
      console.log(`[${done}/${total}] ${ticketId} done`);
    },
  });
  await writeFile(outPath, JSON.stringify(output, null, 2));
  if (tickets.length > 0) await unlink(progressPath);
  console.log(`Processed ${output.tickets.length} tickets.`);
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
