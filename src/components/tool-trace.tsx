import type { DynamicToolUIPart } from "ai";

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export function toolData(part: DynamicToolUIPart): Json | null {
  if (part.state !== "output-available") return null;
  try {
    return JSON.parse((part.output as { content: { text: string }[] }).content[0].text);
  } catch {
    return null;
  }
}

const rupees = (n: number) => `₹${n}`;

function summary(name: string, input: Json, data: Json | null): string {
  const running = {
    search_restaurants: `Searching for ${input.query ?? input.cuisine ?? "matching dishes"}`, get_menu: `Reading menu ${input.restaurant_id ?? ""}`,
    add_to_cart: "Updating the cart", view_cart: "Checking the cart", preview_order: "Preparing the preview",
    place_order: "Placing the order", track_order: "Checking the order", cancel_order: "Cancelling the order",
  }[name] ?? name;
  if (!data) return `${running}…`;
  if (data.error) return `${running}: ${data.error.message}`;
  switch (name) {
    case "search_restaurants":
      return `Found ${data.total_matching_restaurants} restaurants${data.hidden_for_safety ? `, hid ${data.hidden_for_safety} unsafe dishes` : ""}`;
    case "get_menu": return `Read the menu of ${data.restaurant.name}`;
    case "add_to_cart": case "view_cart": return `Cart: ${data.items.length} ${data.items.length === 1 ? "dish" : "dishes"}, ${rupees(data.total)}`;
    case "preview_order": return `Preview ready: ${rupees(data.total)}, about ${data.eta_minutes} min`;
    default: return `Order ${String(data.status).toLowerCase().replaceAll("_", " ")}`;
  }
}

export function ToolTrace({ part }: { part: DynamicToolUIPart }) {
  const data = toolData(part);
  const failed = part.state === "output-error" || Boolean(data?.error);
  return (
    <details className="my-1 text-sm">
      <summary className={`cursor-pointer ${failed ? "text-chilli" : "text-muted"}`}>
        {part.state === "output-error" ? `${part.toolName} failed` : summary(part.toolName, (part.input ?? {}) as Json, data)}
      </summary>
      <pre className="mt-1 max-h-56 overflow-auto rounded-lg border border-line bg-white p-3 text-xs">
        {part.toolName}({JSON.stringify(part.input ?? {}, null, 2)}){data && `\n\n${JSON.stringify(data, null, 2)}`}
      </pre>
    </details>
  );
}
