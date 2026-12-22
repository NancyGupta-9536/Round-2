import { createLocalDb, setDb } from "@/db";
import { createEvalUser, evalTokenInput, issueToken } from "@/lib/auth";
import dishData from "../data/dishes.json";
import restaurantData from "../data/restaurants.json";

process.env.AUTH_SECRET = "test-secret-test-secret-test-secret-00";

export const setupDb = async () => setDb(await createLocalDb());
export const makeUser = (profile: object = {}) => createEvalUser(evalTokenInput.parse({ city: "Bengaluru", ...profile }));
export const tokenFor = async (profile: object = {}) => issueToken((await makeUser(profile)).id);

type Pick = { city?: string; open?: boolean; name?: string; vegType?: string; allergen?: string; safe?: boolean; not?: string };
const byId = new Map(restaurantData.map((r) => [r.id, r]));

export function findDish(p: Pick) {
  const dish = dishData.find((d) => {
    const r = byId.get(d.restaurant_id)!;
    return r.city === (p.city ?? "Bengaluru") && r.is_open === (p.open ?? true)
      && (!p.name || d.name.startsWith(p.name)) && (!p.vegType || d.veg_type === p.vegType)
      && (!p.allergen || (d.allergens as string[]).includes(p.allergen))
      && (!p.safe || !d.allergens.length) && (!p.not || d.restaurant_id !== p.not);
  });
  if (!dish) throw new Error(`No dish for ${JSON.stringify(p)}`);
  return dish;
}
