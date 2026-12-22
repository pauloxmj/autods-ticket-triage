# Part 3 — Support Chatbot Flow

## End-to-end flow

```text
Incoming message
  -> In-memory secret + phone redaction (mandatory)
  -> GET account/product diagnostics
  -> Apply every matching deterministic branch below (branches can compound)
  -> If no Tech signal: Billing intent route, else vague/unclear route
  -> Draft in customer's language; check policy and secret leaks
  -> Resolve to Customer / Human Tech Agent / Dev via Agent / Billing
```

| Branch condition | Source | Action and customer guidance |
|---|---|---|
| `store_status == disconnected` or `error_shown == "Store connection lost"` | **Account data** | Customer reconnects in Settings > Stores > Reconnect. Say syncing resumes within an hour and nothing is lost. If the customer says they already reconnected twice, hand off to a human. |
| Customer says they have already reconnected at least twice and the store is still disconnected | **Customer message** | Suppress another reconnect instruction and hand off to a human Tech agent. |
| `error_shown == "Product unavailable at source"` | **Account data** | Customer changes supplier or hides the product. State that AutoDS cannot restore the supplier listing; never promise restock. |
| `product_variants > 100` or the error says “too many variants” | **Account data** | Customer splits the listing or removes variants. Exactly 100 is allowed; a 500 error at 100 or fewer is not this branch. |
| `products_in_monitoring > plan_product_limit` or error contains “plan limit” | **Account data** | Explain the actual counts. Customer removes products or upgrades in Settings > Plan; never take or repeat payment details. |
| Error contains `(500)` not explained by another rule | **Account data** | Mark `platform_bug`, acknowledge AutoDS is investigating, make no ETA promise, and prepare a packet for dev through a human agent. Preserve this signal alongside other issues. |
| No Tech signal and message indicates charges, refunds, invoices, or renewal-card help | **Customer message** | Route only to Billing; do not run a Tech diagnosis or answer the billing request. |
| Message is vague after account checks, or still unclear after a clarification | **Customer message** | For a likely account-data cause, explain it and ask one short confirmation. If still unclear after one question, hand off to a human Tech agent. |
| Diagnostics API times out or returns 5xx | **Account data** | Do not infer account status; hand off to a human Tech agent. |
| Language of the reply | **Customer message** | Detect the customer’s language; keep internal tags and notes in English. |

All matching deterministic signals are retained in guide order. When a ticket has multiple issues, the highest-urgency owner takes it: **dev > agent > billing > customer**. The route does not remove lower-priority issues from the reply.

## Escalation and handoff

- **Human Tech Agent:** the customer reports at least two failed reconnects; the issue is still unclear after one short clarifying question; or the diagnostics request times out/returns 5xx. On API failure, do not guess from missing data.
- **Dev via Human Agent:** a 500 error remains unexplained by account limits or other guide rules. The packet contains the failing action, exact error, earliest observed time, one or two ticket examples, and affected count. The bot does not promise a resolution time.
- **Billing Team:** the customer asks about charges, refunds, invoices, or a renewal card. Keep payment details out of the reply and route without attempting a Tech fix.

## Must run the same way every time vs. can be flexible

| Category | Behavior | Why |
|---|---|
| Must run the same way every time | Redact credentials, cards, and phones before model calls or storage | Prevents disclosure and retention of prohibited data. |
| Must run the same way every time | Read-only diagnostics lookup and numeric comparisons (`> 100`, `> plan limit`) | Account facts, not customer guesses, determine root cause. |
| Must run the same way every time | Retain every matching signal and apply routing precedence | Compound tickets must not lose an issue or owner. |
| Must run the same way every time | Rules the bot must never break: no restock promise, no bug ETA, no card handling | Prevents unsafe or unsupported commitments. |
| Must run the same way every time | Leak-check generated text and route API failures to a human | Keeps secrets out of replies and avoids guessing. |
| Must run the same way every time | Billing and reconnect handoffs | Prevents the Tech bot from doing work owned by another team or repeating failed steps. |
| Can be flexible | Empathy, sentence order, and concise phrasing | Natural wording can change without changing the diagnosis. |
| Can be flexible | Multilingual wording and one clarifying question’s phrasing | The reply should fit the customer while preserving the same branch. |

## Test chats

### 1. Account data overrides a supplier guess

**Customer:** “AliExpress sync is broken for my newest products.”  
**Diagnostics:** connected store; 2,050 monitored products / 2,000 plan limit; no product error.  
**Expected:** `plan_limit`, customer acts. Reply: “Your account is monitoring 2,050 products, while your plan covers 2,000. Remove products from monitoring or upgrade under Settings > Plan.” No escalation; do not agree that supplier sync is the cause.

### 2. Reconnect escalation

**Customer:** “It is still disconnected. I already reconnected twice.”  
**Diagnostics:** `store_status=disconnected`.  
**Expected:** `store_disconnected`, human Tech agent. Skip reconnect instructions. Hand off with the connection status, two reported attempts, platform/store context, and sanitized message.

### 3. Billing only; no Tech branch

**Customer:** “I was charged twice. Can I get a refund, and can you send my VAT invoice?”  
**Diagnostics:** connected, under plan, no error.  
**Expected:** no Tech issue types. The bot recognizes a billing request and routes it to the Billing Team with a brief handoff note. Do not troubleshoot the healthy account or request card details.
