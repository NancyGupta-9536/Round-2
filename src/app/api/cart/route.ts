import { requireUser } from "@/lib/auth";
import { addToCart, viewCart } from "@/lib/commerce";
import { addToCartInput } from "@/lib/contracts";
import { route } from "@/lib/http";

export const GET = route(async (req) => viewCart(await requireUser(req)));

export const POST = route(async (req) => {
  const user = await requireUser(req);
  return addToCart(user, addToCartInput.parse(await req.json()));
});
