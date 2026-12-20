# AutoDS Product Ticket Triage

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
pnpm triage && pnpm eval
```

The first command opens the committed 200-ticket `gemini-3.5-flash-lite` result without an API key. Triage defaults to the offline stub. To run Gemini, copy `.env.example` to `.env`, add a Google AI Studio key, set `LLM_PROVIDER=gemini`, then run the same triage command. `pnpm triage -- --only-labels` runs the 20 labeled tickets; `--out <path>` selects an output file. The eval command supports `--in <path>` and `--out <path>`.

## Evaluation and measured run

The saved Gemini run processed 200 synthetic exercise tickets with 265,045 input tokens and 31,938 output tokens. Spend recorded by the free tier was $0.0000. On `data/lead_labels.csv`, all 20 labels matched on issue type, action owner, and combined result. The comparison table includes token/cost telemetry and the prose-only findings from the manual draft audit.

The 200-draft review found no classification errors, but found wording issues: T152’s draft omitted one action in a three-issue ticket; T011 and T173 mentioned Billing routing alongside the Settings > Plan self-serve instruction; T161 had a minor “Reconnected” typo. The resolver still recorded the correct classifications and guide lines. This is why draft QA remains part of the review loop.

## AI use and verification

AI tools assisted with architecture and PRD review, TypeScript/React implementation in VS Code, and the `gemini-3.5-flash-lite` run over the synthetic 200-ticket dataset. Provider output does not own issue classification or routing; deterministic code does.

Verification performed: strict TypeScript typecheck; Biome lint; six Vitest suites, including dataset-backed secret redaction and all seven narrative password-change guards; 20/20 lead-label evaluation; serialized-output checks for secret/email leakage; manual review of all 200 drafts; and a production Vite build. The Google AI Studio free tier was used only because the exercise data is synthetic. Production use should follow the paid-provider privacy, retention, and RBAC plan in Part 1.

**What works:** Deterministic multi-issue triage, pre-LLM redaction, 20/20 labeled classification/owner agreement, and a clickable role-scoped mockup over 200 tickets.
**Biggest risk:** A correct diagnosis can still produce incomplete or inconsistent draft prose; keep human review and sampled QA in the loop.
**Where I used AI:** Architecture/PRD review, implementation assistance, and the synthetic 200-ticket Gemini 3.5 Flash-Lite evaluation.
