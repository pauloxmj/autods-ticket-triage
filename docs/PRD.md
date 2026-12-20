# **Product Requirements Document (PRD): AutoDS Product Ticket Triage & Support Automation**

**Document Status:** Revised v2.0 (Post-Audit)  
**Target Audience:** CX AI Operations, Tech Support Team Lead, Engineering  
**Target Delivery:** Thursday, December 24  
**Scope:** Part 1 (Plan & Cost, 1–2 pages), Part 2 (Triage Script, 20-Ticket Evaluation & Clickable Mockup), Part 3 (Chatbot Flow & 3 Test Chats), Part 4 (Developer Diagnostic API Request), and README

# **1\. Executive Summary & Problem Statement**

Product support tickets currently consume most of the Tech Support team's workday because agents must manually inspect four separate surfaces—store connection status, supplier availability, plan limits, and the product page—before drafting every reply. Under this manual workflow, agents frequently misdiagnose the root cause (especially when customers guess the wrong cause), send incorrect fixes, or escalate customer-fixable problems to Engineering unnecessarily.

This PRD specifies a hybrid, deterministic-first triage system and companion deliverables that give the Tech Support Team Lead an immediate morning overview of incoming tickets, enforce strict zero-storage handling of sensitive credentials and payment data, restrict agent views to assigned tickets only, and establish the blueprint for an autonomous support chatbot backed by a real-time diagnostic endpoint.

An audit of all 200 tickets in `tickets.csv` shows that **187 of 200 tickets (93.5%) carry deterministic account-data signals**, while the remaining **13 tickets (6.5%) have zero technical signals and are exclusively Billing inquiries**. Therefore, deterministic code owns final ticket classification, secret redaction, and boundary enforcement, while the LLM is scoped narrowly to free-text intent signals, language detection, and grounded multilingual reply drafting.

# **2\. Personas, Roles & Access Control**

| Role | Primary Need | Data Visibility (RBAC \- Role Based Access Control) | Key Actions |
| :---- | :---- | :---- | :---- |
| **Tech Support Team Lead** | Morning operational overview: volume by issue type, active bug spikes, action owners, and QA oversight | **All tickets** (200 in mockup; full queue in production) | Filter by issue/owner/agent, spot bug spikes, review escalations, audit AI accuracy |
| **Tech Support Agent** (`Agent A`–`Agent D`) | Fast, accurate ticket resolution without tab-switching or false dev escalations | **Assigned tickets only** (`assigned_agent == current_user`) | Review diagnosis & cited guide line, edit/copy draft reply, escalate bugs to dev |
| **Engineering / Dev Team** | Actionable bug packets with reproduction context instead of customer-fixable noise | Escalated `platform_bug` packets only | Receive consolidated incident details (error, start time, 1–2 examples, affected count) |
| **Billing Team** | Clean handoff of charges, refunds, VAT invoices, and renewal card issues | Routed `not_tech_billing` tickets only | Resolve billing inquiries without Tech Support involvement |
| **Support Manager / Leadership** | Predictable unit economics, low operational overhead, and security compliance | Cost metrics, eval accuracy, redaction audit counts | Approve model and hosting budget at 500 tickets/day (15,000/month) |

*Verified agent workload in `tickets.csv`:* `Agent A` (64), `Agent B` (42), `Agent C` (42), `Agent D` (52).

# **3\. Goals, Non-Goals (YAGNI) & Success Metrics**

## **3.1 Goals**

* **Deterministic Root-Cause Triage:** Trust account data over customer hypotheses across all 5 technical issue types, compound multi-issue tickets, and non-Tech billing routing, with a safe fallback for unrecognized zero-signal tickets.  
* **Zero-Storage Secret Hygiene & PII Minimization:** Scrub passwords, store access/API keys, and payment cards in memory before LLM transmission, logging, or disk storage, and guarantee zero repetition in draft replies.  
* **Fast, Predictable Execution:** Process all 200 tickets in under \~1 minute via bounded concurrency (\~40 seconds at concurrency 10\) rather than slow sequential execution (\~6.7 minutes).  
* **Lean Morning Readiness:** Deliver a clickable static web mockup over all 200 processed tickets with role-scoped visibility (`Team Lead` \+ `Agent A`–`D`) and a pre-opened ticket draft, playable immediately by reviewers without an API key.  
* **Automation Blueprint:** Deliver an unambiguous chatbot decision flow (Part 3\) and a tightly scoped, single-responsibility developer API request (Part 4).

## **3.2 Non-Goals (YAGNI for Current Delivery)**

* **No autonomous outbound ticket sending:** Drafts remain human-in-the-loop; no live Zendesk/Intercom write integration.  
* **No production backend/auth server in the mockup:** Mockup reads committed `triage_results.json` with a client-side role switcher (documented explicitly as a demo simulation; real server-side RBAC via JWT/session claims is specified in Part 1).  
* **No vector database, RAG, or fine-tuning:** `product-issues-guide.md` (\~550 words) is read directly as a single source of truth at runtime.  
* **No brittle multilingual prose regexes or multi-model routing:** Post-LLM code validation checks strictly for language-agnostic secret leaks; one cost-effective model sits behind an injected `LlmClient` interface.

## **3.3 Success Metrics**

* **Benchmark Agreement:** ≥ 95% exact match on `issue_type` and `who_acts` across all 20 rows in `lead_labels.csv` (target: 20/20 \= 100%).  
* **Secret Leakage Rate:** 0% (zero passwords, store keys, or payment cards in LLM payloads, logs, stored JSON, or generated drafts).  
* **Batch Runtime:** ≤ 60 seconds for 200 tickets (bounded concurrency \= 10).  
* **Unit Cost Efficiency:** \< \$0.001 per ticket (\< \$15/month LLM spend at 500 tickets/day; target \~\$2.91/month on Anthropic Claude Haiku 5.5; the pre-run estimate, with measured 200-ticket projections of \$3.19/month base / \$3.34/month buffered, is documented in [docs/plan-and-cost.md](plan-and-cost.md)).

# **4\. Architecture & Engineering Principles**

## **4.1 Single-Owner Hybrid Pipeline**

```
tickets.csv
  │
  ▼  1. Boundary Parser & Schema Validator    (strict typing; explicit typed errors)
  │
  ▼  2. In-Memory Secret Redactor             (pre-LLM scrubbing; returns redaction flags only)
  │
  ▼  3. Deterministic Signal Extractor        (pure rules on account snapshot → TechSignal[])
  │
  ▼  4. Narrow LLM Extractor & Drafter        (injected LlmClient; concurrency = 10; text modifiers + draft)
  │
  ▼  5. Pure Triage Resolver & Leak Guard     (code computes final issue_types, who_acts, guide_lines; leak check)
  │
  ├──▶ output/triage_results.json ──▶ Clickable Morning Dashboard (Part 2 Mockup)
  └──▶ output/comparison_table.md ──▶ 20-Ticket Benchmark vs. lead_labels.csv (Part 2 Check)
```

**Why Single-Owner Resolution Matters:** Unlike split-brain pipelines where an LLM re-predicts deterministic labels and requires a validator to undo hallucinations, **code owns final classification** (`issue_types`, `who_acts`, `guide_lines_used`). The LLM returns only text-derived fields (`is_billing`, `reconnect_attempts_exhausted`, `is_vague`, `language`, `draft_reply`, `internal_note`), reducing output tokens, eliminating label drift, and making business logic 100% unit-testable offline.

## **4.2 Adherence to Engineering Principles**

* **KISS & YAGNI:** Five linear stages with zero queues, external orchestrators, or unused abstractions.  
* **Rule of Three (DRY):** Keep the 5 issue checks explicit and readable; extract shared utilities only when a pattern repeats 3+ times (e.g., retry helper, JSON schema validation, UI badge/filter rendering).  
* **Single Responsibility:** One module per stage (`schema`, `redactor`, `signals`, `llmClient`, `resolver`, `evaluator`), keeping functions under \~40 lines and fully separating business logic from file I/O, HTTP calls, and UI rendering.  
* **Dependency Injection:** Inject `{ llmClient, guideText, logger, clock }` into the pipeline runner so all unit tests run deterministically offline with a stub client.  
* **Explicit Errors:** Use one compact typed error helper with a discriminated error code union (`'CSV_INVALID' | 'SECRET_LEAK' | 'LLM_ERROR' | 'SCHEMA_INVALID'`) instead of heavy exception class hierarchies. Never swallow errors in empty `catch` blocks; apply bounded exponential backoff retries only for transient HTTP 429/5xx responses, and record any unrecoverable per-ticket error explicitly in the output report.

# **5\. Functional Requirements**

## **FR-1: Data Ingestion & Boundary Validation**

* Parse `tickets.csv` (200 rows, 14 columns) and validate every row at the boundary before processing.  
* Enforce strict field schemas:  
  * Required non-empty strings: `ticket_id`, `created_at`, `customer_name`, `customer_email`, `store_name`, `platform`, `supplier`, `assigned_agent`, `message`.  
  * Enum: `store_status` in `{"connected", "disconnected"}`.  
  * Non-negative integers: `products_in_monitoring`, `plan_product_limit`.  
  * Nullable positive integer: `product_variants` (blank/NaN → `null`; 99 rows in dataset).  
  * Nullable string: `error_shown` (blank/NaN → `null`; 49 rows in dataset).  
* Fail loudly with row index and field name (`CSV_INVALID`) rather than silently coercing invalid data.

## **FR-2: Security, Secret Redaction & Personal Data (PII) Handling**

Explicitly separate **Prohibited Secrets** from **Customer PII**:

* **Prohibited Secrets (Hard-Redacted In Memory Before LLM, Logging, or Storage):**  
  1. **Payment cards & security codes:** 13–19 digit sequences (with optional spaces/hyphens) plus adjacent `exp`/`expiry` dates (`MM/YY` or `MM/YYYY`) and `CVV`/`CVC` 3–4 digit codes → `[REDACTED_CARD]`. *(Covers `T011`, `T173`.)*  
  2. **Store access / API keys:** `FAKEKEY-[A-Za-z0-9-]+`, platform token prefixes (`shpat_`, `shpca_`, `sk_live_`, `pk_live_`), and contextual `key`/`token`/`secret` assignments → `[REDACTED_API_KEY]`. *(Covers `T006`, `T185`.)*  
  3. **Passwords & admin credentials (standalone and paired):** Match both paired credential strings (`user owner@store, password Summer2027!` in `T136`, handling usernames without a TLD) AND standalone password values (`(?:password|passwd|pwd|senha|contraseña)\s*(?:is|:|=)\s*\S+` or `password\s+(?=\S*[0-9!@#$%^&*])\S+`) → `[REDACTED_CREDENTIALS]`.  
  4. **False-Positive Guard:** Never redact narrative mentions of changing a password (e.g., *"I changed my Shopify password yesterday"* across 7 tickets: `T034`, `T073`, `T119`, `T126`, `T134`, `T156`, `T167`), as these explain why a store disconnected. Verified by dedicated unit tests.  
* **Customer Personal Data (PII) Minimization:**  
  * Scrub phone numbers in message signatures (`T018`, `T063`, `T102`) → `[REDACTED_PHONE]` before LLM transmission.  
  * Omit `customer_email` and full `customer_name` from LLM prompts and omit/mask `customer_email` in the static mockup artifact (`triage_results.json`).  
  * In production (Part 1 Plan): encrypt customer PII at rest, enforce server-side RBAC via JWT/session claims, apply ticket retention policies, and operate under a Zero Data Retention (ZDR) enterprise LLM API agreement so customer messages are never used for model training.  
* **Auditability Without Secret Retention:** Store only enum flags (`redactions_applied: ["card", "api_key", "credentials", "phone"]`)—never raw matched substrings.  
* **Post-LLM Leak Assertion:** Scan `draft_reply` and `internal_note` for language-agnostic secret patterns (card digits, `FAKEKEY`, extracted secret tokens). If triggered, raise `SECRET_LEAK` and quarantine the ticket.

## **FR-3: Deterministic Signal Extraction & Single-Owner Resolution**

Extract signals as an **array** (never short-circuiting after the first match) so compound 2-issue and 3-issue tickets are completely captured:

| Issue Type (issue\_type) | Deterministic Trigger Condition | Default who\_acts | Text-Modifier Override | Guide Line Mapped |
| :---- | :---- | :---- | :---- | :---- |
| `store_disconnected` | `store_status == "disconnected"` OR `error_shown == "Store connection lost"` | `customer` | `reconnect_attempts_exhausted == true (≥ 2 reconnects) → agent (T033, T144, T172)` | Section 1: Store disconnected |
| `supplier_removed` | `error_shown == "Product unavailable at source"` | `customer` | None | Section 2: Supplier removed the product |
| `variant_limit` | `product_variants > 100` OR `error_shown` contains `"too many variants"` | `customer` | None (strictly \> 100; 100 is valid) | Section 3: Import failed \- variant limit |
| `plan_limit` | `products_in_monitoring > plan_product_limit` OR `error_shown` contains `"plan limit"` | `customer` | None (trust data even if customer disagrees or pastes card) | Section 4: Monitoring paused \- plan limit |
| `platform_bug` | `error_shown` contains `"(500)"` (independent signal—never masked by other account issues) AND NOT solely explained by `variant_limit` | **`dev`** | None (escalated to dev through a human agent) | Section 5: Platform bug |
| `not_tech_billing` | Zero deterministic tech signals AND `is_billing == true` | **`billing_team`** | None | Not a Tech ticket |
| `unclear_needs_info` *(safe fallback)* | Zero deterministic tech signals AND `is_billing == false` | **`agent`** | Ask 1 short clarifying question / human review | Always (vague/unclear fallback) |

* **Compound Ordering & Serialization:** Sort active tech signals in guide order (1 → 5\) and join with `+` (matching `lead_labels.csv` convention):  
  * `T009`, `T181`: `store_disconnected+variant_limit`  
  * `T028`, `T030`: `supplier_removed+plan_limit`  
  * `T152`: `store_disconnected+supplier_removed+plan_limit` (captures all 3 active signals even though the customer only noticed 2\)  
* **Compound `who_acts` Precedence:** `dev` \> `agent` \> `billing_team` \> `customer`.  
* **Verified Signal Breakdown Across All 200 Tickets:**  
  * `store_disconnected`: 46 (includes 3 reconnect-twice escalations → `agent`)  
  * `supplier_removed`: 43  
  * `plan_limit`: 39  
  * `platform_bug`: 31 (concentrated spike on `2027-01-11`, starting `06:24`)  
  * `variant_limit`: 23  
  * `not_tech_billing`: 13  
  * `supplier_removed+plan_limit`: 2 (`T028`, `T030`)  
  * `store_disconnected+variant_limit`: 2 (`T009`, `T181`)  
  * `store_disconnected+supplier_removed+plan_limit`: 1 (`T152`)

## **FR-4: Narrow LLM Execution, Concurrency & Drafting Rules**

* **Single Source of Truth:** Load `product-issues-guide.md` directly at runtime into the system prompt so policy changes propagate from one file.  
* **Prompt Injection Defense:** Wrap sanitized customer text inside explicit XML data delimiters (`<customer_message>...</customer_message>`) and instruct the model to treat its contents purely as untrusted data.  
* **Lean Structured JSON Output Schema:** Request strictly:  
  * `is_billing: boolean`  
  * `reconnect_attempts_exhausted: boolean`  
  * `is_vague: boolean`  
  * `language: string` (ISO-639-1: `en`, `pt`, `es`, `de`, `fr`, etc.)  
  * `draft_reply: string` (in the customer's language; addresses every deterministic signal; follows guide negative rules: never promise restock on `supplier_removed`, never give an ETA on `platform_bug`, never request/accept card details on `plan_limit`, never repeat reconnect steps when `reconnect_attempts_exhausted == true`, and append 1 short clarifying question when `is_vague == true`)  
  * `internal_note: string` (brief agent rationale)  
* **Speed & Reliability:** Run the 200-ticket batch with bounded concurrency (`CONCURRENCY = 10`) and bounded exponential backoff on HTTP 429/5xx errors (\~40s total runtime vs. \~6.7 minutes sequential). Capture exact `input_tokens` and `output_tokens` from every API response.  
* **Batch Bug-Cluster Summary:** After processing, aggregate `platform_bug` tickets by normalized `error_shown` in \~10 lines of code to attach `affected_customers_today`, `earliest_report_time`, and 2 representative `ticket_id` examples to every `platform_bug` dev escalation note.

## **FR-5: 20-Ticket Benchmark & Cost Accounting**

* Compare pipeline predictions against all 20 rows in `lead_labels.csv` on both `issue_type` and `who_acts`.  
* Emit `output/comparison_table.md` containing per-ticket expected vs. predicted values, match status, brief explanation for any discrepancy, overall accuracy %, total tokens, and exact USD run cost.

## **FR-6: Lean Clickable Morning Dashboard Mockup (Part 2\)**

Built in clean code (TypeScript \+ React \+ Vite or static HTML/JS) loading committed `output/triage_results.json` so reviewers can open and click through all 200 tickets immediately without an API key:

* **Role Switcher (RBAC Simulation):** Toggle between `Team Lead (All 200)` and `Agent A` / `Agent B` / `Agent C` / `Agent D`. Selecting an agent scopes all KPI counts and ticket rows exclusively to that agent's tickets (with a subtle note that production enforces RBAC server-side).  
* **Morning Overview KPI Bar:** Visible ticket count, breakdown by `who_acts` (`Customer`, `Agent`, `Dev`, `Billing`), Security Scrubbed count badge, and an **Active Incident Banner** when `platform_bug` count ≥ 3 (displaying count, start time, and one-click filter).  
* **Filterable Ticket List:** Search box \+ filters for `issue_type` and `who_acts`. Each row shows `ticket_id`, timestamp, store/platform, issue badge(s), `who_acts` badge, assigned agent (Lead view only), and sanitized snippet.  
* **Detail Panel (1 Ticket Pre-Opened on Load):** Displays account telemetry (highlighting out-of-bounds values like `2611 / 2000` or `148 variants`), sanitized customer message with `[REDACTED_*]` chips, resolved diagnosis \+ cited guide line(s), dev escalation brief (for `platform_bug`), and an editable draft reply with **Copy Reply**.

## **FR-7: Autonomous Support Chatbot Flow (Part 3\)**

Deliver `docs/chatbot-flow.md` containing:

* **Decision Flow (Diagram/Table):** Maps every step and branch of `product-issues-guide.md`, explicitly labeling each condition as **Account Data Check (Deterministic)** vs. **Customer Text Understanding (NLU)**, including the safe fallback for vague messages with healthy account data.  
* **Explicit Handoffs:** Trigger conditions for handing off to a Human Tech Agent (reconnected ≥ 2 times, unclear after 1 clarifying question, API failure), Dev via Human Agent (`platform_bug` 500 error), and Billing Team (charges, refunds, invoices, renewal cards).  
* **Deterministic vs. Flexible Table:** Lists which steps must run identically every time (secret redaction, diagnostic API lookup, numeric thresholds `> 100` / `> plan_limit`, negative policy guards, routing/handoffs) vs. which can flex (empathy, wording, multilingual phrasing, clarifying question phrasing), with a one-line "why" for each.  
* **3 Test Chats with Expected Outcomes:**  
  1. Account data overrides customer guess (e.g., customer blames supplier; API shows over plan limit → self-serve resolution).  
  2. Escalation path (e.g., `store_disconnected` after 2 reconnects → human handoff, or `platform_bug` 500 at exactly 100 variants → dev escalation via agent).  
  3. Non-Tech Billing guard (zero Tech branches execute; clean route to Billing Team).

## **FR-8: Tightly Scoped Developer API Request (Part 4\)**

Deliver `docs/dev-api-request.md` written as a real message/ticket to AutoDS developers requesting one read-only internal endpoint (`GET /internal/v1/support/accounts/{account_id}/diagnostics`):

* **Why the bot needs it:** Customers describe symptoms accurately but misattribute root causes; live account and product sync state lets the bot resolve issues accurately without false escalations.  
* **Inputs:** `account_id` (required path param), optional `store_id` and `product_id` (query params), `Authorization: Bearer <service-token>`, and `X-Correlation-Id`.  
* **Example JSON Response (Single Responsibility — Account & Product State Only):** `store_status`, `disconnected_reason`, `last_sync_at`, `reconnect_attempts_24h` *(optional—include if already tracked; otherwise bot asks customer)*, `monitoring` (`products_in_monitoring`, `plan_product_limit`, `paused_products_count`), and `product` (`product_id`, `variant_count`, `supplier_status`, `last_error_code`, `last_error_message`). *(Intentionally excludes cross-tenant global outage telemetry to keep the endpoint simple and fast.)*  
* **Error Cases:** `400 Bad Request`, `401/403 Unauthorized`, `404 Not Found`, `429 Too Many Requests`, and `503/504 Upstream Timeout` (bot degrades gracefully to human handoff rather than guessing).  
* **Call Volume & Caching:** At 500 chats/day (\~15,000/month) and \~1.5–2 lookups/chat, expected load is \~750–1,000 calls/day (\~0.01 req/s average, \< 5 req/s peak during outage spikes), with an optional 30–60s TTL cache on store/plan state.

# **6\. Simple Data Model**

## **6.1 Production Relational Schema (3 Tables — For Part 1 Plan)**

| Table | Primary Key | Main Fields | Security & Design Notes |
| :---- | :---- | :---- | :---- |
| `users` | `user_id` | `name`, `email`, `role` (`lead` \| `agent` \| `admin`), `is_active` | Powers server-side RBAC on every query |
| `tickets` | `ticket_id` | `created_at`, `assigned_agent_id` (FK → `users`), `store_name`, `platform`, `supplier`, `sanitized_message`, `redactions_applied` (JSON), `account_snapshot` (JSON) | Immutable intake record; **never stores raw unredacted message or secrets**; customer PII encrypted/scoped |
| `triage_results` | `result_id` | `ticket_id` (FK → `tickets`), `prompt_version`, `model`, `issue_types` (JSON), `who_acts`, `guide_lines_used` (JSON), `language`, `draft_reply`, `internal_note`, `input_tokens`, `output_tokens`, `cost_usd`, `agent_corrected_issue`, `agent_edited_draft`, `created_at` | Tracks versioned AI runs, exact spend, and agent overrides for ongoing drift monitoring |

*Note:* Active `platform_bug` incident counts and earliest timestamps are computed dynamically via a simple grouped query on `triage_results` \+ `tickets` rather than maintaining a separate incident table.

## **6.2 Mockup Artifact (output/triage\_results.json)**

A flat JSON object containing `meta` (`generated_at`, `model`, `prompt_version`, `total_tickets`, `total_input_tokens`, `total_output_tokens`, `total_cost_usd`, `bug_summary`) and `tickets[]` (200 normalized records with `customer_email` omitted/masked).

# **7\. Edge Cases & Guardrails Matrix**

| \# | Edge Case (Verified in tickets.csv) | Risk if Unhandled | Concrete Guardrail |
| :---- | :---- | :---- | :---- |
| 1 | **Multi-issue & 3-issue tickets** (`T009`, `T028`, `T030`, `T152`, `T181`) | Single-label classifier drops 1–2 active issues | Array-based deterministic extractor; code owns final `issue_types` |
| 2 | **Pasted cards, API keys, passwords** (`T006`, `T011`, `T136`, `T173`, `T185`) | Security breach; secrets stored or echoed back | Pre-LLM in-memory redactor (standalone \+ paired password regex) \+ post-LLM `SECRET_LEAK` check |
| 3 | **Narrative password mentions** (7 tickets: `T034`, `T073`, etc.) | Over-eager regex strips diagnostic context | Context-aware credential regex; unit-tested to preserve all 7 narrative tickets |
| 4 | **Exact variant boundary `100` vs `101`** (`T041` vs `T089`) | Misclassifying 100-variant `500` error as customer fault | Strict `product_variants > 100` rule in code; `100` \+ `500` resolves deterministically to `platform_bug` / `dev` |
| 5 | **Reconnect-twice escalation** (`T033`, `T144`, `T172`) | Customer sent reconnect instructions a 3rd time | LLM outputs `reconnect_attempts_exhausted = true` → code flips `who_acts` to `agent` and suppresses reconnect steps |
| 6 | **Customer contradicts account data** (`T010`, `T045`) | Agent/bot agrees with customer and escalates wrongly | Deterministic account snapshot overrides message claims; draft cites real numbers politely |
| 7 | **Ultra-short / vague messages** (`T086`, `T151`, `T178`, `T189`) | Generic reply ignores clear account signals | Diagnose from account snapshot first, then append 1 short confirmation question |
| 8 | **Multilingual customers** (`T007` PT, `T051`/`T105` ES, `T117` DE, `T192` FR) | English reply sent to non-English user | Explicit `language` detection \+ prompt rule; internal tags remain canonical English |
| 9 | **Billing renewal card vs. Plan-limit card** (`T197` vs `T011`/`T173`) | Billing routed to Tech or vice versa | Zero tech signals \+ `is_billing` → `not_tech_billing`; over plan limit → `plan_limit` |
| 10 | **Zero-signal non-billing ticket** (production edge case) | Misrouted to Billing by default | Explicit fallback `unclear_needs_info` → `who_acts = "agent"` |
| 11 | **Prompt injection in customer text** | Customer text hijacks classification or reply | XML `<customer_message>` delimiters \+ code-owned classification (LLM cannot alter deterministic signals) |

# **8\. Revised Cost Model & LLM Selection (December 2026 Pricing)**

## **8.1 Lean Token Budget Basis**

With mean customer message length at **75.6 characters** (max 155\) and deterministic code owning classification and guide citation, the LLM prompt and JSON output stay compact:

* **Estimated Input Tokens / Ticket:** \~950 tokens (condensed guide \+ XML-delimited sanitized message \+ compact signal context)  
* **Estimated Output Tokens / Ticket:** \~180 tokens (lean JSON modifiers \+ concise multilingual draft reply)  
* **Retry Buffer:** \+5% for occasional transient retries  
* **Production Volume:** 500 tickets/day × 30 days \= **15,000 tickets/month**

*Formula:* `Cost per ticket = ((Input Tokens / 1,000,000) × Input Rate + (Output Tokens / 1,000,000) × Output Rate) × 1.05`

## **8.2 Active Model Comparison (Verified Official API Rates, December 2026\)**

| Provider & Model | Input / Output (\$ per 1M) | Base Cost / Ticket | Buffered (+5%) / Ticket | 200-Ticket Run | Daily (500) | Monthly (15,000) | Fit Assessment |
| :---- | :---- | :---- | :---- | :---- | :---- | :---- | :---- |
| **Anthropic Claude Haiku 5.5** ([Anthropic Pricing](https://platform.claude.com/docs/en/about-claude/pricing)) | \$0.10 / \$0.50 | \$0.000185 | **\$0.000194** | **\$0.0389** | **\$0.0971** | **\$2.91** | **Recommended:** Lowest cost among active flagship-tier small models; built for high-volume extraction, routing, and clean multilingual support prose |
| **Google Gemini 3.1 Flash-Lite** ([Google AI Studio](https://aistudio.google.com/docs/models/gemini-3.1-flash-lite)) | \$0.25 / \$1.50 | \$0.000508 | **\$0.000533** | **\$0.1066** | **\$0.2664** | **\$7.99** | Strong active Google alternative (replaces retiring Gemini 2.5 Flash-Lite) with fast structured JSON output |
| **OpenAI GPT-5 mini** ([OpenAI API](https://developers.openai.com/api/docs/models/gpt-5-mini)) | \$0.25 / \$2.00 | \$0.000598 | **\$0.000627** | **\$0.1255** | **\$0.3137** | **\$9.41** | Solid OpenAI lightweight option with reliable strict JSON schema adherence |
| **OpenAI GPT-4.1 mini** ([OpenAI API](https://developers.openai.com/api/docs/models/gpt-4.1-mini)) | \$0.40 / \$1.60 | \$0.000668 | **\$0.000701** | **\$0.1403** | **\$0.3507** | **\$10.52** | Proven instruction-following mini tier; slightly pricier input than GPT-5 mini |
| **Google Gemini 3.5 Flash-Lite** ([Google AI Studio](https://aistudio.google.com/docs/whats-new-gemini-3.6)) | \$0.30 / \$2.50 | \$0.000735 | **\$0.000772** | **\$0.1543** | **\$0.3859** | **\$11.58** | Higher reasoning headroom if complex phrasing requires a step up |
| **Anthropic Claude Haiku 4.5** ([Anthropic Pricing](https://platform.claude.com/docs/en/about-claude/pricing)) | \$1.00 / \$5.00 | \$0.001850 | **\$0.001943** | **\$0.3885** | **\$0.9713** | **\$29.14** | Previous-generation Anthropic Haiku; \~10x pricier than Haiku 5.5 for the same workload |

## **8.3 Additional Cost Notes for Management**

* **Primary Model Recommendation:** **Anthropic Claude Haiku 5.5 (`claude-haiku-5-5`)** at **\~\$2.91/month** for 15,000 tickets (\~\$0.04 for the 200-ticket benchmark run). For asynchronous batch backfills or offline evaluations, Anthropic's Batch API halves token pricing to **\$1.46/month** (\$0.019 for 200 tickets), and prompt caching (\$0.01/1M cache reads) can cut repeated system-prompt input spend further. Because the pipeline injects `LlmClient`, switching to **Gemini 3.1 Flash-Lite (\$7.99/month)** or **GPT-5 mini (\$9.41/month)** is a single-adapter configuration change.  
* **Chatbot & Infrastructure Overhead:** When expanding to the Part 3 multi-turn chatbot (\~2.5× token usage per conversation vs. single-shot ticket triage), estimated monthly LLM spend is **\~\$7.28/month** on Claude Haiku 5.5 (\~\$19.98/month on Gemini 3.1 Flash-Lite). Basic production hosting and managed PostgreSQL add roughly **\$20–\$50/month** in fixed infrastructure overhead.  
* **Measured Run Verification:** The completed 200-ticket measured run used 265,045 input and 31,938 output tokens. See [docs/plan-and-cost.md](plan-and-cost.md) for the methodology and Claude Haiku 5.5 estimate of $3.19/month base or $3.34/month with a 5% buffer.

# **9\. Phased Rollout Plan & Ongoing Quality Loop**

## **9.1 What to Build First (and Why)**

1. **Phase 1 — Schema Validator, Pre-LLM Secret Redactor & Deterministic Signal Engine \+ Unit Tests:** Eliminates security risk immediately and locks down 93.5% of core classification at \$0 API cost.  
2. **Phase 2 — Injected LLM Client \+ 20-Ticket Benchmark (`lead_labels.csv`):** Validates multilingual drafting, `reconnect_attempts_exhausted`, billing detection, and real token spend before scaling to all 200 tickets.  
3. **Phase 3 — 200-Ticket Concurrent Batch Run (\~40s) \+ Static Clickable Mockup:** Delivers immediate morning operational visibility while keeping agents in the loop.  
4. **Phase 4 — Developer Diagnostic Endpoint \+ Shadow-Mode Chatbot:** Ship Part 4's read-only endpoint, run the Part 3 chatbot in shadow mode against live conversations, then enable autonomous resolution on high-confidence customer-action branches (`store_disconnected` 1st attempt, `variant_limit`, `plan_limit`).

## **9.2 Keeping Accuracy High Over Time**

* **Golden Eval CI Gate:** Re-run the `lead_labels.csv` suite (expanded quarterly to 100+ verified tickets) before shipping any prompt, guide, or model change.  
* **Agent Override Tracking:** Log `agent_corrected_issue` and `agent_edited_draft` in `triage_results`; alert when overrides spike on a single issue category.  
* **Weekly Stratified Audit:** Team Lead reviews 15–20 tickets/week weighted toward multi-issue, non-English, and escalated cases.  
* **Guide-as-Code Versioning:** Version `product-issues-guide.md` in Git and record `prompt_version` on every run so regressions trace cleanly to exact policy changes.

# **10\. Open Questions for the Tech Team Lead & Working Assumptions**

| Question for the Team Lead | Working Assumption Adopted |
| :---- | :---- |
| **1\. Helpdesk integration:** Do agents want a standalone morning dashboard or an embedded sidebar inside Zendesk/Intercom? | Standalone static dashboard for the mockup; helpdesk-agnostic webhook service in Part 1\. |
| **2\. "Reconnected twice" tracking:** Does AutoDS track reconnect attempts in account data, or only in customer messages? | Not present in `tickets.csv`, so detect from text today; request `reconnect_attempts_24h` as an optional field in Part 4\. |
| **3\. Multi-issue `who_acts` precedence:** Who owns first touch when a ticket mixes customer-fixable and escalated issues? | Priority order: `dev` \> `agent` \> `billing_team` \> `customer`, while addressing every active issue in the draft. |
| **4\. Phone numbers & customer PII:** Should phone signatures (`T018`, `T063`, `T102`) also be scrubbed before the LLM? | Yes—scrub phones before the LLM and omit `customer_email` from LLM prompts and static mockup JSON. |
| **5\. Bug incident threshold:** How many `500` tickets trigger an active incident banner? | Flag an active incident banner at ≥ 3 matching `500` tickets on the same day, attaching earliest timestamp and 2 examples. |
| **6\. Billing handoff reply:** Silent reassignment or brief customer handoff note? | Draft a brief, polite note in the customer's language stating the ticket was routed to Billing without attempting to answer billing questions. |

# **11\. Deliverables Checklist & Reviewer Ergonomics**

| Part | Deliverable | Acceptance Criteria |
| :---- | :---- | :---- |
| **Part 1** | `docs/plan-and-cost.md` (1–2 pages) | Concisely answers all 7 assignment questions with the 3-table data model, PII \+ secret hygiene, and verified cost math at 500 tickets/day |
| **Part 2** | `src/` pipeline \+ tests, `output/triage_results.json` (200 tickets), `output/comparison_table.md` (20-ticket check), clickable Mockup | Pre-LLM redaction verified by unit tests; concurrency-bounded run; exact cost \+ diff explanation; pre-generated output committed so mockup opens without an API key |
| **Part 3** | `docs/chatbot-flow.md` | Full flow tagging Account Data vs. Customer Text branches, explicit handoffs, Deterministic vs. Flexible table (1-line "why" each), and 3 test chats (1 non-Tech Billing) |
| **Part 4** | `docs/dev-api-request.md` | Real developer request covering rationale, inputs, lean account/product JSON response, error cases, and call frequency |
| **README** | `README.md` | 2–3 commands to open and run everything, transparent disclosure of AI usage \+ verification log, ending with the exact 3 closing lines: **what works**, **the biggest risk**, and **where AI was used** |

