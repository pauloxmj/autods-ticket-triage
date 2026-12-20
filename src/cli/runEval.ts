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
  const issueMatches = result.rows.filter((row) => row.issue_match).length;
  const ownerMatches = result.rows.filter((row) => row.who_match).length;
  const combinedMatches = result.rows.filter(
    (row) => row.issue_match && row.who_match,
  ).length;
  const mismatches = result.rows.filter(
    (row) => !row.issue_match || !row.who_match,
  );
  const geminiCost =
    (output.meta.total_input_tokens * 0.3) / 1_000_000 +
    (output.meta.total_output_tokens * 2.5) / 1_000_000;
  const haikuCost =
    (output.meta.total_input_tokens * 0.1) / 1_000_000 +
    (output.meta.total_output_tokens * 0.5) / 1_000_000;
  const footer = [
    "",
    "## Evaluation summary",
    "",
    `- **Issue accuracy:** ${issueMatches}/${labels.length} (${(result.issueAccuracy * 100).toFixed(1)}%).`,
    `- **Owner accuracy:** ${ownerMatches}/${labels.length} (${(result.whoActsAccuracy * 100).toFixed(1)}%).`,
    `- **Combined accuracy:** ${combinedMatches}/${labels.length} (${(result.combinedAccuracy * 100).toFixed(1)}%).`,
    `- **Differences vs. lead_labels.csv:** ${mismatches.length ? mismatches.map((row) => row.ticket_id).join(", ") : "None (0 mismatches on classification or action owner)."}`,
    `- **${output.meta.total_tickets}-ticket run:** ${output.meta.model}; ${output.meta.total_input_tokens.toLocaleString()} input tokens; ${output.meta.total_output_tokens.toLocaleString()} output tokens; ${output.meta.total_cost_usd > 0 ? `actual spend $${output.meta.total_cost_usd.toFixed(4)}` : `actual spend $0.0000 (paid-tier equivalents: $${geminiCost.toFixed(4)} on Gemini 3.5 Flash-Lite or $${haikuCost.toFixed(4)} on Claude Haiku 5.5)`}.`,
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
