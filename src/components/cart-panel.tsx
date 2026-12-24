import { Clock, Minus, Plus, ShoppingBag, Trash2, TriangleAlert } from "lucide-react";
import { STATUS_TEXT } from "@/lib/client";
import type { CartView, OrderView } from "@/lib/contracts";
import { LIFECYCLE } from "@/lib/simulator";
import { GroupShare } from "./group-share";

type Props = {
  cart: CartView | null; order: OrderView | null; busy: boolean; error: string;
  onQuantity: (dishId: string, quantity: number) => void; onReview: () => void;
  groupId: string | null; onGroup: (open: boolean) => void;
};

export function CartPanel({ cart, order, busy, error, onQuantity, onReview, groupId, onGroup }: Props) {
  return (
    <div className="space-y-4">
      {error && <p role="alert" className="rounded-xl bg-chilli-soft px-4 py-3 text-sm text-chilli">{error}</p>}
      <Cart cart={cart} busy={busy} onQuantity={onQuantity} onReview={onReview} />
      {(groupId || Boolean(cart?.items.length)) && <GroupShare groupId={groupId} busy={busy} onGroup={onGroup} />}
      {order && <Tracker order={order} />}
    </div>
  );
}

function Cart({ cart, busy, onQuantity, onReview }: Omit<Props, "order" | "error" | "groupId" | "onGroup">) {
  if (!cart?.items.length) {
    return (
      <section className="card flex flex-col items-center px-6 py-10 text-center">
        <ShoppingBag className="size-8 text-leaf" strokeWidth={1.5} />
        <h2 className="mt-3 font-semibold">Your cart is empty</h2>
        <p className="mt-1 text-sm text-muted">Tell Genie what you want and it will appear here.</p>
      </section>
    );
  }
  return (
    <section className="card p-5">
      <h2 className="text-lg font-bold tracking-tight">Your cart</h2>
      <p className="text-sm text-muted">{cart.restaurant_name}</p>
      <ul className="mt-4 space-y-4">
        {cart.items.map((i, n) => (
          <li key={n} className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <p className="font-medium leading-snug">{i.name}</p>
              <p className="text-sm tabular-nums text-muted">₹{i.unit_price} each</p>
            </div>
            {i.added_by ? <p className="max-w-28 rounded-lg bg-leaf-soft px-2.5 py-1 text-sm font-medium break-words text-leaf-deep">{i.quantity} for {i.added_by}</p> : <div className="flex items-center rounded-xl border border-line">
              <button className="flex size-9 cursor-pointer items-center justify-center text-leaf disabled:opacity-40" disabled={busy} onClick={() => onQuantity(i.dish_id, i.quantity - 1)} aria-label={i.quantity === 1 ? `Remove ${i.name}` : `One less ${i.name}`}>
                {i.quantity === 1 ? <Trash2 className="size-4" /> : <Minus className="size-4" />}
              </button>
              <span className="w-5 text-center font-semibold tabular-nums">{i.quantity}</span>
              <button className="flex size-9 cursor-pointer items-center justify-center text-leaf disabled:opacity-40" disabled={busy} onClick={() => onQuantity(i.dish_id, i.quantity + 1)} aria-label={`One more ${i.name}`}>
                <Plus className="size-4" />
              </button>
            </div>}
          </li>
        ))}
      </ul>
      <div className="mt-5 border-t border-dashed border-line pt-4">
        <p className="flex items-baseline justify-between"><span className="font-semibold">Total</span><span className="text-2xl font-bold tabular-nums tracking-tight">₹{cart.total}</span></p>
        <p className="mt-1 flex items-center gap-1.5 text-sm text-muted"><Clock className="size-4" /> About {cart.eta_minutes} minutes</p>
      </div>
      {cart.notes.map((n) => (
        <p key={n} className="mt-3 flex gap-2 rounded-xl bg-turmeric-soft px-3 py-2.5 text-sm text-turmeric-ink"><TriangleAlert className="mt-0.5 size-4 shrink-0" />{n}</p>
      ))}
      <button className="btn mt-4 w-full" disabled={busy} onClick={onReview}>Review order</button>
    </section>
  );
}

const time = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });

function Tracker({ order }: { order: OrderView }) {
  const reached = new Map(order.history.map((h) => [h.status, h.at]));
  const steps = order.status === "CANCELLED" ? order.history.map((h) => h.status) : LIFECYCLE;
  return (
    <section className="card p-5" aria-live="polite">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-lg font-bold tracking-tight">Latest order</h2>
        <span className="font-semibold tabular-nums">₹{order.total}</span>
      </div>
      <p className="text-sm text-muted">{order.restaurant_name}</p>
      <ol className="mt-4">
        {steps.map((s, i) => {
          const at = reached.get(s);
          const current = s === order.status;
          const colour = !at ? "bg-line" : s === "CANCELLED" ? "bg-chilli" : "bg-leaf";
          return (
            <li key={s} className="relative flex gap-3 pb-4 last:pb-0" aria-current={current ? "step" : undefined}>
              {i < steps.length - 1 && <span className={`absolute left-[5px] top-4 h-full w-0.5 ${reached.has(steps[i + 1]) ? "bg-leaf" : "bg-line"}`} />}
              <span className={`relative mt-1.5 size-3 shrink-0 rounded-full ${colour} ${current ? "ring-4 ring-leaf-soft" : ""}`} />
              <span className={`flex-1 text-sm ${current ? "font-semibold" : at ? "" : "text-muted"}`}>{STATUS_TEXT[s]}</span>
              {at && <span className="text-sm tabular-nums text-muted">{time(at)}</span>}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
