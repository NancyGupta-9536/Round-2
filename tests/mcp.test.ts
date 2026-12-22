import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { beforeAll, expect, it } from "vitest";
import { POST as evalToken } from "@/app/api/eval/token/route";
import { POST as mcp } from "@/app/mcp/route";
import { findDish, setupDb } from "./helpers";

beforeAll(setupDb);

const post = (body: unknown) => evalToken(new Request("http://t/api/eval/token", { method: "POST", body: JSON.stringify(body) }));

/** The official MCP client, talking to the real route handler. */
async function connect(profile: object) {
  const { token } = await (await post(profile)).json();
  const client = new Client({ name: "test", version: "1" });
  await client.connect(new StreamableHTTPClientTransport(new URL("http://t/mcp"), {
    requestInit: { headers: { Authorization: `Bearer ${token}` } },
    fetch: async (url, init) => init?.method === "POST" ? mcp(new Request(url, init)) : new Response(null, { status: 405 }),
  }));
  const call = async (name: string, args = {}) => {
    const r = await client.callTool({ name, arguments: args });
    const data = JSON.parse((r.content as { text: string }[])[0].text);
    return { isError: r.isError ?? false, data };
  };
  return { client, call };
}

it("rejects missing and forged tokens", async () => {
  for (const headers of [{}, { Authorization: "Bearer nope" }] as Record<string, string>[]) {
    expect((await mcp(new Request("http://t/mcp", { method: "POST", headers, body: "{}" }))).status).toBe(401);
  }
});

it("validates the eval profile", async () => {
  expect((await post({ diet: "carnivore" })).status).toBe(400);
  expect((await post({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 })).status).toBe(200);
});

it("exposes exactly the contract tools, all with input and output schemas", async () => {
  const { client } = await connect({ diet: "veg" });
  const { tools } = await client.listTools();
  expect(tools.map((t) => t.name).sort()).toEqual([
    "add_to_cart", "cancel_order", "get_menu", "place_order", "preview_order", "search_restaurants", "track_order", "view_cart",
  ]);
  for (const t of tools) expect(t.inputSchema.type === "object" && t.outputSchema?.type === "object").toBe(true);
});

it("runs a full order and blocks shortcuts", async () => {
  const { call } = await connect({ diet: "veg", allergens: ["peanut"], city: "Bengaluru" });
  expect((await call("get_menu", { restaurant_id: "R001" })).data.dishes).toHaveLength(25);
  expect((await call("add_to_cart", { dish_id: findDish({ allergen: "peanut" }).id })).data.error.code).toMatch(/BLOCKED/);
  expect((await call("add_to_cart", { dish_id: "D0001", quantity: 1 })).isError).toBe(false);
  expect((await call("place_order", { confirmation_id: "made-up" })).data.error.code).toBe("INVALID_CONFIRMATION");
  const { data: preview } = await call("preview_order");
  const { data: order } = await call("place_order", { confirmation_id: preview.confirmation_id });
  expect(order).toMatchObject({ status: "PLACED", total: 343 });
  expect((await call("track_order")).data.order_id).toBe(order.order_id);
  expect((await call("cancel_order", { order_id: order.order_id })).data.status).toBe("CANCELLED");
});
