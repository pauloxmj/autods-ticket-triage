# Product ticket triage: internal working note

This note records the decisions behind the ticket triage exercise and the boundaries to keep if the prototype grows. The detailed ticket rules live in [the product issue guide](../../data/product-issues-guide.md).

## What we are solving

Support agents currently check store connection, supplier availability, plan capacity, and product errors across several screens before replying. A morning queue should put those facts, the next owner, and a safe draft in one place. Account data wins over a customer's guess about the cause.

The exercise includes 200 synthetic tickets. 187 (93.5%) contain deterministic account-data signals; 13 (6.5%) have no technical signal and are billing inquiries.

## People and access

| Role | Need and access |
|---|---|
| Team lead | Sees the full queue; filters issue, owner, and agent; reviews spikes, escalations, and quality. |
| Support agent | Sees assigned tickets only; checks the diagnosis and guide line, edits or copies a draft, and escalates bugs. |
| Engineering | Receives `platform_bug` packets with the error, earliest time, examples, and affected count. |
| Billing | Receives charge, refund, VAT invoice, and renewal-card requests. |
| Support leadership | Reviews cost, accuracy, redaction counts, and operating risk. |

The clickable exercise uses a role switcher. Production access needs server-side session or JWT checks on every query; a client-side role switch is only a demo.
The current assignment map has Agent A at 64 tickets, Agents B and C at 42 each, and Agent D at 52.

## How the pipeline works

```text
CSV -> validate -> redact secrets and phones in memory -> read account signals
    -> ask the injected LLM for text modifiers and a draft -> resolve labels in code
    -> check generated text for leaks -> save JSON and show the morning queue
```

The boundary parser validates rows and reports `CSV_INVALID` with a row and field. Pure code in `src/core/` owns the final `issueTypes`, `whoActs`, and `guideLinesUsed`. The LLM may return only `isBilling`, `reconnectAttemptsExhausted`, `isVague`, `language`, `draftReply`, and `internalNote`. It must never receive customer email, name, or an unredacted message. Customer text is wrapped in `<customer_message>` tags. Check every model response with `assertNoSecretLeak` before saving it.

Keep the core pure: no filesystem, environment, HTTP, or imports from the LLM, CLI, or web layers. Inject `{ llmClient, guideMarkdown, clock }`. Keep provider code behind `LlmClient`; do not add an SDK without a specific need.
Run independent tickets with bounded concurrency (10 in the batch design), and retry only transient 429/5xx responses with bounded backoff. Use typed errors: `CSV_INVALID`, `SECRET_LEAK`, `LLM_ERROR`, and `SCHEMA_INVALID`.

## Account rules

| Issue | Code-owned trigger | Default owner / handling |
|---|---|---|
| `store_disconnected` | Disconnected status or “Store connection lost” | Customer; after two failed reconnects, agent and no repeated reconnect steps. |
| `supplier_removed` | “Product unavailable at source” | Customer changes supplier or hides product; never promise restock. |
| `variant_limit` | More than 100 variants or “too many variants” | Customer splits listing or removes variants. Exactly 100 is allowed. |
| `plan_limit` | Monitored products exceed plan limit or error says “plan limit” | Customer removes products or upgrades; account counts override customer claims. |
| `platform_bug` | Unexplained `(500)`; keep alongside other signals | Dev through a human agent; no ETA promise. A variant-limit rule does not explain a 500 at 100 or fewer variants. |
| `not_tech_billing` | No technical signal and billing intent | Billing team. |
| `unclear_needs_info` | No technical signal and not billing | Agent; ask one short question. |

For compound tickets retain every matching issue. First owner precedence is `dev` > `agent` > `billing_team` > `customer`. Do not let an LLM change code-owned labels.

## Important edge cases

| Case | Guardrail |
|---|---|
| Multi-issue tickets, including three issues (T009, T028, T030, T152, T181) | Store issue arrays and keep every code match. |
| Cards, keys, passwords, and phones (T006, T011, T018, T063, T102, T136, T173, T185) | Scrub before any model call, log, or write; check model output before persistence. |
| Password-change narratives (seven tickets) | Keep diagnostic statements such as “I changed my password” intact. |
| Variant boundary (T041 vs. T089) | Use strict `> 100`; 100 plus a 500 error remains a bug. |
| Customer contradicts account facts (T010, T045) | Use the account snapshot and explain its actual numbers. |
| Short or vague messages (T086, T151, T178, T189) | Diagnose from account data first, then ask one concise question if needed. |
| Non-English messages (T007, T051, T105, T117, T192) | Reply in the customer's language; keep internal tags in English. |
| Billing card vs. plan-limit card (T197 vs. T011/T173) | Route card billing only when there is no technical signal; a plan overage remains `plan_limit`. |
| Prompt injection in customer text | Delimit text with XML tags; classification stays in code. |
| No signal and no billing intent | Route to `unclear_needs_info` and an agent. |

## Data and delivery boundaries

| Table | Key and purpose |
|---|---|
| `users` | `user_id`; name, email, role (`lead`, `agent`, `admin`), active status. Used for server-side access checks. |
| `tickets` | `ticket_id`; timestamp, assigned user, store/platform/supplier, sanitized message, redaction flags, and account snapshot. Never store raw message or secrets. |
| `triage_results` | `result_id`; ticket, prompt/model, issues, owner, guide lines, language, draft/note, token and cost totals, agent corrections, and timestamp. |

The committed mockup reads `output/triage_results.json`; it does not send replies or provide production authentication. No helpdesk write integration, vector store, fine-tuning, or production auth server is part of this exercise. The guide is read directly at runtime.
The intake CSV has 200 rows and 14 columns. Validate required identifiers, message and assignment fields, the connected/disconnected status, non-negative product counts, and nullable variant/error fields at the boundary. A bad value should identify its row and field instead of being silently coerced.

## Operating limits

- Do not send replies or write back to a helpdesk; an agent reviews and sends every draft.
- A same-day spike of three or more matching 500 errors gets an incident banner with the earliest time and two examples.
- The mockup leaves `customer_email` out of its JSON. Production should encrypt PII, limit retention, and use a provider agreement with zero-data-retention terms.
- Keep run-level token and cost totals and the prompt version with each result so changes can be reviewed later.

## Rollout and checks

1. Validate input, redact in memory, implement deterministic rules, and test them. This addresses secret exposure and account facts without model cost.
2. Add the injected LLM client and evaluate against the 20 labeled tickets.
3. Process all 200 tickets and deliver the clickable morning queue.
4. Request the diagnostic endpoint, then run the chatbot in shadow mode before any customer actions.

The current labels match `lead_labels.csv` on 20/20 tickets. Keep that benchmark in CI, log agent label and draft edits, review 15–20 varied tickets weekly, and grow the labeled set toward 100+ confirmed tickets. Version the guide and prompt with every result. The full review of 200 drafts found correct classifications and complete multi-issue coverage, including T152 and card-upgrade cases T011/T173. Wording still slipped on T059 (raw field names), T173 (“chat” instead of ticket), and T076/T192 (typos), so review generated prose.
The working targets are zero secret leaks and a full 200-ticket run in under 60 seconds. The clickable mockup opens on the saved result without a key; generated drafts stay human-reviewed and are never sent automatically.

## Cost estimate

The measured 200-ticket Gemini run used 276,781 input and 26,772 output tokens. At Claude Haiku 5.5 rates of $0.10/1M input and $0.50/1M output, that projects to $0.0411 per 200 tickets and $3.08/month base at 500 tickets/day ($3.23 with a 5% buffer). See the full calculation and alternatives in [the plan and cost note](../plan-and-cost.md). Gemini ran on Google AI Studio's free tier for the synthetic exercise, with $0.0000 spend. Cross-provider tokenizer and tool-schema differences may shift Claude estimates by ±10–15%. `AnthropicClient` is ready to use with `ANTHROPIC_API_KEY`; Batch API is estimated at about $1.54/month.
