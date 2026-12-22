import { requireUser } from "@/lib/auth";
import { trackOrder } from "@/lib/commerce";
import { route } from "@/lib/http";

export const maxDuration = 300;
const CLOSE_AFTER_MS = 280_000; // EventSource reconnects by itself.

/** Server-sent events: one message each time the order reaches a new status. */
export const GET = route(async (req, { params }: { params: Promise<{ id: string }> }) => {
  const user = await requireUser(req);
  const { id } = await params;
  let order = await trackOrder(user, id);
  const encoder = new TextEncoder();
  const started = Date.now();
  let timer: ReturnType<typeof setTimeout>;
  const stream = new ReadableStream({
    start(controller) {
      const send = () => controller.enqueue(encoder.encode(`data: ${JSON.stringify(order)}\n\n`));
      const tick = async () => {
        try {
          const next = await trackOrder(user, id);
          if (next.status !== order.status) { order = next; send(); }
          if (["DELIVERED", "CANCELLED"].includes(order.status) || Date.now() - started > CLOSE_AFTER_MS) return controller.close();
          timer = setTimeout(tick, 3000);
        } catch (e) {
          controller.error(e);
        }
      };
      send();
      timer = setTimeout(tick, 3000);
    },
    cancel: () => clearTimeout(timer),
  });
  return new Response(stream, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform" } });
});
