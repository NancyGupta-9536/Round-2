"use client";

import { Bike, Minus, Plus, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { STATUS_TEXT, api, poll } from "@/lib/client";
import type { GroupView } from "@/lib/group";
import { AllergyField, DietField } from "./profile-fields";
import { Logo, VegMark } from "./ui";

/** A friend's page. There is no account: joining returns a member id, which this browser keeps. */
export function GroupPage({ id }: { id: string }) {
  const [view, setView] = useState<GroupView | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const key = `twiggy-group-${id}`;
  const url = `/api/group/${encodeURIComponent(id)}`;

  const headers = useCallback((): Record<string, string> => {
    const member = localStorage.getItem(key);
    return member ? { "x-group-member": member } : {};
  }, [key]);
  const load = useCallback(async () => setView(await api<GroupView>(url, undefined, "GET", headers())), [url, headers]);

  useEffect(() => { load().catch((e: Error) => setError(e.message)); }, [load]);
  const done = !view || view.state === "closed" || view.order_status === "DELIVERED" || view.order_status === "CANCELLED";
  useEffect(() => done || busy ? undefined : poll(() => { load().catch(() => {}); }, 4000), [done, busy, load]);

  async function attempt(work: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (e) {
      setError((e as Error).message);
      await load().catch(() => {});
    } finally {
      setBusy(false);
    }
  }

  const join = (form: FormData) => attempt(async () => {
    const body = { name: form.get("name"), diet: form.get("diet"), allergens: form.getAll("allergens") };
    localStorage.setItem(key, (await api<{ member_id: string }>(`${url}/join`, body)).member_id);
    await load();
  });
  const change = (dish_id: string, quantity: number) => attempt(async () =>
    setView(await api<GroupView>(`${url}/items`, { dish_id, quantity }, "POST", headers())));

  const alert = error && <p role="alert" className="rounded-xl bg-chilli-soft px-4 py-3 text-sm text-chilli">{error}</p>;

  return (
    <div className="min-h-dvh bg-mist">
      <header className="bg-leaf-deep px-4 pb-8 pt-5 text-white sm:px-6">
        <div className="mx-auto max-w-4xl">
          <Logo light />
          {view && <>
            <h1 className="mt-7 text-3xl font-bold tracking-tight sm:text-4xl">{view.restaurant_name}</h1>
            <p className="mt-1 text-white/80">{view.cuisine}, {view.city}. You are adding to a friend&apos;s order.</p>
          </>}
        </div>
      </header>
      <main className="mx-auto max-w-4xl space-y-4 px-4 py-6 sm:px-6">
        {!view && (alert || <p className="text-muted">Loading…</p>)}
        {view?.state === "closed" && <p className="card p-5 font-medium">This group order is closed. Ask your friend for a new link.</p>}
        {view?.state === "ordered" && (
          <p className="card flex items-center gap-3 p-5 font-semibold" aria-live="polite"><Bike className="size-5 text-leaf" />{STATUS_TEXT[view.order_status!]}</p>
        )}
        {view && view.state !== "closed" && (
          <div className="grid items-start gap-4 md:grid-cols-[1fr_320px]">
            <div className="space-y-4">
              {alert}
              {view.state === "open" && !view.me && (
                <form className="card space-y-5 p-5" onSubmit={(e) => { e.preventDefault(); join(new FormData(e.currentTarget)); }}>
                  <h2 className="text-xl font-bold tracking-tight">What can you eat?</h2>
                  <label className="block text-sm font-medium">Your first name
                    <input name="name" required maxLength={20} className="field mt-1" autoComplete="given-name" />
                  </label>
                  <DietField />
                  <AllergyField />
                  <p className="text-sm text-muted">Others see your name and dishes, not your diet or allergies.</p>
                  <button className="btn w-full" disabled={busy}>See the menu</button>
                </form>
              )}
              {view.state === "open" && view.me && <Menu view={view} busy={busy} onChange={change} />}
            </div>
            <div className={view.me ? "max-md:order-first" : ""}><Basket view={view} /></div>
          </div>
        )}
      </main>
    </div>
  );
}

function Menu({ view, busy, onChange }: { view: GroupView; busy: boolean; onChange: (dishId: string, quantity: number) => void }) {
  const mine = new Map(view.items.filter((i) => i.mine).map((i) => [i.dish_id, i.quantity]));
  const dishes = [...view.menu].sort((a, b) => Number(Boolean(a.blocked)) - Number(Boolean(b.blocked)));
  return (
    <section className="card p-5">
      <h2 className="text-xl font-bold tracking-tight">Pick your dish, {view.me}</h2>
      <ul className="mt-2 divide-y divide-line">
        {dishes.map((d) => {
          const n = mine.get(d.dish_id) ?? 0;
          return (
            <li key={d.dish_id} className="flex items-center gap-3 py-3">
              <VegMark type={d.veg_type} />
              <div className={`min-w-0 flex-1 ${d.blocked ? "text-muted" : ""}`}>
                <p className="font-medium leading-snug">{d.name}</p>
                <p className="text-sm tabular-nums text-muted">₹{d.price}{d.blocked && <span className="text-chilli">. Not for you: {d.blocked.replaceAll("_", " ")}</span>}</p>
              </div>
              {!d.blocked && (n === 0
                ? <button className="btn-quiet px-4 py-2 text-leaf" disabled={busy} onClick={() => onChange(d.dish_id, 1)} aria-label={`Add ${d.name}`}>Add</button>
                : (
                  <div className="flex items-center rounded-xl border border-leaf">
                    <button className="flex size-10 cursor-pointer items-center justify-center text-leaf disabled:opacity-40" disabled={busy} onClick={() => onChange(d.dish_id, n - 1)} aria-label={n === 1 ? `Remove ${d.name}` : `One less ${d.name}`}>{n === 1 ? <Trash2 className="size-4" /> : <Minus className="size-4" />}</button>
                    <span className="w-5 text-center font-semibold tabular-nums">{n}</span>
                    <button className="flex size-10 cursor-pointer items-center justify-center text-leaf disabled:opacity-40" disabled={busy || n >= 10} onClick={() => onChange(d.dish_id, n + 1)} aria-label={`One more ${d.name}`}><Plus className="size-4" /></button>
                  </div>
                ))}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Basket({ view }: { view: GroupView }) {
  return (
    <section className="card p-5">
      <h2 className="text-lg font-bold tracking-tight">Everyone&apos;s dishes</h2>
      {!view.items.length && <p className="mt-2 text-sm text-muted">Nothing added yet.</p>}
      <ul className="mt-3 space-y-3">
        {view.items.map((i, n) => (
          <li key={n} className="flex gap-3 text-sm">
            <span className="font-semibold tabular-nums text-leaf">{i.quantity} ×</span>
            <span className="min-w-0 flex-1">{i.name}<span className="block text-muted">{i.mine ? "You" : i.by}</span></span>
            <span className="tabular-nums">₹{i.line_total}</span>
          </li>
        ))}
      </ul>
      <p className="mt-4 flex items-baseline justify-between border-t border-dashed border-line pt-3 font-bold"><span>Total</span><span className="text-xl tabular-nums">₹{view.total}</span></p>
      {view.state === "open" && <p className="mt-2 text-sm text-muted">Your friend reviews and places the order.</p>}
    </section>
  );
}
