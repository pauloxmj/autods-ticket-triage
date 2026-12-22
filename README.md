# Ticket Triage

> **[Live Morning Triage Demo](https://ticket-triage-pi.vercel.app/)**

Open the role-aware morning queue, inspect account-data diagnoses, review the guide lines, and edit or copy the draft. The static demo reads the committed 200-ticket output; no API key is needed to open it.

## Deliverables

| Part | Deliverable |
|---|---|
| Part 1 — Plan | [docs/plan-and-cost.md](docs/plan-and-cost.md) |
| Part 2 — Pipeline and mockup | [`src/`](src/), [200-ticket output](output/triage_results.json), [20-ticket comparison](output/comparison_table.md) |
| Part 3 — Chatbot flow | [docs/chatbot-flow.md](docs/chatbot-flow.md) |
| Part 4 — Developer request | [docs/dev-api-request.md](docs/dev-api-request.md) |
| Requirements and rules | [docs/PRD.md](docs/PRD.md), [product issue guide](data/product-issues-guide.md) |

## Quick start

```sh
pnpm install && pnpm dev
pnpm typecheck && pnpm lint && pnpm test
pnpm eval
```

The first command opens the committed, redacted 200-ticket `gemini-3.5-flash-lite` result without an API key. `pnpm eval` checks the committed result against the lead labels. Running `pnpm triage` requires a local CSV: pass `--in <path/to/tickets.csv>` or place `tickets.csv` in `data/`. Raw `data/tickets.csv` is intentionally excluded from Git as local raw input. Triage defaults to the offline stub. See [Running with Anthropic Claude or Google Gemini](#running-with-anthropic-claude-or-google-gemini) below for provider setup and other run options.

## Launching the UI locally (testing your own dataset)

**Static builds (including Vercel):** Reviewers can browse the committed, redacted 200-ticket Gemini run or upload a pre-triaged JSON file. Both paths work without an API key. Raw CSV processing stays in the local development UI.

**Run the UI locally:** Clone the repo, run `pnpm install && pnpm dev`, and open `http://localhost:5173`.

- Click **Import CSV / JSON** in the header. JSON triage results load directly in both static builds and local development, without an API key. In local `pnpm dev`, CSV files are validated and staged first; choose **Process with Local LLM** to send the rows to the Vite dev server middleware at `/api/local-triage/run`. The middleware reads `.env` on your machine and uses the configured Anthropic, Gemini, or offline stub provider. API keys stay server-side and are never sent to the browser. Configure `.env` as described below, then use **Refresh configuration** if you changed it while the UI was open.
- The local server scrubs secrets before any provider call and streams ticket progress back to the UI. Download the completed run as JSON when processing finishes. Raw CSV processing and the `/api/local-triage` middleware are development-only and do not ship in the Vercel build.

## Running with Anthropic Claude or Google Gemini

### Offline stub (default)

No API key is needed:

```sh
pnpm triage -- --in ./path/to/tickets.csv --out /tmp/stub.json && pnpm eval -- --in /tmp/stub.json --out /tmp/stub-eval.md
```

Provide a local CSV with `--in <path/to/tickets.csv>` or place it at `data/tickets.csv` (the default CLI input). The output path is under `/tmp`, so this example cannot replace the committed Gemini result.

### Anthropic Claude API

Copy `.env.example` to `.env` and set `LLM_PROVIDER=anthropic`, `ANTHROPIC_API_KEY=<your-key>`, and `ANTHROPIC_MODEL=claude-haiku-5-5`. You can also choose `claude-sonnet-5-5`, `claude-opus-5-5`, or `claude-haiku-4-5`. Optionally set `LLM_CONCURRENCY=5` and custom `ANTHROPIC_INPUT_COST_PER_M` / `ANTHROPIC_OUTPUT_COST_PER_M` rates.

Start with a 20-ticket smoke test, or run the full 200-ticket batch:

```sh
pnpm triage -- --only-labels --out /tmp/claude-20.json && pnpm eval -- --in /tmp/claude-20.json --out /tmp/claude-20.md
pnpm triage -- --out /tmp/claude-all.json && pnpm eval -- --in /tmp/claude-all.json --out /tmp/claude-all.md
```

`AnthropicClient` uses native `fetch`, forced `submit_triage` tool use for strict JSON, ephemeral prompt caching on the guide block, and automatic per-ticket USD cost calculation.

Progress is checkpointed to `<output>.progress.jsonl` during runs. If a transient `503`/`429` spike interrupts a batch, rerun the same command with `--resume` to continue from the last completed ticket.

### Google Gemini API

Set `LLM_PROVIDER=gemini`, `GEMINI_API_KEY=<your-key>`, `GEMINI_MODEL=gemini-3.5-flash-lite`, `LLM_CONCURRENCY=1`, and `LLM_DELAY_MS=4500` to pace requests for the free tier. Then run:

```sh
pnpm triage -- --out /tmp/gemini-run.json && pnpm eval -- --in /tmp/gemini-run.json --out /tmp/gemini-run.md
```

Progress is checkpointed to `<output>.progress.jsonl`; after a transient `503`/`429` spike, rerun the same command with `--resume` to continue from the last completed ticket.

## Evaluation and measured run

The saved Gemini run processed 200 synthetic exercise tickets with 265,045 input tokens and 31,938 output tokens. Spend recorded by the free tier was $0.0000. On `data/lead_labels.csv`, all 20 labels matched on issue type, action owner, and combined result. The comparison table includes token and cost telemetry.

The 200-draft review found no classification errors, but found wording issues: T152’s draft omitted one action in a three-issue ticket; T011 and T173 mentioned Billing routing alongside the Settings > Plan self-serve instruction; T161 had a minor “Reconnected” typo. The resolver still recorded the correct classifications and guide lines. This is why draft QA remains part of the review loop.

### Recommended Claude model & estimated cost

The committed 200-ticket output used Gemini’s free tier because no Anthropic API key was available. The `AnthropicClient` is built and unit-tested for immediate drop-in use. Claude Haiku 5.5 is recommended at an estimated **$0.0425 per 200-ticket run**, or **$3.19/month base / $3.34/month with a 5% buffer** at 500 tickets per day. This estimate applies Claude rates to Gemini’s measured token volume, so provider tokenizer differences may shift the actual cost; see the methodology and comparison in [docs/plan-and-cost.md](docs/plan-and-cost.md).

## AI use and verification

AI tools assisted with architecture and PRD review, TypeScript/React implementation in VS Code, and the `gemini-3.5-flash-lite` run over the synthetic 200-ticket dataset. Provider output does not own issue classification or routing; deterministic code does.

Verification performed: strict TypeScript typecheck; Biome lint; twelve Vitest suites, including self-contained redactor, signal, pipeline, and import tests plus optional local dataset checks; 20/20 lead-label evaluation; serialized-output checks for secret/email leakage; manual review of all 200 drafts; and a production Vite build. The Google AI Studio free tier was used only because the exercise data is synthetic. Production use should follow the paid-provider privacy, retention, and RBAC plan in Part 1.

**What works:** Deterministic multi-issue triage, pre-LLM redaction, 20/20 labeled classification/owner agreement, and a clickable role-scoped mockup over 200 tickets.

**Biggest risk:** A correct diagnosis can still produce incomplete or inconsistent draft prose; keep human review and sampled QA in the loop.

**Where I used AI:** Architecture/PRD review, implementation assistance, and the synthetic 200-ticket Gemini 3.5 Flash-Lite evaluation.
