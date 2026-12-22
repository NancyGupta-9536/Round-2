export type Profile = {
  email: string; diet: "veg" | "jain" | "eggetarian" | "nonveg"; allergens: string[]; city: string; address: string; budget: number | null;
};

export async function api<T>(url: string, body?: unknown, method = body === undefined ? "GET" : "POST"): Promise<T> {
  const res = await fetch(url, {
    method, ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error?.message ?? "Something went wrong.");
  return data;
}

export const STATUS_TEXT: Record<string, string> = {
  PLACED: "Order placed", ACCEPTED: "Restaurant accepted your order", PREPARING: "Your food is being prepared",
  OUT_FOR_DELIVERY: "Out for delivery", DELIVERED: "Delivered. Enjoy your meal!", CANCELLED: "Order cancelled",
};
