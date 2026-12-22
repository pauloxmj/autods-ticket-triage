# Part 1: Morning support triage plan

## What the team lead needs

The team lead needs one morning queue that answers three questions: what is wrong, who should act, and what can we safely tell the customer? Today agents check store connection, supplier availability, plan capacity, and product errors across several screens. The queue should trust account facts over a customer's guess, keep agents on their assigned tickets, and send Engineering only actionable platform failures. It should also make review quality and cost visible.

## Questions to answer before building

| Question | Working assumption for this exercise |
|---|---|
| Standalone morning view or helpdesk sidebar? | Build a standalone mockup; keep the pipeline independent of any helpdesk. |
| Does account data track reconnect attempts? | The CSV does not, so detect two failed attempts in the message and ask for an optional `reconnect_attempts_24h` API field. |
| Who owns a ticket with several issues? | First owner follows `dev` > `agent` > `billing_team` > `customer`, while the reply covers every issue. |
| Should phone numbers be scrubbed? | Yes. Scrub phone numbers, and keep customer names and emails out of model input and mockup output. |
| When should we flag a bug spike? | At three or more matching 500 errors on the same day; show the earliest time and two examples. |
| What should a Billing handoff say? | Send a short note in the customer's language that the ticket went to Billing; do not try to answer the billing question. |

## Parts, data flow, and data model

```text
Read & check CSV -> Scrub secrets & phones -> Check account facts in code
-> Ask AI for message intent & draft reply -> Combine final labels & double-check for leaks
-> Save JSON & open morning view
```

Code owns the black-and-white account checks: connection state, supplier errors, variant and plan limits, and unexplained 500s. AI handles language, billing intent, repeated reconnects described in text, and reply writing. Code combines those text findings with account facts and owns the final issue labels, owner, and guide lines.

| Table | Key | Main fields and purpose |
|---|---|---|
| `users` | `user_id` | Name, email, role (`lead`, `agent`, `admin`), active status; supports server-side access checks. |
| `tickets` | `ticket_id` | Created time, assigned user, store/platform/supplier, sanitized message, redaction flags, and account snapshot. |
| `triage_results` | `result_id` | Ticket, model/prompt version, issues, owner, guide lines, language, draft/note, token/cost totals, agent corrections, and timestamp. |

In production, we would only save the scrubbed message, never raw customer text or secrets. Encrypt personal data at rest and enforce server-side access on every query. The mockup just simulates roles in the browser; real login and permissions would live on the server.

## What to build first

1. Validate CSV rows, redact secrets in memory, write the rule checks in code, and test them. That addresses the immediate exposure risk and handles account facts without model cost.
2. Connect the AI step and test it against the 20 labeled tickets.
3. Process the full 200-ticket set and build the morning queue.
4. Request the diagnostic API, then run the chatbot in shadow mode before allowing customer actions.

## Accuracy and ongoing review

The current run agrees with `data/lead_labels.csv` on **20/20 (100%)** issue types, owners, and combined results. Keep this benchmark in CI, capture agent label corrections and draft edits separately, review 15-20 varied tickets each week, and expand the labeled set toward 100+ confirmed tickets. Version the guide and prompt with each result.

I also reviewed the generated drafts. The classifications were right, multi-issue coverage included all three actions in T152, and the redacted card-upgrade cases T011/T173 got self-serve plan guidance. Wording still needs a person: T059 exposed internal field names, T173 said "chat" instead of ticket, and T076/T192 had small typos.

## Secrets and personal data

Scrub card numbers and nearby expiry/CVV, store/API keys, standalone or paired passwords, and phone numbers in memory before any model call, log, or write. Check model output for leaks before saving it, and never repeat a secret in a draft. Preserve narrative password changes because they can explain a connection problem.

In this run, eight tickets had secrets or phone numbers scrubbed (T006/T185 keys, T011/T173 card details, T136 admin credentials, and T018/T063/T102 phones). All seven narrative password mentions stayed intact. Emails and names were excluded from model prompts and mockup JSON; the saved output had zero secret or email leaks. In production I would add encryption at rest, server-side RBAC, retention limits, and a paid AI plan that doesn't store or train on customer data (zero data retention).

## Cost at 500 tickets per day

I recommend **Claude Haiku 5.5 (`claude-haiku-5-5`)** at **$0.10 / 1M input tokens** and **$0.50 / 1M output tokens**, checked December 2026 against [Anthropic API pricing](https://claude.com/pricing#api). Code handles the final classification and routing, leaving the model a narrow text and drafting job.

The measured 200-ticket Gemini run used 276,781 input and 26,772 output tokens: **1,383.9 input / 133.9 output per ticket**. At the recommended rates:

- Per ticket: (1,383.9 × $0.10 + 133.9 × $0.50) / 1,000,000 = **$0.000205** base (**$0.000216** with +5%).
- 200 tickets: **$0.0411**.
- 500 tickets/day: **$0.1027/day**.
- 15,000 tickets/month: **$3.08/month base** (**$3.23/month** with +5%); Anthropic Batch API is about **$1.54/month**.

| Model at measured volume | Estimated monthly base / +5% |
|---|---:|
| Claude Haiku 5.5 (recommended) | **$3.08 / $3.23** |
| Claude Haiku 4.5 | $30.80 / $32.34 |
| Claude Sonnet 5.5 | $61.60 / $64.68 |
| Gemini 3.1 Flash-Lite | about $8.20 base |

GPT-5 mini is about $9.21/month base; paid Gemini 3.5 Flash-Lite is about $11.25/month base. A chatbot using roughly 2.5× the tokens would cost about **$7.70/month** on Haiku. Hosting and managed database costs add roughly **$20-$50/month**.

Google AI Studio's free tier ran the synthetic exercise, so measured spend was **$0.0000**. Claude estimates apply Anthropic list prices to Gemini's measured volume; different tokenizers and tool schemas can shift the result by ±10-15%. The Anthropic integration is already built and tested, so switching over just takes an `ANTHROPIC_API_KEY`.
