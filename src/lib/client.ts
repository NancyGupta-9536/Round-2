export type Profile = {
  email: string; diet: "veg" | "jain" | "eggetarian" | "nonveg"; allergens: string[]; city: string; address: string; budget: number | null;
};

export async function api<T>(url: string, body?: unknown, method = body === undefined ? "GET" : "POST", headers: Record<string, string> = {}): Promise<T> {
  const res = await fetch(url, {
    method, headers: body === undefined ? headers : { "Content-Type": "application/json", ...headers }, body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error?.message ?? "Something went wrong.");
  return data;
}

/** Repeats while the tab is visible. Returns the clean-up function. */
export function poll(work: () => void, ms: number) {
  const timer = setInterval(() => { if (!document.hidden) work(); }, ms);
  return () => clearInterval(timer);
}

export const STATUS_TEXT: Record<string, string> = {
  PLACED: "Order placed", ACCEPTED: "Restaurant accepted your order", PREPARING: "Your food is being prepared",
  OUT_FOR_DELIVERY: "Out for delivery", DELIVERED: "Delivered. Enjoy your meal!", CANCELLED: "Order cancelled",
};
