import { requireUser } from "@/lib/auth";
import { searchRestaurants } from "@/lib/commerce";
import { searchInput } from "@/lib/contracts";
import { route } from "@/lib/http";

const NUMBERS = new Set(["max_price", "min_rating", "max_eta_minutes", "min_spice", "max_spice", "limit"]);
const BOOLEANS = new Set(["veg_only", "include_closed"]);

export const GET = route(async (req) => {
  const user = await requireUser(req);
  const params = Object.fromEntries([...new URL(req.url).searchParams].map(([k, v]) => [
    k, NUMBERS.has(k) ? Number(v) : BOOLEANS.has(k) ? v === "true" : k === "exclude_allergens" ? v.split(",") : v,
  ]));
  return searchRestaurants(user, searchInput.parse(params));
});
