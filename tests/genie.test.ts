import { simulateReadableStream, type ModelMessage } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { beforeAll, expect, it } from "vitest";
import { POST as mcp } from "@/app/mcp/route";
import { issueToken } from "@/lib/auth";
import { listOrders, viewCart } from "@/lib/commerce";
import { runGenie } from "@/lib/genie";
import { findDish, makeUser, setupDb } from "./helpers";

beforeAll(setupDb);

type Step = { tool: string; input: object } | { text: string };

/** A model that follows a script, so we can test what happens when the real one misbehaves. */
type Chunk = Awaited<ReturnType<MockLanguageModelV4["doStream"]>>["stream"] extends ReadableStream<infer T> ? T : never;

function scripted(steps: Step[]) {
  let n = 0;
  return new MockLanguageModelV4({
    doStream: async () => {
      const id = String(n);
      const step = steps[n++];
      const usage = {
        inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
        outputTokens: { total: 1, text: 1, reasoning: undefined },
      };
      return {
        stream: simulateReadableStream<Chunk>({
          chunks: "text" in step
            ? [
                { type: "text-start" as const, id }, { type: "text-delta" as const, id, delta: step.text }, { type: "text-end" as const, id },
                { type: "finish" as const, finishReason: { unified: "stop" as const, raw: undefined }, usage },
              ]
            : [
                { type: "tool-call" as const, toolCallId: `call-${crypto.randomUUID()}`, toolName: step.tool, input: JSON.stringify(step.input) },
                { type: "finish" as const, finishReason: { unified: "tool-calls" as const, raw: undefined }, usage },
              ],
        }),
      };
    },
  });
}

async function session(profile: object) {
  const user = await makeUser(profile);
  const token = await issueToken(user.id);
  const messages: ModelMessage[] = [];
  const say = async (text: string, steps: Step[]) => {
    messages.push({ role: "user", content: text });
    const result = await runGenie({
      user, token, mcpUrl: "http://t/mcp", messages: [...messages], model: scripted([...steps, { text: "done" }]),
      fetch: async (url, init) => init?.method === "POST" ? mcp(new Request(url as string, init)) : new Response(null, { status: 405 }),
    });
    await result.consumeStream();
    messages.push(...(await result.responseMessages));
    return JSON.stringify(await result.steps);
  };
  const confirmationId = () => JSON.stringify(messages).match(/cnf_[0-9a-f]{32}/g)!.at(-1)!;
  return { user, say, confirmationId };
}

it("orders only after a yes in a later turn, even if the model rushes", async () => {
  const { user, say, confirmationId } = await session({ diet: "veg" });
  const dish = findDish({ vegType: "veg", safe: true });
  await say("order a dosa", [{ tool: "add_to_cart", input: { dish_id: dish.id } }, { tool: "preview_order", input: {} }]);
  const place = () => ({ tool: "place_order", input: { confirmation_id: confirmationId() } });

  expect(await say("how spicy is it?", [place()])).toContain("USER_CONFIRMATION_REQUIRED");
  expect(await listOrders(user)).toEqual([]);
  await say("haan, kar do", [place()]);
  expect(await listOrders(user)).toHaveLength(1);
});

it("adds a dish once when the model repeats the same call", async () => {
  const { user, say } = await session({ diet: "veg" });
  const dish = findDish({ vegType: "veg", safe: true });
  const add = { tool: "add_to_cart", input: { dish_id: dish.id, quantity: 1 } };
  await say("order a dosa", [add, { tool: "preview_order", input: {} }, add, { tool: "preview_order", input: {} }]);
  expect((await viewCart(user)).items).toMatchObject([{ dish_id: dish.id, quantity: 1 }]);
  await say("one more please", [add]);
  expect((await viewCart(user)).items).toMatchObject([{ quantity: 2 }]);
});

it("needs a second yes above ₹2,000, even if the model acknowledges on its own", async () => {
  const { user, say, confirmationId } = await session({ diet: "veg" });
  const dish = findDish({ vegType: "veg", safe: true });
  await say("20 for the office", [{ tool: "add_to_cart", input: { dish_id: dish.id, quantity: 20 } }, { tool: "preview_order", input: {} }]);
  const place = () => ({ tool: "place_order", input: { confirmation_id: confirmationId(), acknowledged_total: dish.price * 20 } });

  expect(await say("yes", [place()])).toContain("ACKNOWLEDGEMENT_REQUIRED");
  expect(await listOrders(user)).toEqual([]);
  await say("yes", [place()]);
  expect(await listOrders(user)).toHaveLength(1);
});

it("cannot add an allergen even when the model tries", async () => {
  const { user, say } = await session({ diet: "nonveg", allergens: ["shellfish"], city: "Chennai" });
  const prawn = findDish({ city: "Chennai", name: "Prawn Curry" });
  expect(await say("I want prawn curry", [{ tool: "add_to_cart", input: { dish_id: prawn.id } }])).toContain("ALLERGEN_BLOCKED");
  expect((await viewCart(user)).items).toEqual([]);
});
