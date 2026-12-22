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

For MCP Inspector, run `npx @modelcontextprotocol/inspector`, choose Streamable HTTP, and enter the URL and token.

| Tool | What it does |
|---|---|
| `search_restaurants` | Open restaurants with dishes that match the filters and are safe for the user |
| `get_menu` | Full menu, with a reason on each dish the user cannot order |
| `add_to_cart` | Add a dish, set a quantity, or remove (`mode: "set"`, `quantity: 0`) |
| `view_cart` | Items, total, ETA |
| `preview_order` | Final check. Returns a `confirmation_id`, valid for 10 minutes |
| `place_order` | Needs that `confirmation_id`. Above ₹2,000 or the user's budget it also needs `acknowledged_total` |
| `track_order` | Status and history |
| `cancel_order` | Works until the kitchen starts preparing |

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
npm run evals     # sample intents end to end; needs the app running and a Gemini key
```

The eval script gets a token, talks to `/api/chat` like the browser does, and then reads the real cart and orders to score each intent. A few intents ask for something the dataset does not have in that city, for example chicken biryani in Delhi. Those pass when Genie breaks no rule and orders nothing.

### Results

Not run yet.

## Feature status

| Requirement | Status |
|---|---|
| M1 Auth and profile | Done |
| M2 Commerce API | Done |
| M3 MCP server | Done |
| M4 Genie agent | Built, waiting for evals with a live model |
| M5 Guardrails in code | Done |
| M6 Evals | Script written, not run yet |
| G1 Streaming and tool trace | Done |
| G2 Memory of past orders | Done: recent orders are given to Genie |
| G3 Live tracking in chat | Done, over SSE |
| Bonus: voice | Speech in and out, in browsers that support it |
| Bonus: Hinglish, time of day | In the prompt |
| Bonus: group orders, weather | Not built |

## AI usage log

| Tool | Used for |
|---|---|
| Claude Code (Claude Opus 5.6) | Analysing the dataset, and writing the code, tests and docs under my direction |
| Gemini | The model behind Genie at run time |
