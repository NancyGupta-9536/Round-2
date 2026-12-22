"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type DynamicToolUIPart } from "ai";
import { useCallback, useEffect, useRef, useState } from "react";
import { STATUS_TEXT, api, type Profile } from "@/lib/client";
import type { CartView, OrderView } from "@/lib/contracts";
import { CartPanel } from "./cart-panel";
import { ProfileFields, readProfile } from "./profile-fields";
import { ToolTrace, toolData } from "./tool-trace";
import { useVoice } from "./use-voice";

const IDEAS = ["Something spicy under ₹300 in 30 minutes", "A light Jain lunch", "Kuch meetha chahiye, 150 ke andar", "Order my usual"];
const transport = new DefaultChatTransport({ api: "/api/chat" });
const isOver = (o: OrderView) => o.status === "DELIVERED" || o.status === "CANCELLED";

export function Genie({ user, onUser }: { user: Profile; onUser: (u: Profile | null) => void }) {
  const { messages, sendMessage, status, error, regenerate, stop } = useChat({ transport });
  const [input, setInput] = useState("");
  const [cart, setCart] = useState<CartView | null>(null);
  const [order, setOrder] = useState<OrderView | null>(null);
  const [updates, setUpdates] = useState<string[]>([]);
  const [cartError, setCartError] = useState("");
  const [editing, setEditing] = useState(false);
  const spoken = useRef(false);
  const end = useRef<HTMLDivElement>(null);
  const busy = status === "submitted" || status === "streaming";

  const send = useCallback((text: string) => {
    if (!text.trim()) return;
    sendMessage({ text });
    setInput("");
  }, [sendMessage]);
  const voice = useVoice((text) => { spoken.current = true; send(text); });

  const refresh = useCallback(async () => {
    const [c, o] = await Promise.all([api<CartView>("/api/cart"), api<{ orders: OrderView[] }>("/api/orders")]);
    setCart(c);
    setOrder(o.orders[0] ?? null);
  }, []);

  // Genie changes the cart through tools, so reload it whenever another tool call finishes.
  const tools = messages.flatMap((m) => m.parts.filter((p): p is DynamicToolUIPart => p.type === "dynamic-tool"));
  const finished = tools.filter((p) => p.state === "output-available").length;
  useEffect(() => { refresh().catch(() => setCartError("Could not load the cart.")); }, [refresh, finished]);

  // Live order status, pushed by the server.
  const trackedId = order && !isOver(order) ? order.order_id : null;
  useEffect(() => {
    if (!trackedId) return;
    const source = new EventSource(`/api/orders/${trackedId}/events`);
    source.onmessage = (e) => {
      const next: OrderView = JSON.parse(e.data);
      setOrder(next);
      const line = `${next.restaurant_name}: ${STATUS_TEXT[next.status]}`;
      setUpdates((u) => (u.at(-1) === line ? u : [...u, line]));
      if (isOver(next)) source.close();
    };
    return () => source.close();
  }, [trackedId]);

  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [messages, updates]);

  // Answer aloud only when the user spoke.
  const last = messages.at(-1);
  useEffect(() => {
    if (status !== "ready" || !spoken.current || last?.role !== "assistant") return;
    spoken.current = false;
    voice.speak(last.parts.map((p) => (p.type === "text" ? p.text : "")).join(" "));
  }, [status, last, voice]);

  const lastTool = last?.role === "assistant" ? last.parts.findLast((p): p is DynamicToolUIPart => p.type === "dynamic-tool") : undefined;
  const lastData = lastTool && toolData(lastTool);
  const awaitingYes = !busy && lastData && (lastTool.toolName === "preview_order" ? !lastData.error : lastData.error?.code === "ACKNOWLEDGEMENT_REQUIRED");

  async function changeQuantity(dish_id: string, quantity: number) {
    setCartError("");
    try {
      setCart(await api<CartView>("/api/cart", { dish_id, quantity, mode: "set" }));
    } catch (e) {
      setCartError((e as Error).message);
    }
  }

  async function saveProfile(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    try {
      onUser((await api<{ user: Profile }>("/api/profile", readProfile(new FormData(e.currentTarget), user), "PUT")).user);
      setEditing(false);
    } catch (err) {
      setCartError((err as Error).message);
    }
  }

  return (
    <div className="mx-auto flex h-dvh max-w-6xl flex-col px-4">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line py-3">
        <h1 className="font-bold text-leaf">Twiggy Genie</h1>
        <p className="min-w-0 flex-1 truncate text-sm text-muted">
          {user.city}, {user.diet}{user.allergens.length > 0 && `, no ${user.allergens.join(", ").replaceAll("_", " ")}`}{user.budget && `, ₹${user.budget} budget`}
        </p>
        <button className="btn-quiet" onClick={() => setEditing(!editing)} aria-expanded={editing}>Profile</button>
        <button className="btn-quiet" onClick={async () => { await api("/api/auth/logout", {}); onUser(null); }}>Log out</button>
      </header>

      {editing && (
        <form onSubmit={saveProfile} className="max-w-xl space-y-4 overflow-y-auto border-b border-line py-4">
          <ProfileFields value={user} />
          <button className="btn">Save profile</button>
        </form>
      )}

      <div className="flex min-h-0 flex-1 flex-col-reverse gap-4 py-4 md:flex-row">
        <main className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-4 overflow-y-auto pr-1" aria-live="polite">
            {!messages.length && (
              <div className="pt-6">
                <h2 className="text-2xl font-bold">What would you like to eat?</h2>
                <p className="mt-1 text-muted">Type or speak, in English or Hinglish.</p>
                <div className="mt-4 flex flex-wrap gap-2">{IDEAS.map((i) => <button key={i} className="btn-quiet" onClick={() => send(i)}>{i}</button>)}</div>
              </div>
            )}
            {messages.map((m) => (
              <div key={m.id} className={m.role === "user" ? "ml-auto w-fit max-w-[85%] rounded-2xl bg-leaf-soft px-4 py-2" : "max-w-[65ch]"}>
                {m.parts.map((p, i) => p.type === "text" ? <p key={i} className="whitespace-pre-wrap">{p.text}</p>
                  : p.type === "dynamic-tool" ? <ToolTrace key={i} part={p} /> : null)}
              </div>
            ))}
            {status === "submitted" && <p className="text-sm text-muted">Genie is thinking…</p>}
            {awaitingYes && (
              <div className="flex gap-2">
                <button className="btn" onClick={() => send("Yes, place the order")}>Yes, order it</button>
                <button className="btn-quiet" onClick={() => send("No, don't order yet")}>Not yet</button>
              </div>
            )}
            {updates.map((u, i) => <p key={i} className="w-fit rounded-full border border-line bg-white px-3 py-1 text-sm">{u}</p>)}
            {error && (
              <p role="alert" className="text-sm text-chilli">Genie could not answer. <button className="cursor-pointer underline" onClick={() => regenerate()}>Try again</button></p>
            )}
            <div ref={end} />
          </div>
          <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (!busy) send(input); }}>
            <input className="field" value={input} onChange={(e) => setInput(e.target.value)} aria-label="Message Genie" placeholder="Paneer biryani for two…" maxLength={1000} />
            {voice.supported && (
              <button type="button" className="btn-quiet" onClick={voice.toggle} aria-pressed={voice.listening} disabled={busy}>{voice.listening ? "Listening…" : "Speak"}</button>
            )}
            {busy ? <button type="button" className="btn-quiet" onClick={stop}>Stop</button> : <button className="btn" disabled={!input.trim()}>Send</button>}
          </form>
        </main>
        <div className="max-h-[40dvh] overflow-y-auto md:max-h-none">
          {cartError && <p role="alert" className="mb-2 text-sm text-chilli">{cartError}</p>}
          <CartPanel cart={cart} order={order} busy={busy} onQuantity={changeQuantity} onReview={() => send("Show me the order preview for my cart")} />
        </div>
      </div>
    </div>
  );
}
