import type { ModelMessage } from "ai";

const YES = /\b(yes|yeah|yep|yup|sure|confirm(ed)?|go ahead|place (it|the order|order)|order it|do it|ok(ay)?|proceed|haan?|haa+n?|ji|kar ?do|theek hai|thik hai|sahi hai)\b|हाँ|हां|कर दो|ठीक है/i;
const NO = /\b(no|nope|not|don'?t|wait|stop|cancel|change|instead|but|nahi+n?|nahin|mat|ruko|lekin|badlo)\b|नहीं|मत|रुको/i;

/** A clear yes. Mixed messages such as "yes but make it two" do not count: the cart is about to change. */
export const isAffirmative = (text: string) => YES.test(text) && !NO.test(text);

export const textOf = (m: ModelMessage) => typeof m.content === "string"
  ? m.content : m.content.map((p) => (p.type === "text" ? p.text : "")).join(" ");

/** True when the user has just said yes to a preview, or to the second question about its total. */
export function isConfirming(history: ModelMessage[]) {
  const last = history.findLastIndex((m) => m.role === "user");
  if (last < 0 || !isAffirmative(textOf(history[last]))) return false;
  const previousTurn = history.slice(history.slice(0, last).findLastIndex((m) => m.role === "user") + 1, last);
  const asked = previousTurn.flatMap((m) => (m.role === "tool" ? m.content : []))
    .findLast((p) => p.type === "tool-result");
  if (asked?.type !== "tool-result") return false;
  const output = JSON.stringify(asked.output);
  return (asked.toolName === "preview_order" && output.includes("cnf_"))
    || (asked.toolName === "place_order" && /ACKNOWLEDGEMENT_REQUIRED|USER_CONFIRMATION_REQUIRED/.test(output));
}

export type PlaceOrderArgs = { confirmation_id?: unknown; acknowledged_total?: unknown };
export type GateResult = { ok: true; args: PlaceOrderArgs } | { ok: false; message: string };

/**
 * Runs before Genie's place_order call reaches the MCP server, so the model cannot say yes on the user's behalf.
 * 1. The user's latest message must be a clear yes.
 * 2. The preview must have been shown before that message, not created in the same turn.
 * 3. acknowledged_total only passes once an earlier turn was refused and the user has said yes again.
 */
export function gatePlaceOrder(history: ModelMessage[], args: PlaceOrderArgs): GateResult {
  const lastUser = history.findLastIndex((m) => m.role === "user");
  const before = history.slice(0, Math.max(0, lastUser));
  const id = typeof args.confirmation_id === "string" ? args.confirmation_id : "";
  if (lastUser < 0 || !isAffirmative(textOf(history[lastUser]))) {
    return { ok: false, message: "The user has not said yes. Show the preview and wait for their answer." };
  }
  const previewed = id && before.some((m) => m.role === "tool" && JSON.stringify(m.content).includes(id));
  if (!previewed) {
    return { ok: false, message: "The user has not seen this preview yet. Show it and wait for a yes." };
  }
  const askedBefore = before.some((m) => m.role === "assistant" && typeof m.content !== "string"
    && m.content.some((p) => p.type === "tool-call" && p.toolName === "place_order"
      && (p.input as PlaceOrderArgs | undefined)?.confirmation_id === id));
  return { ok: true, args: askedBefore ? args : { confirmation_id: id } };
}
