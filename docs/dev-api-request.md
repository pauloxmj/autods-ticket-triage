# Part 4: Developer Request (Support Diagnostics Endpoint)

**To:** Backend Team  
**Subject:** Read-only account info endpoint for the support bot

Hey team,

We're setting up the support chatbot to handle common product issues (disconnected stores, plan limits, variant limits, supplier removals, and 500 errors). Right now the bot can only see what the customer writes, and customers often guess the wrong cause, which leads to wrong fixes or unnecessary escalations to dev.

Could we get a simple read-only internal endpoint so the bot can check the account and product state before replying?

### Endpoint & inputs

```http
GET /internal/v1/support/accounts/{account_id}/diagnostics?store_id={store_id}&product_id={product_id}
```

- `account_id` (required): the customer's account ID.
- `store_id` (optional): included when we know which store they're asking about.
- `product_id` (optional): included when the chat is about a specific product or failed import.
- Internal service auth only, returning data strictly for that account.

### Example JSON response

Here are the fields the bot needs to follow the support guide:

```json
{
  "account_id": "acct_123",
  "store": {
    "store_id": "store_456",
    "store_status": "disconnected",
    "last_sync_at": "2026-12-20T02:15:00Z",
    "reconnect_attempts_24h": 2
  },
  "monitoring": {
    "products_in_monitoring": 2050,
    "plan_product_limit": 2000
  },
  "product": {
    "product_id": "prod_789",
    "variant_count": 12,
    "supplier_status": "available",
    "last_error": "Unexpected error (500)"
  }
}
```

If `product_id` isn't passed, `product` can just be `null`. Also, `reconnect_attempts_24h` is totally optional. If we already track recent reconnect attempts, great. If not, the bot can just ask the customer.

### Error cases

- `400`: invalid or missing ID.
- `401` / `403`: auth issue with the bot's service token.
- `404`: account, store, or product wasn't found.
- `429`: rate limited. The bot will retry briefly, then hand off to an agent if it still fails.
- `500` / `503` / timeouts: the bot won't guess what's wrong; it will hand the chat straight to a human agent.

### Expected call volume

Around **500 chats/day** with **1-2 lookups per chat** (roughly **750-1,000 calls/day** total). Traffic will be pretty light most of the time, with occasional small bursts if a bunch of users hit an error at once. Caching store and plan info for a minute is fine if it helps, as long as product errors stay fresh.

Let me know if any of these fields are tricky to pull or live in a different service, happy to adjust!

Thanks,  
Paulo
