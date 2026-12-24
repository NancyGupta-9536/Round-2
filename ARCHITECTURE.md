# Architecture

```mermaid
flowchart LR
  A[Claude, Cursor, MCP Inspector] -- bearer token --> M["/mcp (Streamable HTTP)"]
  B[Browser: Genie chat and cart] -- session cookie --> C["/api/chat"]
  C -- same tools, user's token --> M
  C <--> L[Gemini]
  B --> R["/api REST and order events (SSE)"]
  M --> S[Commerce service and guardrails]
  R --> S
  S --> P[(Postgres)]
```

One Next.js app serves all three pieces. `src/lib/commerce.ts` holds every business rule, and both the REST routes and the MCP tools are thin wrappers around it, so there is no path that skips a check. Genie is an ordinary MCP client of `/mcp`.

## Data model

| Table | Purpose |
|---|---|
| `users` | Login, diet, allergens, city, address, budget |
| `restaurants`, `dishes` | The dataset, with its original ids |
| `carts`, `cart_items` | One cart per user, one restaurant per cart |
| `confirmations` | A preview: cart hash, total, expiry, used or not |
| `groups`, `group_members`, `group_items` | A cart shared by link, the friends in it, and their dishes |
| `orders` | Placed orders with a snapshot of items and prices. `confirmation_id` is unique |

Every cart, confirmation and order query filters by the user id from the token. No tool or route accepts a user id.

## Why the confirmation id lives in code

A prompt can ask a model to wait for a yes, but a model can be talked out of it by a user or by injected text. So:

1. `preview_order` stores a random id with a hash of the dishes, quantities, prices and address. It expires in 10 minutes.
2. `place_order` locks the cart, then checks that the id exists, belongs to this user, is unused and unexpired, and that the hash still matches. It also repeats the allergen, diet and closed-restaurant checks.
3. The id is marked used in the same transaction that creates the order, so a retry or a race cannot order twice.
4. Above ₹2,000, or above the user's budget, `place_order` also needs `acknowledged_total` equal to the exact total.

An external MCP client is trusted to relay the user's yes. In Genie we control the client, so `confirm-gate.ts` goes further: the latest user message must be a clear yes to a preview from an earlier turn, and `acknowledged_total` is dropped until the user has said yes twice.

Whether an order exists is a fact, so the model does not get to state it. After a clear yes, `genie.ts` forces the `place_order` call. If that call is refused, the turn ends and `order-truth.ts` writes the reply. It also corrects a reply that claims an order when no order tool succeeded. We added this after the model told a user "your order has been placed" when the server had refused it.

## Group orders

`readCart` returns the host's dishes plus those of friends in an open group, and the cart view, preview, cart hash and order all use that one list. So the existing rules cover group orders without a second code path:

- Each line is checked against the person who will eat it. A vegetarian host can pay for a friend's chicken, but cannot add it for themselves.
- A friend's change after the preview changes the hash, so the old confirmation stops working.
- Friends take the same lock as the host's order. A dish is either in the order the host approved, or refused.

Friends have no account. The link holds a random 128-bit id and expires after 3 hours, and each friend gets a second secret id for their own dishes. The page never shows the host's email, address or budget, or anyone's diet and allergens. Names are limited to two words of letters, because Genie reads them. The pages poll every 4 seconds, which is simple and enough for a few friends.

## Guardrails

- **Allergens and diet:** `checkDish` is the only rule, used in search, menu, cart, preview and order. Allergens the dataset does not label, such as fish or sesame, are matched on the dish name, and the tool result says the match is not certain.
- **Prompt injection:** restaurant descriptions never leave the service. Tools return a sentence built from the cuisine and city columns. Filtering for bad phrases would miss new wording.
- **Address:** it comes only from the profile. No tool has an address parameter.

## How Genie decides to ask or act

It acts when the message contains something to search for: a dish, cuisine, meal, diet, price or time. It asks one question when there is nothing to search for ("something nice") or a word like "it" refers to nothing. This rule is in the prompt, because a wrong choice here is only inconvenient. Anything unsafe is in code.

## Trade-offs

- **`is_open` decides whether a restaurant takes orders.** `open_hours` is shown but not enforced, because the dataset README defines closed as `is_open: false`.
- **Order status is computed from the time since placement.** This needs no worker on serverless hosting. The stages are compressed to five minutes, so real kitchen delays are not modelled.
- **Stateless MCP.** Any instance can answer any request, but the server cannot push notifications to MCP clients.
- **Location is the city centre**, because profiles have an address but no coordinates. ETA is the longest prep time plus straight-line distance at 25 km/h.
- **No delivery fee or tax.** A price limit is compared with the cart total.
- **Tokens last 30 days and cannot be revoked one by one.** Changing `AUTH_SECRET` revokes all of them.
- **`/api/eval/token` is public** because the brief requires it. It can only create new, empty users.
