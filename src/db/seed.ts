import type { Db } from "./index";
import { dishes, restaurants } from "./schema";
import restaurantData from "../../data/restaurants.json";
import dishData from "../../data/dishes.json";

/** Idempotent: safe to run again on a seeded database. Dataset ids are kept as they are. */
export async function seed(db: Db) {
  await db.insert(restaurants).values(restaurantData.map((r) => ({
    id: r.id, name: r.name, city: r.city, cuisine: r.cuisine, description: r.description,
    lat: r.lat, lng: r.lng, rating: r.rating, openHours: r.open_hours, isOpen: r.is_open, priceBand: r.price_band,
  }))).onConflictDoNothing();
  const rows = dishData.map((d) => ({
    id: d.id, restaurantId: d.restaurant_id, name: d.name, vegType: d.veg_type as "veg" | "egg" | "nonveg",
    jainFriendly: d.jain_friendly, spiceLevel: d.spice_level, allergens: d.allergens as string[],
    price: d.price, prepMinutes: d.prep_minutes, rating: d.rating,
  }));
  for (let i = 0; i < rows.length; i += 500) {
    await db.insert(dishes).values(rows.slice(i, i + 500)).onConflictDoNothing();
  }
}
