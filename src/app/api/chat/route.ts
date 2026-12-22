import { convertToModelMessages, createUIMessageStreamResponse, toUIMessageStream, type UIMessage } from "ai";
import { z } from "zod";
import { requireUser, tokenFrom } from "@/lib/auth";
import { conversationLanguage, runGenie } from "@/lib/genie";
import { route } from "@/lib/http";
import { keepOrderTruth } from "@/lib/order-truth";

export const maxDuration = 60;

const body = z.object({
  // No "system" role: the browser must not be able to add instructions.
  messages: z.array(z.looseObject({ role: z.enum(["user", "assistant"]), parts: z.array(z.looseObject({ type: z.string() })).max(80) })).min(1).max(60),
});

export const POST = route(async (req) => {
  const user = await requireUser(req);
  const { messages } = body.parse(await req.json());
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  const history = await convertToModelMessages(messages as unknown as UIMessage[], { ignoreIncompleteToolCalls: true });
  const result = await runGenie({
    user, token: tokenFrom(req)!, abortSignal: req.signal,
    mcpUrl: new URL("/mcp", host ? `https://${host}` : req.url).href,
    messages: history,
  });
  return createUIMessageStreamResponse({
    stream: toUIMessageStream({
      stream: result.stream,
      onError: () => "Genie could not answer just now. Please try again.",
      // Read by the eval script to report tokens and cost.
      messageMetadata: ({ part }) => (part.type === "finish" ? { usage: part.totalUsage } : undefined),
    }).pipeThrough(keepOrderTruth(conversationLanguage(history))),
  });
});
