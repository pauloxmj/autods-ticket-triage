# AGENTS.md — Product Ticket Triage

## Source of Truth (Read Before Editing)
- `docs/PRD.md` — architecture, schemas, edge cases, and deliverable scope
- `data/product-issues-guide.md` — single source of truth for ticket triage rules
- `data/tickets.csv` (200 tickets; local-only, gitignored) & `data/lead_labels.csv` (20 ground-truth labels)

## Architecture Rules
- **Single-owner hybrid pipeline:** Deterministic code in `src/core/` owns final `issueTypes`, `whoActs`, and `guideLinesUsed`. The LLM returns only text-derived modifiers (`isBilling`, `reconnectAttemptsExhausted`, `isVague`, `language`, `draftReply`, `internalNote`).
- **Pure core boundary:** Files in `src/core/` must stay 100% pure—no `node:fs`, no `process.env`, no HTTP calls, and no imports from `src/llm/`, `src/cli/`, or `src/web/`.
- **Provider-agnostic LLM boundary:** Keep all provider logic behind the `LlmClient` interface in `src/llm/types.ts`. Never install an LLM SDK unless explicitly asked.
- **Dependency injection:** Pass `{ llmClient, guideMarkdown, clock }` as parameters rather than hardcoding singletons.

## Security & Data Hygiene (Non-Negotiable)
- Redact payment cards (+ exp/CVV), store/API keys (`FAKEKEY-...`, tokens), standalone/paired passwords, and phone numbers **in memory** before any LLM call, log, or file write.
- Preserve narrative password-change mentions (e.g., `"I changed my Shopify password yesterday"`).
- Never pass `customer_email`, `customer_name`, or raw unredacted `message` into `LlmTriageInput`, and omit `customer_email` from `output/triage_results.json`.
- Always run `assertNoSecretLeak` on LLM output before persisting.
- Wrap untrusted customer messages in `<customer_message>...</customer_message>` XML delimiters in prompts.

## Engineering Principles
- **KISS & YAGNI:** Build only the current requested phase. No speculative features, queues, or unused abstractions.
- **Rule of Three (DRY):** Keep the 5 issue rules explicit and readable; extract helpers only when a pattern repeats 3+ times.
- **Single Responsibility:** Keep functions under ~40 lines with one clear job. Separate business logic from I/O and UI.
- **Explicit Errors:** Use `TriageError` with discriminated codes (`CSV_INVALID`, `SECRET_LEAK`, `LLM_ERROR`, `SCHEMA_INVALID`). Never write empty `catch` blocks.

## Stack & Conventions
- Node 22+ ESM, `pnpm`, strict TypeScript (`strict: true`, `noUncheckedIndexedAccess: true`), `zod`, `vitest`, `@biomejs/biome`.
- Do not modify files in `data/`.

## Required Verification Before Completing Any Task
Run and pass all applicable checks before reporting done:
1. `pnpm typecheck`
2. `pnpm lint`
3. `pnpm test`
4. `pnpm triage -- --in data/tickets.csv --out /tmp/triage-stub.json && pnpm eval -- --in /tmp/triage-stub.json --out /tmp/eval-stub.md` (when pipeline or schemas change; `data/tickets.csv` is an optional local input; never overwrite committed `output/triage_results.json` with stub data)
