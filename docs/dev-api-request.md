# Part 4 — Developer Request: Support Diagnostics Endpoint

**To:** AutoDS Backend Engineering  
**Subject:** Read-only account diagnostics for support triage

Hi team,

Support agents currently inspect store connection, plan usage, supplier/product status, and errors across several screens. Customers often describe the symptom accurately but guess the root cause incorrectly. A read-only snapshot would let the triage workflow trust account state, resolve compound issues, and avoid sending customer-fixable cases to Engineering.

Could you provide:

```http
GET /internal/v1/support/accounts/{account_id}/diagnostics?store_id={store_id}&product_id={product_id}
Authorization: Bearer <service-token>
X-Correlation-Id: <request-id>
```

`account_id` is required. `store_id` and `product_id` are optional. The endpoint should return only the requested tenant’s account/store/product state, with a stable response schema and timestamps in UTC.

```json
{
  "account_id": "acct_123",
  "store": {
    "store_id": "store_456",
    "store_status": "disconnected",
    "disconnected_reason": "App permissions changed",
    "last_sync_at": "2026-12-20T02:15:00Z",
    "reconnect_attempts_24h": 2
  },
  "monitoring": {
    "products_in_monitoring": 2050,
    "plan_product_limit": 2000,
    "paused_products_count": 50
  },
  "product": {
    "product_id": "prod_789",
    "variant_count": 12,
    "supplier_status": "available",
    "last_error_code": "IMPORT_500",
    "last_error_message": "Unexpected error (500)"
  }
}
```

`reconnect_attempts_24h` is optional if attempt history is already recorded; otherwise the bot will ask the customer. Please exclude cross-tenant/global outage aggregation so this endpoint remains scoped to account and product state.

Expected errors:

- `400 Bad Request`: invalid identifiers or query parameters.
- `401 Unauthorized` / `403 Forbidden`: missing or insufficient service authorization.
- `404 Not Found`: account, store, or product does not exist for this tenant.
- `429 Too Many Requests`: caller should back off; the bot should hand off if recovery is unsuccessful.
- `503 Service Unavailable` / `504 Gateway Timeout`: the bot must hand off to a human rather than guess.

At 500 chats/day and approximately 1.5–2 lookups per chat, expected volume is about 750–1,000 calls/day: roughly 0.01 requests/second averaged over a day and under 5 requests/second during outage spikes. A 30–60 second TTL cache for store/plan fields is optional; product errors should remain fresh enough to diagnose current failures.

Thanks,

CX AI Operations
