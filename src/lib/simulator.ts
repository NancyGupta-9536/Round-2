export const LIFECYCLE = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"] as const;
export type OrderStatus = (typeof LIFECYCLE)[number] | "CANCELLED";

/** Seconds after placement at which each stage starts. Compressed so a demo finishes in five minutes. */
const STARTS_AT = [0, 20, 60, 180, 300];

type Timeline = { placedAt: Date; cancelledAt: Date | null };

/**
 * Status is a pure function of time, so it needs no worker or cron on serverless hosting,
 * cannot skip a stage, and is the same whichever instance answers.
 */
export function orderStatus(order: Timeline, now = new Date()): OrderStatus {
  if (order.cancelledAt) return "CANCELLED";
  const elapsed = (now.getTime() - order.placedAt.getTime()) / 1000;
  return LIFECYCLE[Math.max(0, STARTS_AT.findLastIndex((s) => elapsed >= s))];
}

export function statusHistory(order: Timeline, now = new Date()) {
  const end = order.cancelledAt ?? now;
  const history: { status: OrderStatus; at: string }[] = LIFECYCLE
    .map((status, i) => ({ status, at: new Date(order.placedAt.getTime() + STARTS_AT[i] * 1000) }))
    .filter((s) => s.at <= end || s.status === "PLACED")
    .map((s) => ({ status: s.status, at: s.at.toISOString() }));
  if (order.cancelledAt) history.push({ status: "CANCELLED", at: order.cancelledAt.toISOString() });
  return history;
}

/** Free to cancel until the kitchen starts cooking. */
export const canCancel = (status: OrderStatus) => status === "PLACED" || status === "ACCEPTED";
