import type { UIMessageChunk } from "ai";
import { expect, it } from "vitest";
import { claimsPlaced, keepOrderTruth } from "@/lib/order-truth";

const mcp = (value: object) => ({ content: [{ type: "text", text: JSON.stringify(value) }] });
const tool = (toolName: string, value: object): UIMessageChunk[] => [
  { type: "tool-input-available", toolCallId: "1", toolName, input: {}, dynamic: true },
  { type: "tool-output-available", toolCallId: "1", output: mcp(value), dynamic: true },
];
const says = (delta: string): UIMessageChunk => ({ type: "text-delta", id: "t", delta });

async function run(chunks: UIMessageChunk[], language: "English" | "Hinglish" = "English") {
  const source = new ReadableStream<UIMessageChunk>({ start(c) { [...chunks, { type: "finish" } as const].forEach((x) => c.enqueue(x)); c.close(); } });
  let added = "";
  const reader = source.pipeThrough(keepOrderTruth(language)).getReader();
  for (let r = await reader.read(); !r.done; r = await reader.read()) {
    if (r.value.type === "text-delta" && r.value.id === "order-truth") added += r.value.delta;
  }
  return added;
}

it("asks about the exact total when the order was refused", async () => {
  const refused = tool("place_order", { error: { code: "ACKNOWLEDGEMENT_REQUIRED", message: "", total: 544 } });
  expect(await run(refused)).toContain("not placed the order yet. The total is ₹544");
  expect(await run(refused, "Hinglish")).toContain("place nahi hua");
});
it("corrects a false claim and leaves a true one alone", async () => {
  expect(await run([says("Your order for two dosas from Sweet Corner 85 has been placed!")])).toContain("not placed");
  expect(await run([...tool("place_order", { status: "PLACED" }), says("Your order has been placed!")])).toBe("");
  expect(await run([says("Shall I place this order?")])).toBe("");
});
it.each([["Order placed successfully!", true], ["Aapka order place ho gaya hai!", true], ["Should I place this order?", false], ["I have not placed the order yet.", false]])(
  "claimsPlaced(%s) is %s", (text, expected) => expect(claimsPlaced(text)).toBe(expected));
