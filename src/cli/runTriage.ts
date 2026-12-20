import { mkdir, readFile, writeFile } from "node:fs/promises";
import { parse } from "csv-parse/sync";
import { TriageError } from "../core/errors.js";
import { type TicketRow, TicketRowSchema } from "../core/schemas.js";
import { createClient } from "../llm/createClient.js";
import { runTriagePipeline } from "./pipeline.js";
async function main() {
  const root = process.cwd();
  const rows = parse(await readFile(`${root}/data/tickets.csv`, "utf8"), {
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
  const [guideMarkdown] = await Promise.all([
    readFile(`${root}/data/product-issues-guide.md`, "utf8"),
  ]);
  const output = await runTriagePipeline({
    tickets,
    guideMarkdown,
    llmClient: createClient(),
    clock: () => new Date(),
  });
  await mkdir(`${root}/output`, { recursive: true });
  await writeFile(
    `${root}/output/triage_results.json`,
    JSON.stringify(output, null, 2),
  );
  console.log(`Processed ${output.tickets.length} tickets.`);
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
