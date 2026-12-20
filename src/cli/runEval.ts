import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { parse } from "csv-parse/sync";
import { TriageError } from "../core/errors.js";
import { evaluateAgainstLeadLabels } from "../core/evaluator.js";
import { TriageOutputSchema } from "../core/schemas.js";
async function main() {
  const root = process.cwd();
  const { input, output: outputPath } = parseArgs(process.argv.slice(2));
  const raw: unknown = JSON.parse(await readFile(resolve(root, input), "utf8"));
  const parsed = TriageOutputSchema.safeParse(raw);
  if (!parsed.success)
    throw new TriageError("SCHEMA_INVALID", parsed.error.message);
  const output = parsed.data;
  const labels = parse(await readFile(`${root}/data/lead_labels.csv`, "utf8"), {
    columns: true,
    skip_empty_lines: true,
    trim: true,
  });
  const result = evaluateAgainstLeadLabels(output.tickets, labels);
  const target = resolve(root, outputPath);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, `${result.markdown}\n`);
  console.log(
    `Issue accuracy: ${(result.issueAccuracy * 100).toFixed(1)}% | Owner accuracy: ${(result.whoActsAccuracy * 100).toFixed(1)}% | Combined: ${(result.combinedAccuracy * 100).toFixed(1)}% | Model: ${output.meta.model} | Input tokens: ${output.meta.total_input_tokens} | Output tokens: ${output.meta.total_output_tokens} | Cost: $${output.meta.total_cost_usd.toFixed(4)}`,
  );
}
function parseArgs(args: string[]) {
  let input = "output/triage_results.json";
  let output = "output/comparison_table.md";
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === "--") continue;
    if (args[i] === "--in" && args[i + 1]) {
      i += 1;
      input = args[i] ?? input;
    } else if (args[i] === "--out" && args[i + 1]) {
      i += 1;
      output = args[i] ?? output;
    } else throw new Error(`Unknown or incomplete argument: ${args[i]}`);
  }
  return { input, output };
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
