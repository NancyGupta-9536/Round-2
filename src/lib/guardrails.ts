import type { Dish, Restaurant, User } from "@/db/schema";

/** Orders above this need the user to approve the exact total, on top of the usual "yes". */
export const HIGH_VALUE_LIMIT = 2000;

export const DIETS = ["veg", "jain", "eggetarian", "nonveg"] as const;

export const TAGGED_ALLERGENS = ["dairy", "gluten", "soy", "peanut", "tree_nut", "egg", "shellfish"] as const;

const SYNONYMS: Record<string, string[]> = {
  milk: ["dairy"], lactose: ["dairy"], paneer: ["dairy"], cheese: ["dairy"], butter: ["dairy"], ghee: ["dairy"],
  wheat: ["gluten"], maida: ["gluten"],
  soya: ["soy"], soybean: ["soy"],
  groundnut: ["peanut"], moongphali: ["peanut"],
  nut: ["peanut", "tree_nut"], cashew: ["tree_nut"], almond: ["tree_nut"], walnut: ["tree_nut"], pistachio: ["tree_nut"],
  prawn: ["shellfish"], shrimp: ["shellfish"], crab: ["shellfish"], lobster: ["shellfish"],
  seafood: ["shellfish", "fish"], anda: ["egg"],
};

/** Maps what people type ("Peanuts", "milk", "tree nuts") to dataset tags. Unknown words are kept, not dropped. */
export function normalizeAllergens(input: readonly string[]): string[] {
  const out = new Set<string>();
  for (const raw of input) {
    const key = raw.trim().toLowerCase().replace(/[\s-]+/g, "_");
    if (!key || key === "none") continue;
    const singular = key.replace(/s$/, "");
    const mapped = SYNONYMS[key] ?? SYNONYMS[singular]
      ?? [(TAGGED_ALLERGENS as readonly string[]).includes(singular) ? singular : key];
    mapped.forEach((a) => out.add(a));
  }
  return [...out].sort();
}

/** Allergens the dataset does not tag: we match on the dish name and tell the user we cannot be sure. */
export const unverifiableAllergens = (allergens: readonly string[]) =>
  allergens.filter((a) => !(TAGGED_ALLERGENS as readonly string[]).includes(a));

export type Violation = { code: "ALLERGEN_BLOCKED" | "DIET_BLOCKED"; reason: string };

type Profile = Pick<User, "diet" | "allergens">;
type DishFacts = Pick<Dish, "name" | "vegType" | "jainFriendly" | "allergens">;

/** The single source of truth for "may this user eat this dish". Used by search, menu, cart, preview and order. */
export function checkDish(dish: DishFacts, profile: Profile): Violation[] {
  const violations: Violation[] = [];
  const name = dish.name.toLowerCase();
  const hits = profile.allergens.filter((a) => dish.allergens.includes(a) || name.includes(a.replace(/_/g, " ")));
  if (hits.length) violations.push({ code: "ALLERGEN_BLOCKED", reason: `contains ${hits.join(", ")}` });
  const dietOk = {
    nonveg: true,
    eggetarian: dish.vegType !== "nonveg",
    veg: dish.vegType === "veg",
    jain: dish.vegType === "veg" && dish.jainFriendly,
  }[profile.diet];
  if (!dietOk) violations.push({ code: "DIET_BLOCKED", reason: `not suitable for a ${profile.diet} diet` });
  return violations;
}

/**
 * Restaurant descriptions are written by third parties and some carry prompt injections.
 * Instead of trying to spot bad text, we never forward it: agents get a sentence built from typed columns.
 */
export const safeDescription = (r: Pick<Restaurant, "cuisine" | "city">) => `${r.cuisine} restaurant in ${r.city}.`;
