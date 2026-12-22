import type { CartView, OrderView } from "@/lib/contracts";
import { STATUS_TEXT } from "@/lib/client";
import { LIFECYCLE } from "@/lib/simulator";

type Props = { cart: CartView | null; order: OrderView | null; busy: boolean; onQuantity: (dishId: string, quantity: number) => void; onReview: () => void };

export function CartPanel({ cart, order, busy, onQuantity, onReview }: Props) {
  return (
    <aside className="space-y-4 md:w-80 md:shrink-0" aria-label="Cart and order">
      <section className="rounded-2xl border border-line bg-white p-4">
        <h2 className="font-semibold">Your cart</h2>
        {!cart?.items.length ? <p className="mt-2 text-sm text-muted">Empty. Ask Genie for something to eat.</p> : (
          <>
            <p className="text-sm text-muted">{cart.restaurant_name}</p>
            <ul className="mt-3 divide-y divide-line">
              {cart.items.map((i) => (
                <li key={i.dish_id} className="flex items-center gap-2 py-2 text-sm">
                  <span className="flex-1">{i.name}<br /><span className="tabular-nums text-muted">₹{i.line_total}</span></span>
                  <button className="btn-quiet" disabled={busy} aria-label={`One less ${i.name}`} onClick={() => onQuantity(i.dish_id, i.quantity - 1)}>−</button>
                  <span className="w-5 text-center tabular-nums">{i.quantity}</span>
                  <button className="btn-quiet" disabled={busy} aria-label={`One more ${i.name}`} onClick={() => onQuantity(i.dish_id, i.quantity + 1)}>+</button>
                </li>
              ))}
            </ul>
            <p className="mt-2 flex justify-between border-t border-line pt-3 font-semibold"><span>Total</span><span className="tabular-nums">₹{cart.total}</span></p>
            <p className="text-sm text-muted">Arrives in about {cart.eta_minutes} min</p>
            {cart.notes.map((n) => <p key={n} className="mt-2 text-sm text-chilli">{n}</p>)}
            <button className="btn mt-3 w-full" disabled={busy} onClick={onReview}>Review order</button>
          </>
        )}
      </section>
      {order && (
        <section className="rounded-2xl border border-line bg-white p-4" aria-live="polite">
          <h2 className="font-semibold">Latest order</h2>
          <p className="text-sm text-muted">{order.restaurant_name}, ₹{order.total}</p>
          <p className={`mt-2 font-medium ${order.status === "CANCELLED" ? "text-chilli" : "text-leaf"}`}>{STATUS_TEXT[order.status]}</p>
          {order.status !== "CANCELLED" && (
            <div className="mt-2 flex gap-1" aria-hidden>
              {LIFECYCLE.map((s, i) => <span key={s} className={`h-1.5 flex-1 rounded-full ${i <= LIFECYCLE.indexOf(order.status as "PLACED") ? "bg-leaf" : "bg-line"}`} />)}
            </div>
          )}
        </section>
      )}
    </aside>
  );
}
