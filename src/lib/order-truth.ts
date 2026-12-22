import type { UIMessageChunk } from "ai";
import type { Language } from "./language";

/** Genie saying that an order went through. */
export const claimsPlaced = (text: string) =>
  /\border\b[^.?!]{0,120}\b(has been|have been|is|was|been)\s+(now\s+|successfully\s+)?placed\b|\bplaced successfully\b|\border place ho (gaya|chuka)\b|\border ho gaya\b/i.test(text);

const NOT_PLACED: Record<Language, (total?: number) => string> = {
  English: (t) => t ? `I have not placed the order yet. The total is ₹${t}, which is above your limit. Do you approve ₹${t}?`
    : "I have not placed the order yet. Shall I place it?",
  Hinglish: (t) => t ? `Order abhi place nahi hua hai. Total ₹${t} aapki limit se upar hai. Kya ₹${t} ka order theek hai?`
    : "Order abhi place nahi hua hai. Kya order place karein?",
  Hindi: (t) => t ? `ऑर्डर अभी नहीं हुआ है। कुल ₹${t} आपकी सीमा से ऊपर है। क्या ₹${t} का ऑर्डर ठीक है?`
    : "ऑर्डर अभी नहीं हुआ है। क्या ऑर्डर कर दें?",
};

export const REFUSED = ["ACKNOWLEDGEMENT_REQUIRED", "USER_CONFIRMATION_REQUIRED"];

export function toolError(output: unknown): { code?: string; total?: number } | undefined {
  try {
    return JSON.parse((output as { content: { text: string }[] }).content[0].text).error;
  } catch {
    return undefined;
  }
}

/**
 * Whether an order exists is a fact, so code states it, not the model.
 * When place_order is refused the agent loop stops and this adds the question. It also corrects a reply
 * that claims an order when no order tool succeeded in this turn.
 */
export function keepOrderTruth(language: Language) {
  const names = new Map<string, string>();
  let text = "";
  let succeeded = false;
  let refused: { total?: number } | undefined;
  return new TransformStream<UIMessageChunk, UIMessageChunk>({
    transform(chunk, controller) {
      if (chunk.type === "text-delta") text += chunk.delta;
      if (chunk.type === "tool-input-available") names.set(chunk.toolCallId, chunk.toolName);
      if (chunk.type === "tool-output-available") {
        const name = names.get(chunk.toolCallId) ?? "";
        const error = toolError(chunk.output);
        if (name === "place_order" && error && REFUSED.includes(error.code ?? "")) refused = error;
        if (/^(place|track|cancel)_order$/.test(name) && !error) succeeded = true;
      }
      if (chunk.type === "finish" && !succeeded && (refused || claimsPlaced(text))) {
        const id = "order-truth";
        controller.enqueue({ type: "text-start", id });
        controller.enqueue({ type: "text-delta", id, delta: NOT_PLACED[language](refused?.total) });
        controller.enqueue({ type: "text-end", id });
      }
      controller.enqueue(chunk);
    },
  });
}
