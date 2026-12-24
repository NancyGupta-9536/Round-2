import { z } from "zod";
import { CITY_NAMES } from "./geo";
import { LIFECYCLE } from "./simulator";

/** Input and output schemas shared by the REST API, the MCP tools and the UI. */
const price = z.number().describe("Rupees");

export const searchInput = z.object({
  query: z.string().max(100).optional().describe("Dish or restaurant name, e.g. 'paneer biryani'. Every word must match."),
  cuisine: z.string().max(40).optional().describe("North Indian, South Indian, Chinese, Biryani, Street Food, Healthy, Desserts or Seafood"),
  city: z.enum(CITY_NAMES).optional().describe("Defaults to the user's city. Only the user's city can be ordered from."),
  veg_only: z.boolean().optional().describe("Only vegetarian dishes, on top of the saved diet"),
  exclude_allergens: z.array(z.string().max(40)).max(20).optional().describe("Allergens to avoid in addition to the saved profile"),
  max_price: z.number().positive().optional().describe("Highest price of one dish, in rupees"),
  min_rating: z.number().min(0).max(5).optional().describe("Lowest restaurant rating"),
  max_eta_minutes: z.number().positive().optional().describe("Prep time plus travel time"),
  min_spice: z.number().int().min(1).max(5).optional().describe("4 or more is spicy"),
  max_spice: z.number().int().min(1).max(5).optional().describe("2 or less is mild"),
  include_closed: z.boolean().optional().describe("Also list closed restaurants, which cannot take orders"),
  limit: z.number().int().min(1).max(20).optional().describe("Restaurants to return, default 5"),
});

const dish = z.object({
  dish_id: z.string(), name: z.string(), price, veg_type: z.enum(["veg", "egg", "nonveg"]), jain_friendly: z.boolean(),
  spice_level: z.number(), allergens: z.array(z.string()), rating: z.number(), prep_minutes: z.number(), eta_minutes: z.number(),
});
const restaurant = z.object({
  restaurant_id: z.string(), name: z.string(), city: z.string(), cuisine: z.string(), description: z.string(),
  rating: z.number(), price_band: z.number(), open_hours: z.string(), is_open: z.boolean(), travel_minutes: z.number(),
});

export const searchOutput = z.object({
  restaurants: z.array(restaurant.extend({ matching_dishes: z.array(dish) })),
  total_matching_restaurants: z.number(),
  hidden_for_safety: z.number().describe("Dishes that matched the search but break the user's diet or allergens"),
  alternatives: z.array(z.object({ dish_id: z.string(), name: z.string(), price, restaurant_id: z.string(), restaurant_name: z.string() }))
    .describe("When nothing matches: real dishes that are safe for the user. Suggest only these."),
  notes: z.array(z.string()),
});

export const menuInput = z.object({ restaurant_id: z.string().max(20).describe("For example R001") });
export const menuOutput = z.object({
  restaurant,
  dishes: z.array(dish.extend({
    can_order: z.boolean().describe("False when the dish breaks the user's diet or allergens"),
    blocked_reasons: z.array(z.string()),
  })),
  notes: z.array(z.string()),
});

export const addToCartInput = z.object({
  dish_id: z.string().max(20).describe("For example D0001"),
  quantity: z.number().int().min(0).max(50).default(1),
  mode: z.enum(["add", "set"]).default("add")
    .describe("'add' adds to the current quantity. 'set' makes it exactly this quantity; set 0 to remove the dish."),
  replace_cart: z.boolean().default(false).describe("Empty the cart first. Needed to switch restaurant."),
});

const addedBy = z.string().optional().describe("The friend who added this in a group order. Missing for the user's own dishes.");

export const cartOutput = z.object({
  restaurant_id: z.string().nullable(), restaurant_name: z.string().nullable(),
  items: z.array(z.object({
    dish_id: z.string(), name: z.string(), quantity: z.number(), unit_price: price, line_total: price, added_by: addedBy,
  })),
  total: price, eta_minutes: z.number().nullable(), notes: z.array(z.string()),
});

export const previewOutput = cartOutput.extend({
  confirmation_id: z.string().describe("Pass to place_order after the user says yes"),
  expires_at: z.string(), delivery_address: z.string(),
  needs_acknowledgement: z.boolean().describe("True above the user's budget or ₹2,000: ask again about the exact total"),
  warnings: z.array(z.string()),
});

export const placeOrderInput = z.object({
  confirmation_id: z.string().max(100).describe("From preview_order. Valid once, for 10 minutes, for an unchanged cart."),
  acknowledged_total: z.number().optional()
    .describe("Required when needs_acknowledgement is true: the exact total the user has just approved again"),
});

const status = z.enum([...LIFECYCLE, "CANCELLED"]);
export const orderInput = z.object({ order_id: z.string().max(50) });
export const trackInput = z.object({ order_id: z.string().max(50).optional().describe("Defaults to the latest order") });
export const orderOutput = z.object({
  order_id: z.string(), status, restaurant_id: z.string(), restaurant_name: z.string(),
  items: z.array(z.object({ dish_id: z.string(), name: z.string(), quantity: z.number(), unit_price: price, added_by: addedBy })),
  total: price, delivery_address: z.string(), eta_minutes: z.number(), placed_at: z.string(),
  history: z.array(z.object({ status, at: z.string() })), can_cancel: z.boolean(),
});

export type SearchInput = z.infer<typeof searchInput>;
export type CartView = z.infer<typeof cartOutput>;
export type PreviewView = z.infer<typeof previewOutput>;
export type OrderView = z.infer<typeof orderOutput>;
