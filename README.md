# Ticket Triage

> **[Open the live morning triage demo](https://ticket-triage-pi.vercel.app/)**

Open the morning queue to see what's wrong in each ticket, who needs to act, and a draft reply. The hosted demo opens on the committed, redacted 200-ticket run and needs no API key.

## Deliverables

| Part | Deliverable |
|---|---|
| Part 1: Plan & cost | [docs/plan-and-cost.md](docs/plan-and-cost.md) |
| Part 2: Triage pipeline, 200-ticket output & comparison | [`src/`](src/), [triage output](output/triage_results.json), [comparison](output/comparison_table.md) |
| Part 3: Chatbot flow & test chats | [docs/chatbot-flow.md](docs/chatbot-flow.md) |
| Part 4: Developer API request | [docs/dev-api-request.md](docs/dev-api-request.md) |

## Quick start

```sh
pnpm install && pnpm dev
pnpm typecheck && pnpm lint && pnpm test
pnpm eval
```

The first command starts the local UI. The committed demo run opens without an API key, and `data/tickets.csv` is included so a fresh clone has everything needed. For a custom CSV, use `--in <path/to/file.csv>` in the CLI or import it in the local UI.

## Try your own CSV or a live AI key

The hosted Vercel page is read-only over the committed run. Locally, `pnpm dev` enables **Import CSV / JSON** and **Process with Local LLM**. The local server reads `.env`; provider keys stay on the server and never reach the browser. Start from [.env.example](.env.example).

Offline stub, no key:

```sh
pnpm triage -- --in data/tickets.csv --out /tmp/stub.json
```

Claude: set `LLM_PROVIDER=anthropic`, `ANTHROPIC_API_KEY`, and `ANTHROPIC_MODEL=claude-haiku-5-5` in `.env`, then run:

```sh
pnpm triage -- --out /tmp/claude.json
```

Gemini: set `LLM_PROVIDER=gemini` and `GEMINI_API_KEY` in `.env`, then run:

```sh
pnpm triage -- --out /tmp/gemini.json
```

Use `pnpm eval -- --in /tmp/claude.json --out /tmp/claude-eval.md` (or the matching output path) to evaluate a run without overwriting the committed comparison table. `--resume` continues an interrupted run.

## Results and cost

The saved 200-ticket run used `gemini-3.5-flash-lite`: 276,781 input tokens, 26,772 output tokens, and $0.0000 spend on the free tier. It matched `lead_labels.csv` on 20/20 (100%) issue types, owners, and combined results. The saved output has zero secret or email leaks.

I reviewed the generated drafts. Classifications were right, including all issues in T152 and the self-serve card-upgrade cases T011/T173. A few wording slips remained: T059 showed raw field names, T173 said "chat" instead of ticket, and T076/T192 had small typos. Those are why a person still needs to review drafts.

I recommend Claude Haiku 5.5 at about **$0.0411 per 200 tickets**, or **$3.08/month base / $3.23/month with a 5% buffer** at 500 tickets per day. The detailed math and practical alternatives are in [Part 1](docs/plan-and-cost.md).

## AI use and verification

I used AI to plan and review the design, help with TypeScript and React implementation, and run the Gemini evaluation. Code determines issue labels and routing; AI helps interpret message intent and draft replies. I checked the implementation with automated tests, the 20/20 labeled benchmark, secret and email leak checks, and by reviewing the generated drafts.

**What works:** Account facts drive multi-issue triage, secrets are scrubbed before AI calls, and reviewers can open the 200-ticket queue without a key.

**Biggest risk:** Draft wording can still be incomplete or awkward, so a person should review it.

**Where I used AI:** Planning and reviewing the design, implementation help, and the 200-ticket Gemini 3.5 Flash-Lite run.
