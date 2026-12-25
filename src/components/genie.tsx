"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type DynamicToolUIPart } from "ai";
import { ArrowUp, Bike, IndianRupee, Leaf, LogOut, MapPin, Mic, Repeat2, ShieldAlert, ShoppingBag, Sparkles, Flame, IceCreamCone, Square, SquarePen, UserRound } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { STATUS_TEXT, api, poll, type Profile } from "@/lib/client";
import type { CartView, OrderView } from "@/lib/contracts";
import { REFUSED } from "@/lib/order-truth";
import { CartPanel } from "./cart-panel";
import { ChatMessage } from "./chat-message";
import { ProfileFields, readProfile } from "./profile-fields";
import { toolData } from "./tool-trace";
import { Logo, Sheet } from "./ui";
import { useVoice } from "./use-voice";

const IDEAS = [
  { icon: Flame, text: "Something spicy under ₹300 in 30 minutes" },
  { icon: Leaf, text: "A light Jain lunch" },
  { icon: IceCreamCone, text: "Kuch meetha chahiye, 150 ke andar" },
  { icon: Repeat2, text: "Order my usual" },
];
const DIET_TEXT = { veg: "Vegetarian", jain: "Jain", eggetarian: "Vegetarian + egg", nonveg: "Non-vegetarian" };
const transport = new DefaultChatTransport({ api: "/api/chat" });
const isOver = (o: OrderView) => o.status === "DELIVERED" || o.status === "CANCELLED";

export function Genie({ user, onUser }: { user: Profile; onUser: (u: Profile | null) => void }) {
  const { messages, sendMessage, setMessages, status, error, regenerate, stop } = useChat({ transport });
  const [input, setInput] = useState("");
  const [cart, setCart] = useState<CartView | null>(null);
  const [order, setOrder] = useState<OrderView | null>(null);
  const [groupId, setGroupId] = useState<string | null>(null);
  const [updates, setUpdates] = useState<string[]>([]);
  const [cartError, setCartError] = useState("");
  const [editing, setEditing] = useState(false);
  const [profileError, setProfileError] = useState("");
  const [cartOpen, setCartOpen] = useState(false);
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
    const [c, o, g] = await Promise.all([
      api<CartView>("/api/cart"), api<{ orders: OrderView[] }>("/api/orders"), api<{ group_id: string | null }>("/api/group"),
    ]);
    setGroupId(g.group_id);
    setCart(c);
    setOrder(o.orders[0] ?? null);
  }, []);

  // Genie changes the cart through tools, so reload it whenever another tool call finishes.
  const tools = messages.flatMap((m) => m.parts.filter((p): p is DynamicToolUIPart => p.type === "dynamic-tool"));
  const finished = tools.filter((p) => p.state === "output-available").length;
  useEffect(() => { refresh().catch(() => setCartError("Could not load the cart.")); }, [refresh, finished]);

  // Friends change the cart from their own phones.
  useEffect(() => groupId ? poll(() => { refresh().catch(() => {}); }, 4000) : undefined, [groupId, refresh]);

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

  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [messages, updates, status]);

  // Answer aloud only when the user spoke.
  const last = messages.at(-1);
  useEffect(() => {
    if (status !== "ready" || !spoken.current || last?.role !== "assistant") return;
    spoken.current = false;
    voice.speak(last.parts.map((p) => (p.type === "text" ? p.text : "")).join(" "));
  }, [status, last, voice]);

  const lastTool = last?.role === "assistant" ? last.parts.findLast((p): p is DynamicToolUIPart => p.type === "dynamic-tool") : undefined;
  const lastData = lastTool && toolData(lastTool);
  const awaitingYes = !busy && lastData && (lastTool.toolName === "preview_order" ? !lastData.error : REFUSED.includes(lastData.error?.code));

  async function changeQuantity(dish_id: string, quantity: number) {
    setCartError("");
    try {
      setCart(await api<CartView>("/api/cart", { dish_id, quantity, mode: "set" }));
    } catch (e) {
      setCartError((e as Error).message);
    }
  }

  async function changeGroup(open: boolean) {
    setCartError("");
    try {
      setGroupId((await api<{ group_id: string | null }>("/api/group", undefined, open ? "POST" : "DELETE")).group_id);
      await refresh();
    } catch (e) {
      setCartError((e as Error).message);
    }
  }

  async function saveProfile(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    try {
      onUser((await api<{ user: Profile }>("/api/profile", readProfile(new FormData(e.currentTarget), user), "PUT")).user);
      setEditing(false);
      setProfileError("");
    } catch (err) {
      setProfileError((err as Error).message);
    }
  }

  const count = cart?.items.reduce((n, i) => n + i.quantity, 0) ?? 0;
  const panel = (
    <CartPanel cart={cart} order={order} busy={busy} error={cartError} onQuantity={changeQuantity} groupId={groupId} onGroup={changeGroup}
      onReview={() => { setCartOpen(false); send("Show me the order preview for my cart"); }} />
  );
  const facts = [
    { icon: MapPin, text: user.city },
    { icon: Leaf, text: DIET_TEXT[user.diet] },
    ...(user.allergens.length ? [{ icon: ShieldAlert, text: `No ${user.allergens.join(", ").replaceAll("_", " ")}` }] : []),
    ...(user.budget ? [{ icon: IndianRupee, text: `${user.budget} budget` }] : []),
  ];

  return (
    <div className="flex h-dvh flex-col">
      <header className="flex items-center gap-2 border-b border-line px-4 py-2.5 sm:px-6">
        <h1><Logo /></h1>
        <button onClick={() => setEditing(true)} className="mx-auto hidden cursor-pointer items-center gap-4 rounded-xl bg-mist px-4 py-2 text-sm hover:bg-leaf-soft md:flex" aria-label="Edit your food profile">
          {facts.map(({ icon: Icon, text }) => <span key={text} className="flex items-center gap-1.5"><Icon className="size-4 text-leaf" />{text}</span>)}
        </button>
        <div className="ml-auto flex md:ml-0">
          {messages.length > 0 && <button className="btn-icon" disabled={busy} onClick={() => { setMessages([]); setUpdates([]); }} aria-label="New chat" title="New chat"><SquarePen className="size-5" /></button>}
          <button className="btn-icon" onClick={() => setEditing(true)} aria-label="Food profile" title="Food profile"><UserRound className="size-5" /></button>
          <button className="btn-icon" onClick={async () => { await api("/api/auth/logout", {}); onUser(null); }} aria-label="Log out" title="Log out"><LogOut className="size-5" /></button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <main className="flex min-w-0 flex-1 flex-col">
          <div className="flex-1 overflow-y-auto px-4 sm:px-6">
            <div className="mx-auto max-w-2xl space-y-6 py-6" aria-live="polite">
              {!messages.length && (
                <div className="pt-[6dvh]">
                  <h2 className="text-3xl font-bold tracking-tight text-balance sm:text-4xl">What would you like to eat?</h2>
                  <p className="mt-2 text-muted sm:text-lg">Ask in English or Hinglish. Genie keeps to your diet, allergies and budget.</p>
                  <div className="mt-8 grid gap-3 sm:grid-cols-2">
                    {IDEAS.map(({ icon: Icon, text }) => (
                      <button key={text} className="card flex cursor-pointer items-center gap-3 p-4 text-left font-medium transition-colors hover:border-leaf hover:bg-leaf-soft" onClick={() => send(text)}>
                        <Icon className="size-5 shrink-0 text-leaf" />{text}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {messages.map((m) => <ChatMessage key={m.id} message={m} busy={busy} onSend={send} />)}
              {status === "submitted" && (
                <p className="flex items-center gap-2 text-sm text-muted"><Sparkles className="size-4 text-leaf" />Genie is thinking
                  <span className="blink flex gap-1" aria-hidden><span className="size-1 rounded-full bg-muted" /><span className="size-1 rounded-full bg-muted" /><span className="size-1 rounded-full bg-muted" /></span>
                </p>
              )}
              {awaitingYes && (
                <div className="rise flex flex-wrap gap-3">
                  <button className="btn" onClick={() => send("Yes, place the order")}>Yes, order it</button>
                  <button className="btn-quiet" onClick={() => send("No, don't order yet")}>Not yet</button>
                </div>
              )}
              {updates.map((u, i) => <p key={i} className="rise flex w-fit items-center gap-2 rounded-xl bg-leaf-soft px-3.5 py-2 text-sm font-medium text-leaf-deep"><Bike className="size-4" />{u}</p>)}
              {error && (
                <p role="alert" className="flex flex-wrap items-center gap-x-3 rounded-xl bg-chilli-soft px-4 py-3 text-sm text-chilli">Genie could not answer just now.
                  <button className="cursor-pointer font-semibold underline underline-offset-4" onClick={() => regenerate()}>Try again</button>
                </p>
              )}
              <div ref={end} />
            </div>
          </div>

          <div className="px-4 pb-4 sm:px-6">
            <div className="mx-auto max-w-2xl">
              {(count > 0 || order) && (
                <button className="mb-3 flex w-full cursor-pointer items-center gap-3 rounded-xl bg-leaf-deep px-4 py-3 text-left text-sm font-semibold text-white lg:hidden" onClick={() => setCartOpen(true)}>
                  {count > 0 ? <><ShoppingBag className="size-5" />{count} {count === 1 ? "item" : "items"}, ₹{cart!.total}<span className="ml-auto">View cart</span></>
                    : <><Bike className="size-5" />{STATUS_TEXT[order!.status]}<span className="ml-auto">Track</span></>}
                </button>
              )}
              {voice.problem && <p role="alert" className="mb-2 text-sm text-chilli">{voice.problem}</p>}
              <form className="flex items-center gap-1 rounded-2xl border border-line bg-white p-1.5 pl-4 shadow-[0_2px_12px_rgb(20_32_26/0.07)] focus-within:border-leaf focus-within:ring-3 focus-within:ring-leaf/15" onSubmit={(e) => { e.preventDefault(); if (!busy) send(input); }}>
                <input className="min-w-0 flex-1 bg-transparent py-2 text-base outline-none placeholder:text-muted" value={input} onChange={(e) => setInput(e.target.value)} aria-label="Message Genie" placeholder={voice.listening ? "Listening…" : "Paneer biryani for two…"} maxLength={1000} />
                {voice.supported && (
                  <button type="button" className={`btn-icon ${voice.listening ? "bg-chilli-soft text-chilli" : ""}`} onClick={voice.toggle} aria-pressed={voice.listening} disabled={busy} aria-label="Speak your order" title="Speak your order"><Mic className="size-5" /></button>
                )}
                {busy ? <button type="button" className="btn size-10 shrink-0 p-0" onClick={stop} aria-label="Stop"><Square className="size-4 fill-current" /></button>
                  : <button className="btn size-10 shrink-0 p-0" disabled={!input.trim()} aria-label="Send"><ArrowUp className="size-5" /></button>}
              </form>
            </div>
          </div>
        </main>
        <aside className="hidden w-[380px] shrink-0 overflow-y-auto border-l border-line bg-mist p-5 lg:block" aria-label="Cart and order">{panel}</aside>
      </div>

      <Sheet open={cartOpen} onClose={() => setCartOpen(false)} title="Cart and order">{panel}</Sheet>
      <Sheet open={editing} onClose={() => setEditing(false)} title="Your food profile">
        {editing && (
          <form onSubmit={saveProfile} className="space-y-5">
            <ProfileFields value={user} />
            {profileError && <p role="alert" className="rounded-xl bg-chilli-soft px-4 py-3 text-sm text-chilli">{profileError}</p>}
            <button className="btn w-full">Save profile</button>
          </form>
        )}
      </Sheet>
    </div>
  );
}
