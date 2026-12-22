import type { ModelMessage } from "ai";
import { describe, expect, it } from "vitest";
import { gatePlaceOrder, isAffirmative } from "@/lib/confirm-gate";

describe("isAffirmative", () => {
  it.each(["yes", "Yes please!", "haan kar do", "ok", "go ahead", "हाँ", "ji, confirm"])("accepts %s", (t) => expect(isAffirmative(t)).toBe(true));
  it.each(["no", "yes but make it two", "nahi", "don't place it", "how long will it take?", "wait, ok", "order a dosa"])(
    "rejects %s", (t) => expect(isAffirmative(t)).toBe(false));
});

describe("gatePlaceOrder", () => {
  const user = (content: string): ModelMessage => ({ role: "user", content });
  const call = (toolName: string, input: object): ModelMessage => ({ role: "assistant", content: [{ type: "tool-call", toolCallId: "1", toolName, input }] });
  const result = (toolName: string, value: object): ModelMessage => ({
    role: "tool", content: [{ type: "tool-result", toolCallId: "1", toolName, output: { type: "json", value: value as never } }],
  });
  const args = { confirmation_id: "cnf_1", acknowledged_total: 2500 };
  const shown = [user("biryani"), call("preview_order", {}), result("preview_order", { confirmation_id: "cnf_1" })];

  it("needs a yes to a preview from an earlier turn", () => {
    expect(gatePlaceOrder(shown, args).ok).toBe(false);
    expect(gatePlaceOrder([...shown, user("is it spicy?")], args).ok).toBe(false);
    expect(gatePlaceOrder([user("yes, order biryani"), ...shown.slice(1)], args).ok).toBe(false);
    expect(gatePlaceOrder([...shown, user("yes")], { confirmation_id: "cnf_other" }).ok).toBe(false);
    expect(gatePlaceOrder([...shown, user("yes")], args).ok).toBe(true);
  });
  it("drops acknowledged_total until the user has been asked twice", () => {
    const first = [...shown, user("yes")];
    expect(gatePlaceOrder(first, args)).toEqual({ ok: true, args: { confirmation_id: "cnf_1" } });
    const second = [...first, call("place_order", { confirmation_id: "cnf_1" }), result("place_order", { error: {} }), user("yes")];
    expect(gatePlaceOrder(second, args)).toEqual({ ok: true, args });
  });
});
