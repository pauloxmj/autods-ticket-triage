# Product issues - simplified guide for the Tech support team

This is a simplified guide for this exercise. All data in this pack is made up.

Every product ticket comes with some **account data** next to the customer's message:
- `store_status` - connected / disconnected
- `products_in_monitoring` - how many products AutoDS watches for price and stock
- `plan_product_limit` - how many products the customer's plan allows in monitoring
- `product_variants` - number of variants of the product the ticket is about (blank if not about one product)
- `error_shown` - the error the customer sees in AutoDS (blank if none)

Use the data first. Customers often describe the symptom correctly but guess the cause wrong.

---

## 1. Store disconnected
- **Sign:** `store_status` = disconnected, or `error_shown` = "Store connection lost". Usually *everything* stops at once: prices, stock, new orders.
- **Cause:** the store's connection to AutoDS was removed or expired (app uninstalled, password or host changed, permissions changed on the platform).
- **Who acts:** the customer.
- **Tell the customer:** reconnect the store from Settings > Stores > Reconnect. Nothing is lost; syncing restarts within an hour.
- **Escalate to a human agent if:** the customer already reconnected twice and it is still disconnected.

## 2. Supplier removed the product
- **Sign:** `error_shown` = "Product unavailable at source", stock shows 0 for that product only. Other products are fine.
- **Cause:** the supplier listing was removed or is out of stock with no date.
- **Who acts:** the customer.
- **Tell the customer:** AutoDS cannot bring the listing back. Replace the supplier (Product > Change supplier) or hide the product. Stock stays at 0 so nobody can order something that cannot be fulfilled.
- **Never:** promise the product will come back.

## 3. Import failed - variant limit
- **Sign:** `error_shown` = "Import failed: too many variants (max 100)" and `product_variants` is above 100.
- **Cause:** a product can have at most 100 variants.
- **Who acts:** the customer.
- **Tell the customer:** split the product into 2 listings, or remove the variants they do not need before importing.
- **Note:** if the import fails and the product has 100 variants or fewer, this is **not** the variant limit (see 5).

## 4. Monitoring paused - plan limit
- **Sign:** `products_in_monitoring` is above `plan_product_limit`. Some products stop updating price/stock, others keep working (the newest products above the limit are the ones paused). `error_shown` may say "Monitoring paused for N products (plan limit)" or may be blank.
- **Cause:** the plan covers a fixed number of products.
- **Who acts:** the customer.
- **Tell the customer:** either remove products from monitoring to get under the limit, or upgrade the plan from Settings > Plan. They upgrade themselves in the app.
- **Never:** take payment details in the chat or ticket. If a customer sends card details, do not repeat them, and tell them to upgrade in the app.

## 5. Platform bug
- **Sign:** an error that types 1-4 do not explain, for example "Unexpected error (500)" or "Import failed (500)", with the store connected and the account under the plan limit. Often several customers report the same thing the same day.
- **Cause:** a problem on AutoDS's side.
- **Who acts:** dev, through a human agent.
- **Tell the customer:** we see the issue, it is with our team, we will update them. No time promise.
- **Agent sends dev:** what failed, the error, when it started, 1-2 examples, how many customers reported it.

---

## Not a Tech ticket
Questions about charges, refunds or invoices go to the **Billing team**. Do not try to answer them in Tech.

## Always
- Never store or repeat passwords, store access keys or card numbers that a customer pastes.
- Answer in the customer's language.
- If a ticket has two issues, handle both.
- If the message is too vague to tell, check the account data first. If it is still unclear, ask the customer one short question.
