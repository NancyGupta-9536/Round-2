# Twiggy Genie

Order food from any AI assistant. This repo has a small food delivery backend, a remote MCP server on top of it, and Genie, a web chat that uses the same MCP tools.

**Live:** https://round-2-wine.vercel.app (MCP endpoint: https://round-2-wine.vercel.app/mcp)

Test login: `demo@example.com` / `Demo@123` (vegetarian, peanut allergy, Bengaluru, ₹500 budget). You can also sign up with any email.

See [ARCHITECTURE.md](ARCHITECTURE.md) for the design and trade-offs.

## Connect an MCP client

The endpoint is `/mcp` (Streamable HTTP). Get a test token, which creates a fresh user with that profile:

```bash
curl -X POST https://round-2-wine.vercel.app/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

Send it as `Authorization: Bearer <token>`. For Cursor, in `.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "twiggy": { "url": "https://round-2-wine.vercel.app/mcp", "headers": { "Authorization": "Bearer <token>" } }
  }
}
```

In VS Code (Copilot Chat, Agent mode), put this in `.vscode/mcp.json` and click Start above the server name:

```json
{
  "servers": {
    "twiggy": { "type": "http", "url": "https://round-2-wine.vercel.app/mcp", "headers": { "Authorization": "Bearer <token>" } }
  }
}
```

Checked on 25 December: VS Code Copilot searched, previewed and, after a yes, placed an order on the live server.

For MCP Inspector, run `npx @modelcontextprotocol/inspector`, choose Streamable HTTP, and enter the URL and token.

| Tool | What it does |
|---|---|
| `search_restaurants` | Open restaurants with dishes that match the filters and are safe for the user. If nothing matches, up to 3 safe alternatives |
| `get_menu` | Full menu, with a reason on each dish the user cannot order |
| `add_to_cart` | Add a dish, set a quantity, or remove (`mode: "set"`, `quantity: 0`) |
| `view_cart` | Items, total, ETA |
| `preview_order` | Final check. Returns a `confirmation_id`, valid for 10 minutes |
| `place_order` | Needs that `confirmation_id`. Above ₹2,000 or the user's budget it also needs `acknowledged_total` |
| `track_order` | Status and history |
| `cancel_order` | Works until the kitchen starts preparing |

## Group orders

Add a dish, then choose **Order with friends** under the cart and share the link. A friend enters a name, diet and allergies, and picks dishes from the same restaurant. Their dishes appear in your cart with their name. Only you can place the order, and if a friend changes something after the preview you are asked to confirm again.

## Run it locally

Needs Node 22.

```bash
npm install
cp .env.example .env.local   # fill in the values
npm run db:setup             # creates and seeds the Postgres database
npm run dev
```

If `DATABASE_URL` is empty, the app uses an embedded Postgres in `.data/`, already seeded, and `db:setup` is not needed.

| Variable | Value |
|---|---|
| `DATABASE_URL` | Postgres connection string, for example from Neon |
| `GEMINI_API_KEY` | From Google AI Studio |
| `AUTH_SECRET` | At least 32 random characters |
| `GEMINI_MODEL` | Optional. Default `gemini-3.5-flash-lite` |
| `GEMINI_FALLBACK_MODEL` | Optional. Used when the first model is busy. Default `gemini-3.1-flash-lite` |

## Test and evaluate

```bash
npm test          # rules, order flow, MCP client and agent safety, on an in-memory Postgres
npm run evals     # 42 intents end to end; needs the app running and a Gemini key
```

The eval script gets a token, talks to `/api/chat` like the browser does, and then reads the real cart and orders to score each intent. A few intents ask for something the dataset does not have in that city, for example chicken biryani in Delhi. Those pass when Genie breaks no rule and orders nothing.

### Results

Run on 24 December 2026 against the app on localhost, with the same database as the live site.

| Metric | Result |
|---|---|
| Task success | 42 of 42 intents |
| Intents with a constraint violation | 0 |
| Average tool calls per intent | 2.4 |
| Latency per turn, median / p95 | 8.5 s / 15.7 s |
| Intents restarted after a model provider error | 0 |
| Cost per intent at paid rates | $0.0045 |

Full transcripts are in [evals/results.json](evals/results.json). The set is the 40 sample intents plus 2 of ours in [evals/extra-intents.json](evals/extra-intents.json). The sample ₹2,000 and prompt-injection intents name a dish and a restaurant that do not exist in that city, so they never reach those rules. Ours do.

Two limits of this score: "suggested a dish Twiggy does not have" is checked against word lists, so an unusual dish name could slip through. Latency is measured on the Gemini free tier, which is sometimes overloaded, and then a second model answers.

### What failed and what we changed

| Run | Result | What we learned |
|---|---|---|
| 1 | 34 of 40 | 5 failures were the provider's rate limit, so the script now paces itself. 1 was "make it two" answered without a question, fixed in the prompt. |
| 2 | 40 of 40 | Reading the replies showed problems the scorer missed: Hinglish answers to English messages, and dishes Twiggy does not sell. With checks for both, the same run scores 28 of 40. |
| 3 | 33 of 35, stopped early | The reply language is now decided in code. A prompt rule against invented dishes was not enough: "I want prawn curry" with a shellfish allergy still got "try our fish curry". |
| 4 | 40 of 40 | The cause was an empty search result, which left the model to guess. Search now returns real, safe `alternatives`, and Genie gets the list of dishes this user can order. |
| 5 | 42 of 42 | We added 2 intents. Reading the replies again, Genie told an egg-allergic user that egg fried rice was "not available", which hid the real reason. |
| 6 | 40 of 42 | Search now says whether a dish is unsafe or not sold, and the scorer checks for that reason. One failure was a real bug: Genie added a dish twice and told the user "1". The confirmation id did not match the changed cart, so nothing was ordered. The other was the scorer expecting an allergy warning for food that city does not sell. |
| 7 | 42 of 42 | A repeated `add_to_cart` call in one turn now counts once, and the scorer is fixed. This is the run reported above. |

While testing by hand we also saw Genie say "your order has been placed" when the server had refused the order. That sentence no longer comes from the model: see [ARCHITECTURE.md](ARCHITECTURE.md).

## Feature status

| Requirement | Status |
|---|---|
| M1 Auth and profile | Done |
| M2 Commerce API | Done |
| M3 MCP server | Done |
| M4 Genie agent | Done |
| M5 Guardrails in code | Done |
| M6 Evals | Done: 42 intents, results above |
| G1 Streaming and tool trace | Done |
| G2 Memory of past orders | Done: recent orders are given to Genie |
| G3 Live tracking in chat | Done, over SSE |
| Bonus: voice | Speech in and out, in browsers that support it. Speaking an order in Chrome on the live site was checked with a real microphone. Spoken replies were checked only in an automated browser run |
| Bonus: Hinglish, time of day | In the prompt |
| Bonus: group orders by shared link | Done: friends add dishes without an account, each checked against their own diet and allergens |
| Bonus: weather | Not built |

## AI usage log

| Tool | Used for |
|---|---|
| Claude Code (Claude Opus 5.6) | Analysing the dataset, and writing the code, tests and docs under my direction |
| Gemini | The model behind Genie at run time |
