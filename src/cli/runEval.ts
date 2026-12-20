import { readFile, writeFile } from "node:fs/promises";
import { parse } from "csv-parse/sync";
import { evaluateAgainstLeadLabels } from "../core/evaluator.js";
async function main() {
  const root = process.cwd();
  const output = JSON.parse(
    await readFile(`${root}/output/triage_results.json`, "utf8"),
  );
  const labels = parse(await readFile(`${root}/data/lead_labels.csv`, "utf8"), {
    columns: true,
    skip_empty_lines: true,
    trim: true,
  });
  const result = evaluateAgainstLeadLabels(output.tickets, labels);
  await writeFile(`${root}/output/comparison_table.md`, `${result.markdown}\n`);
  console.log(
    `Issue accuracy: ${(result.issueAccuracy * 100).toFixed(1)}% | Owner accuracy: ${(result.whoActsAccuracy * 100).toFixed(1)}% | Combined: ${(result.combinedAccuracy * 100).toFixed(1)}% | Cost: $${output.meta.total_cost_usd.toFixed(4)}`,
  );
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
