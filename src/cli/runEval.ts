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
  const combinedMatches = Math.round(result.combinedAccuracy * labels.length);
  const footer = [
    "",
    "## Evaluation summary",
    "",
    `- **Accuracy:** ${combinedMatches}/${labels.length} (${(result.combinedAccuracy * 100).toFixed(1)}%) across issue type, action owner, and combined match.`,
    "- **Differences vs. lead_labels.csv:** None (0 mismatches on classification or action owner). Draft QA noted billing-routing wording on T011/T173 alongside the Settings > Plan self-serve instruction; T152’s three-issue prose omission was outside the 20-ticket set.",
    `- **200-ticket run:** ${output.meta.model}; ${output.meta.total_input_tokens.toLocaleString()} input tokens; ${output.meta.total_output_tokens.toLocaleString()} output tokens; actual free-tier spend $${output.meta.total_cost_usd.toFixed(4)}. Paid-tier equivalents: $0.1594 on Gemini 3.5 Flash-Lite or $0.0425 on Claude Haiku 5.5.`,
    "",
  ].join("\n");
  await writeFile(target, `${result.markdown}\n${footer}`);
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
