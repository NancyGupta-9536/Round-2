import { requireUser } from "@/lib/auth";
import { listOrders, placeOrder } from "@/lib/commerce";
import { placeOrderInput } from "@/lib/contracts";
import { route } from "@/lib/http";

export const GET = route(async (req) => ({ orders: await listOrders(await requireUser(req)) }));

export const POST = route(async (req) => {
  const user = await requireUser(req);
  return placeOrder(user, placeOrderInput.parse(await req.json()));
});
