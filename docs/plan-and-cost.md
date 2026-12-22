# Part 1 — Morning Support Triage Plan

## What the Team Lead needs

The lead needs one morning view that replaces four repetitive checks: store connection, supplier availability, plan capacity, and the product page. It should show what the account data says is wrong, who acts next, and a safe draft reply. Agents should see only assigned tickets; engineering should receive real platform failures instead of customer-fixable noise. Sensitive credentials and payment data must not be retained. Management also needs a predictable cost per ticket.

## Questions and working assumptions

| Question before building | Working assumption |
|---|---|
| Standalone page or helpdesk sidebar? | Use a standalone static mockup now; keep the pipeline helpdesk-agnostic. |
| Is reconnect-attempt history available? | It is absent from the CSV, so detect “already reconnected twice” in customer text. Ask developers for an optional `reconnect_attempts_24h` field. |
| Who owns a ticket with several issues? | Resolve precedence as `dev` > `agent` > `billing_team` > `customer`, while addressing every issue. |
| Should phone numbers be scrubbed? | Yes. Scrub phone signatures before the LLM, and exclude customer email/name from prompts and the static output. |
| When is a bug spike active? | Show an incident at three or more `platform_bug` tickets, with earliest time and two examples. |
| How should billing handoff read? | Send a brief note in the customer’s language that the ticket was routed to Billing; do not answer billing questions in Tech. |

## System parts, data flow, and data model

```text
CSV -> Boundary Parser -> Pre-LLM Secret Redactor -> Deterministic Signal Extractor
    -> Injected LLM Modifiers & Drafter -> Pure Resolver & Leak Guard
    -> output/triage_results.json + output/comparison_table.md -> Morning Mockup
```

The LLM returns only text-derived modifiers. Deterministic code owns final issue types, routing, and guide citations. The current batch contains 200 tickets. The measured run used `gemini-3.5-flash-lite` and recorded 276,781 input tokens and 26,772 output tokens.

| Table | Primary key | Main fields |
|---|---|---|
| `users` | `user_id` | `name`, `email`, `role` (`lead`, `agent`, `admin`), `is_active` |
| `tickets` | `ticket_id` | `created_at`, `assigned_agent_id` (FK), store/platform/supplier, `sanitized_message`, `redactions_applied`, `account_snapshot` |
| `triage_results` | `result_id` | `ticket_id` (FK), prompt/model, `issue_types`, `who_acts`, guide lines, language, draft/internal note, token/cost fields, agent corrections, timestamp |

The production tables retain sanitized intake only; raw customer messages and secrets are never written. Incident summaries are computed from triage results instead of a separate incident table.

## Build order and quality loop

1. **Phase 1:** schema validation, in-memory redaction, deterministic rules, and unit tests. This removes the immediate secret exposure risk and handles the deterministic account-data portion at no API cost.
2. **Phase 2:** injected LLM client and the 20-ticket `data/lead_labels.csv` evaluation.
3. **Phase 3:** 200-ticket batch and the clickable morning mockup.
4. **Phase 4:** request the diagnostic endpoint, then run a chatbot in shadow mode before considering autonomous customer-action branches.

The current benchmark agrees with the lead on **20/20 (100.0%)** issue types, action owners, and combined matches. Keep this as a CI gate and expand the gold set quarterly to 100+ confirmed tickets. Record `agent_corrected_issue` and `agent_edited_draft` so classification and wording corrections can be monitored separately. Review 15–20 stratified tickets weekly, emphasizing compound, escalated, and multilingual cases. The manual audit of all 200 `v2-hybrid-checklist` drafts confirmed zero classification errors, complete multi-issue coverage (including all three actions in T152), and clean self-serve `plan_limit` handling on redacted card tickets (T011, T173), while catching minor prose flaws: T059 echoed raw schema field names (`products_in_monitoring`, `plan_product_limit`), T173 referred to "chat" instead of a ticket, and T076/T192 had minor wording typos. Version the guide and prompt and retain the prompt version with each result.

## Secrets and personal data

**Prohibited secrets**—card numbers, adjacent expiry/CVV, store/API keys, and standalone or paired passwords—are redacted in memory before an LLM call, log, or file write. Narrative password-change statements remain intact because they explain connection failures. The pipeline checks generated drafts and notes with `assertNoSecretLeak`. The observed run redacted eight tickets: T006/T185 keys, T011/T173 payment details, T136 admin credentials, and T018/T063/T102 phone numbers. The output contained zero secret or email leaks, and all seven narrative password-change cases were preserved. Only redaction-kind flags are stored.

Customer PII is handled separately from credentials: `customer_email` and `customer_name` are excluded from LLM input and output JSON; phone numbers are scrubbed. Production should encrypt PII at rest, enforce server-side JWT/session RBAC, apply retention limits, and use a paid API agreement with zero-training/ZDR terms. Google AI Studio’s free tier was used only because this assignment dataset is synthetic.

## Cost at 500 tickets per day

### Recommended model

**Claude Haiku 5.5 (`claude-haiku-5-5`)** is the recommended model at **$0.10 / 1M input tokens** and **$0.50 / 1M output tokens** for prompts up to 100K tokens. Our measured prompts average about 1.4K input tokens. Since deterministic code in `src/core/` owns issue classification, thresholds, and routing, the model only extracts narrow text modifiers and drafts concise replies; Haiku 5.5 is the best speed-to-cost fit for that work. Rates are from [Anthropic’s Claude API pricing](https://claude.com/pricing#api), checked December 2026.

The measured 200-ticket Gemini run used **276,781 input tokens and 26,772 output tokens** (1,383.9 input and 133.9 output tokens per ticket). These totals are applied directly to each model’s standard uncached rates:

| Claude API model | Input / output per 1M | 200 tickets | 500 tickets/day | 15,000/month base | +5% buffer/month |
|---|---:|---:|---:|---:|---:|
| Haiku 5.5 (`claude-haiku-5-5`) | $0.10 / $0.50 | $0.0411 | $0.1027 | $3.08 | $3.23 |
| Haiku 4.5 (`claude-haiku-4-5`) | $1.00 / $5.00 | $0.4106 | $1.0266 | $30.80 | $32.34 |
| Sonnet 5.5 (`claude-sonnet-5-5`) | $2.00 / $10.00 | $0.8213 | $2.0532 | $61.60 | $64.68 |
| Opus 5.5 (`claude-opus-5-5`) | $4.00 / $20.00 | $1.6426 | $4.1064 | $123.19 | $129.35 |
| Fable 5.2 (`claude-fable-5-2`) | $8.00 / $40.00 | $3.2851 | $8.2128 | $246.38 | $258.70 |

### Cost estimation methodology & disclaimer

- **Why Gemini was used for the live benchmark:** Anthropic API access and credits were not available for this exercise. The live run used Google AI Studio’s free tier with `gemini-3.5-flash-lite`, so recorded spend was **$0.0000**. The tickets contain synthetic exercise data only.
- **How Claude costs were estimated:** Anthropic’s published [Claude API list rates](https://claude.com/pricing#api) were applied to the measured Gemini token totals as a cross-provider proxy. The baseline assumes uncached standard rates; it does not include prompt-caching or Batch API discounts.
- **Expected variance and live readiness:** Provider tokenizers differ, and Anthropic’s forced `submit_triage` tool use adds about 150–200 schema tokens per request. Actual Claude costs may vary by roughly ±10–15%. Anthropic Batch API can reduce spend by 50%, to about **$1.54/month base** on Haiku 5.5 at this volume. The zero-SDK, unit-tested `AnthropicClient` in `src/llm/anthropicClient.ts` is ready to run the same pipeline by setting `ANTHROPIC_API_KEY`.

Alternatives at the same measured token volume are Gemini 3.1 Flash-Lite (~$8.20/month base), GPT-5 mini (~$9.21/month), and paid Gemini 3.5 Flash-Lite (~$11.25/month). A multi-turn chatbot at roughly 2.5× token usage would cost about $7.70/month on Haiku before infrastructure; basic hosting and managed PostgreSQL add approximately $20–$50/month.
