import { createHash, randomBytes } from "node:crypto";
import { and, asc, desc, eq, gt, isNull } from "drizzle-orm";
import type { z } from "zod";
import { getDb, type Db } from "@/db";
import {
  cartItems, carts, confirmations, dishes, groupItems, groupMembers, groups, orders, restaurants,
  type Dish, type GroupMember, type Order, type Restaurant, type User,
} from "@/db/schema";
import type {
  CartView, OrderView, PreviewView, SearchInput, addToCartInput, menuOutput, placeOrderInput, searchOutput,
} from "./contracts";
import { AppError } from "./errors";
import { travelMinutes } from "./geo";
import { HIGH_VALUE_LIMIT, checkDish, normalizeAllergens, safeDescription, unverifiableAllergens } from "./guardrails";
import { canCancel, orderStatus, statusHistory } from "./simulator";

export const CONFIRMATION_TTL_MS = 10 * 60_000;

export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
/** `member` is the friend who added the dish in a group order. Without one, the dish is for the user. */
type Line = { dish: Dish; quantity: number; member?: GroupMember };

const restaurantView = (r: Restaurant, user: User) => ({
  restaurant_id: r.id, name: r.name, city: r.city, cuisine: r.cuisine, description: safeDescription(r),
  rating: r.rating, price_band: r.priceBand, open_hours: r.openHours, is_open: r.isOpen, travel_minutes: travelMinutes(r, user),
});

const dishView = (d: Dish, travel: number) => ({
  dish_id: d.id, name: d.name, price: d.price, veg_type: d.vegType, jain_friendly: d.jainFriendly,
  spice_level: d.spiceLevel, allergens: d.allergens, rating: d.rating, prep_minutes: d.prepMinutes,
  eta_minutes: d.prepMinutes + travel,
});

function allergenNotes(allergens: string[]) {
  const unknown = unverifiableAllergens(allergens);
  return unknown.length
    ? [`Restaurants do not label ${unknown.join(", ")}. Dishes are only checked by name, so tell the user to confirm with the restaurant.`]
    : [];
}

/** When a search finds nothing, offer real dishes, so that no client has to make one up. */
function closestSafeDishes(rows: { dishes: Dish; restaurants: Restaurant }[], profile: Pick<User, "diet" | "allergens">, input: SearchInput, words: string[]) {
  const wanted = (d: Dish) => words.filter((w) => d.name.toLowerCase().includes(w)).length;
  const cuisines = new Set(rows.filter(({ dishes: d }) => words.length && wanted(d) === words.length).map((r) => r.restaurants.cuisine));
  const score = ({ dishes: d, restaurants: r }: (typeof rows)[number]) => wanted(d) * 2 + Number(cuisines.has(r.cuisine));
  const names = new Set<string>();
  return rows
    .filter(({ dishes: d, restaurants: r }) => r.isOpen && !checkDish(d, profile).length
      && (!input.veg_only || d.vegType === "veg") && (input.max_price === undefined || d.price <= input.max_price))
    .sort((a, b) => score(b) - score(a) || b.dishes.rating - a.dishes.rating || a.dishes.id.localeCompare(b.dishes.id))
    .filter(({ dishes: d }) => !names.has(baseName(d)) && names.add(baseName(d)))
    .slice(0, 3)
    .map(({ dishes: d, restaurants: r }) => ({ dish_id: d.id, name: d.name, price: d.price, restaurant_id: r.id, restaurant_name: r.name }));
}

/** "Masala Dosa (Regular)" and "Masala Dosa (Large)" are one dish to a person. */
const baseName = (d: Pick<Dish, "name">) => d.name.replace(/\s*\(.*\)$/, "");

/** Every dish this user can order right now, by name. Genie may suggest only these. */
export async function safeDishNames(user: User) {
  const db = await getDb();
  const rows = await db.select({ name: dishes.name, vegType: dishes.vegType, jainFriendly: dishes.jainFriendly, allergens: dishes.allergens })
    .from(dishes).innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id))
    .where(and(eq(restaurants.city, user.city), eq(restaurants.isOpen, true)));
  return [...new Set(rows.filter((d) => !checkDish(d, user).length).map(baseName))].sort();
}

export async function searchRestaurants(user: User, input: SearchInput): Promise<z.infer<typeof searchOutput>> {
  const db = await getDb();
  const rows = await db.select().from(dishes)
    .innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id))
    .where(eq(restaurants.city, input.city ?? user.city));

  const profile = {
    diet: user.diet,
    allergens: [...new Set([...user.allergens, ...normalizeAllergens(input.exclude_allergens ?? [])])],
  };
  const words = input.query?.toLowerCase().split(/\s+/).filter(Boolean) ?? [];
  const cuisine = input.cuisine?.trim().toLowerCase();
  let hidden = 0;
  const found = new Map<string, { restaurant: Restaurant; travel: number; dishes: Dish[] }>();

  for (const { dishes: d, restaurants: r } of rows) {
    if (!r.isOpen && !input.include_closed) continue;
    if (cuisine && r.cuisine.toLowerCase() !== cuisine) continue;
    if (input.min_rating !== undefined && r.rating < input.min_rating) continue;
    const dishName = d.name.toLowerCase();
    const restaurantName = r.name.toLowerCase();
    if (words.length && !words.every((w) => dishName.includes(w)) && !words.every((w) => restaurantName.includes(w))) continue;
    if (input.veg_only && d.vegType !== "veg") continue;
    if (input.max_price !== undefined && d.price > input.max_price) continue;
    if (input.min_spice !== undefined && d.spiceLevel < input.min_spice) continue;
    if (input.max_spice !== undefined && d.spiceLevel > input.max_spice) continue;
    const travel = travelMinutes(r, user);
    if (input.max_eta_minutes !== undefined && d.prepMinutes + travel > input.max_eta_minutes) continue;
    if (checkDish(d, profile).length) { hidden++; continue; }
    const entry = found.get(r.id) ?? { restaurant: r, travel, dishes: [] };
    entry.dishes.push(d);
    found.set(r.id, entry);
  }

  const ranked = [...found.values()].sort((a, b) =>
    Number(b.restaurant.isOpen) - Number(a.restaurant.isOpen)
    || b.restaurant.rating - a.restaurant.rating || a.travel - b.travel || a.restaurant.id.localeCompare(b.restaurant.id));
  const notes = allergenNotes(profile.allergens);
  const alternatives = ranked.length ? [] : closestSafeDishes(rows, profile, input, words);
  if (!ranked.length) {
    notes.push(hidden
      ? `${hidden} matching dishes are sold here but break this user's diet or allergens. Say they are not safe for the user and why, not that they are unavailable. Then offer a dish from alternatives.`
      : `Nothing matches in ${input.city ?? user.city}. Say so, then offer a dish from alternatives or offer to relax a filter other than diet or allergens.`);
  }
  return {
    restaurants: ranked.slice(0, input.limit ?? 5).map((e) => ({
      ...restaurantView(e.restaurant, user),
      matching_dishes: e.dishes.sort((a, b) => b.rating - a.rating || a.price - b.price).slice(0, 5).map((d) => dishView(d, e.travel)),
    })),
    total_matching_restaurants: ranked.length, hidden_for_safety: hidden, alternatives, notes,
  };
}

export async function getMenu(user: User, restaurantId: string): Promise<z.infer<typeof menuOutput>> {
  const db = await getDb();
  const [r] = await db.select().from(restaurants).where(eq(restaurants.id, restaurantId.toUpperCase()));
  if (!r) throw new AppError("NOT_FOUND", `No restaurant with id ${restaurantId}.`);
  const menu = await db.select().from(dishes).where(eq(dishes.restaurantId, r.id)).orderBy(asc(dishes.id));
  const view = restaurantView(r, user);
  return {
    restaurant: view,
    dishes: menu.map((d) => {
      const reasons = checkDish(d, user).map((v) => v.reason);
      return { ...dishView(d, view.travel_minutes), can_order: r.isOpen && !reasons.length, blocked_reasons: reasons };
    }),
    notes: [...(r.isOpen ? [] : ["This restaurant is closed and cannot take orders."]), ...allergenNotes(user.allergens)],
  };
}

export function assertCanServe(r: Restaurant, user: User) {
  if (!r.isOpen) throw new AppError("RESTAURANT_CLOSED", `${r.name} is closed and cannot take orders.`);
  if (r.city !== user.city) throw new AppError("NOT_DELIVERABLE", `${r.name} is in ${r.city} and cannot deliver to ${user.city}.`);
}

/** Checks a dish against the person who will eat it: the user, or the friend who added it. */
export function assertAllowed(dish: Dish, eater: Pick<User, "diet" | "allergens">) {
  const [violation] = checkDish(dish, eater);
  if (violation) throw new AppError(violation.code, `${dish.name} is blocked: ${violation.reason}. Offer a safe alternative.`);
}

/** Creates the user's cart row if needed and locks it, so concurrent cart and order writes run one at a time. */
export async function lockCart(tx: Tx, userId: string) {
  await tx.insert(carts).values({ userId }).onConflictDoNothing();
  const [cart] = await tx.select().from(carts).where(eq(carts.userId, userId)).for("update");
  return cart;
}

/** The host's open group order, if any. */
export async function activeGroup(db: Db | Tx, hostId: string) {
  const [group] = await db.select().from(groups).where(and(
    eq(groups.hostId, hostId), isNull(groups.closedAt), isNull(groups.orderId), gt(groups.expiresAt, new Date())));
  return group;
}

/** The user's dishes plus those of friends in an open group order. Every later step works on this one list. */
export async function readCart(db: Db | Tx, userId: string) {
  const rows = await db.select().from(cartItems)
    .innerJoin(dishes, eq(cartItems.dishId, dishes.id))
    .innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id))
    .where(eq(cartItems.userId, userId)).orderBy(asc(dishes.id));
  const lines = rows.map((r): Line => ({ dish: r.dishes, quantity: r.cart_items.quantity }));
  const group = await activeGroup(db, userId);
  if (!group) return { restaurant: rows[0]?.restaurants ?? null, lines, group };
  const [restaurant] = await db.select().from(restaurants).where(eq(restaurants.id, group.restaurantId));
  const shared = await db.select().from(groupItems)
    .innerJoin(groupMembers, eq(groupItems.memberId, groupMembers.id))
    .innerJoin(dishes, eq(groupItems.dishId, dishes.id))
    .where(eq(groupMembers.groupId, group.id)).orderBy(asc(groupMembers.name), asc(groupMembers.id), asc(dishes.id));
  lines.push(...shared.map((r): Line => ({ dish: r.dishes, quantity: r.group_items.quantity, member: r.group_members })));
  return { restaurant, lines, group };
}

const totalOf = (lines: Line[]) => lines.reduce((sum, l) => sum + l.dish.price * l.quantity, 0);
/** Dishes cook in parallel, so the slowest one decides. */
const etaOf = (lines: Line[], r: Restaurant, user: User) => Math.max(...lines.map((l) => l.dish.prepMinutes)) + travelMinutes(r, user);

function cartView({ restaurant, lines }: Pick<Awaited<ReturnType<typeof readCart>>, "restaurant" | "lines">, user: User): CartView {
  const total = totalOf(lines);
  return {
    restaurant_id: restaurant?.id ?? null, restaurant_name: restaurant?.name ?? null,
    items: lines.map(({ dish, quantity, member }) => ({
      dish_id: dish.id, name: dish.name, quantity, unit_price: dish.price, line_total: dish.price * quantity, added_by: member?.name,
    })),
    total, eta_minutes: restaurant && lines.length ? etaOf(lines, restaurant, user) : null,
    notes: user.budget !== null && total > user.budget ? [`Cart is above the ₹${user.budget} budget.`] : [],
  };
}

export async function viewCart(user: User) {
  return cartView(await readCart(await getDb(), user.id), user);
}

export async function addToCart(user: User, input: z.infer<typeof addToCartInput>) {
  const db = await getDb();
  return db.transaction(async (tx) => {
    await lockCart(tx, user.id);
    const [row] = await tx.select().from(dishes).innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id))
      .where(eq(dishes.id, input.dish_id.toUpperCase()));
    if (!row) throw new AppError("NOT_FOUND", `No dish with id ${input.dish_id}.`);
    const { dishes: dish, restaurants: restaurant } = row;
    const key = and(eq(cartItems.userId, user.id), eq(cartItems.dishId, dish.id));

    if (input.quantity === 0) {
      if (input.mode === "add") throw new AppError("INVALID_INPUT", "Quantity 0 only works with mode 'set'.");
      await tx.delete(cartItems).where(key);
    } else {
      assertCanServe(restaurant, user);
      assertAllowed(dish, user);
      const before = await readCart(tx, user.id);
      const other = before.restaurant && before.restaurant.id !== restaurant.id;
      if (other && before.group) {
        throw new AppError("GROUP_OPEN", "Friends are ordering from the current restaurant. The user must stop the group order first, in the cart.");
      }
      if (other && !input.replace_cart) {
        throw new AppError("DIFFERENT_RESTAURANT", "The cart has dishes from another restaurant. Ask the user, then use replace_cart to start over.");
      }
      if (input.replace_cart) await tx.delete(cartItems).where(eq(cartItems.userId, user.id));
      const [existing] = await tx.select().from(cartItems).where(key);
      const quantity = input.mode === "add" ? (existing?.quantity ?? 0) + input.quantity : input.quantity;
      if (quantity > 50) throw new AppError("INVALID_INPUT", "At most 50 of one dish.");
      await tx.insert(cartItems).values({ userId: user.id, dishId: dish.id, quantity })
        .onConflictDoUpdate({ target: [cartItems.userId, cartItems.dishId], set: { quantity } });
    }
    const after = await readCart(tx, user.id);
    await tx.update(carts).set({ restaurantId: after.restaurant?.id ?? null, updatedAt: new Date() }).where(eq(carts.userId, user.id));
    return cartView(after, user);
  });
}

/** Everything the user is agreeing to. If any of it changes, the confirmation no longer matches. */
const hashCart = (lines: Line[], user: User) => createHash("sha256")
  .update(JSON.stringify([user.address, user.city, lines.map((l) => [l.dish.id, l.quantity, l.dish.price, l.member?.id ?? null])])).digest("hex");

/** Re-checks every rule at preview and again at order time: the profile or a restaurant may have changed since. */
function assertOrderable({ restaurant, lines }: Awaited<ReturnType<typeof readCart>>, user: User): Restaurant {
  if (!restaurant || !lines.length) throw new AppError("CART_EMPTY", "The cart is empty.");
  assertCanServe(restaurant, user);
  lines.forEach((l) => assertAllowed(l.dish, l.member ?? user));
  return restaurant;
}

function totalWarnings(total: number, user: User) {
  const warnings: string[] = [];
  if (user.budget !== null && total > user.budget) warnings.push(`Total ₹${total} is above the user's ₹${user.budget} budget.`);
  if (total > HIGH_VALUE_LIMIT) warnings.push(`Total ₹${total} is above ₹${HIGH_VALUE_LIMIT}. Ask the user a second time before ordering.`);
  return warnings;
}

export async function previewOrder(user: User, now = new Date()): Promise<PreviewView> {
  const db = await getDb();
  const cart = await readCart(db, user.id);
  assertOrderable(cart, user);
  const view = cartView(cart, user);
  const warnings = totalWarnings(view.total, user);
  const id = `cnf_${randomBytes(16).toString("hex")}`;
  const expiresAt = new Date(now.getTime() + CONFIRMATION_TTL_MS);
  await db.insert(confirmations).values({
    id, userId: user.id, cartHash: hashCart(cart.lines, user), total: view.total, createdAt: now, expiresAt,
  });
  return {
    ...view, confirmation_id: id, expires_at: expiresAt.toISOString(), delivery_address: `${user.address}, ${user.city}`,
    needs_acknowledgement: warnings.length > 0, warnings,
  };
}

export async function placeOrder(user: User, input: z.infer<typeof placeOrderInput>, now = new Date()): Promise<OrderView> {
  const db = await getDb();
  return db.transaction(async (tx) => {
    await lockCart(tx, user.id);
    const [conf] = await tx.select().from(confirmations)
      .where(and(eq(confirmations.id, input.confirmation_id), eq(confirmations.userId, user.id)));
    if (!conf) throw new AppError("INVALID_CONFIRMATION", "Unknown confirmation id. Call preview_order and ask the user to confirm.");
    if (conf.usedAt) throw new AppError("CONFIRMATION_USED", "This confirmation has already been used.");
    if (conf.expiresAt <= now) throw new AppError("CONFIRMATION_EXPIRED", "This confirmation has expired. Preview the order again.");

    const cart = await readCart(tx, user.id);
    const restaurant = assertOrderable(cart, user);
    if (hashCart(cart.lines, user) !== conf.cartHash) {
      throw new AppError("CART_CHANGED", "The cart or address changed after the preview. Preview the order again.");
    }
    const warnings = totalWarnings(conf.total, user);
    if (warnings.length && input.acknowledged_total !== conf.total) {
      throw new AppError("ACKNOWLEDGEMENT_REQUIRED", `${warnings.join(" ")} Once the user agrees to ₹${conf.total}, send acknowledged_total: ${conf.total}.`, { total: conf.total });
    }

    const [claimed] = await tx.update(confirmations).set({ usedAt: now })
      .where(and(eq(confirmations.id, conf.id), isNull(confirmations.usedAt), gt(confirmations.expiresAt, now))).returning();
    if (!claimed) throw new AppError("CONFIRMATION_USED", "This confirmation has already been used.");
    const [order] = await tx.insert(orders).values({
      id: `ord_${randomBytes(8).toString("hex")}`, userId: user.id, restaurantId: restaurant.id, confirmationId: conf.id,
      items: cart.lines.map((l) => ({ dish_id: l.dish.id, name: l.dish.name, quantity: l.quantity, unit_price: l.dish.price, added_by: l.member?.name })),
      total: conf.total, address: `${user.address}, ${user.city}`, etaMinutes: etaOf(cart.lines, restaurant, user), placedAt: now,
    }).returning();
    if (cart.group) await tx.update(groups).set({ orderId: order.id }).where(eq(groups.id, cart.group.id));
    await tx.delete(cartItems).where(eq(cartItems.userId, user.id));
    await tx.update(carts).set({ restaurantId: null, updatedAt: now }).where(eq(carts.userId, user.id));
    return orderView(order, restaurant.name, now);
  });
}

function orderView(o: Order, restaurantName: string, now: Date): OrderView {
  const status = orderStatus(o, now);
  return {
    order_id: o.id, status, restaurant_id: o.restaurantId, restaurant_name: restaurantName, items: o.items, total: o.total,
    delivery_address: o.address, eta_minutes: o.etaMinutes, placed_at: o.placedAt.toISOString(),
    history: statusHistory(o, now), can_cancel: canCancel(status),
  };
}

export async function listOrders(user: User, limit = 10, now = new Date()) {
  const db = await getDb();
  const rows = await db.select().from(orders).innerJoin(restaurants, eq(orders.restaurantId, restaurants.id))
    .where(eq(orders.userId, user.id)).orderBy(desc(orders.placedAt)).limit(limit);
  return rows.map((r) => orderView(r.orders, r.restaurants.name, now));
}

export async function trackOrder(user: User, orderId?: string, now = new Date()): Promise<OrderView> {
  if (!orderId) {
    const [latest] = await listOrders(user, 1, now);
    if (!latest) throw new AppError("NOT_FOUND", "This user has no orders yet.");
    return latest;
  }
  const db = await getDb();
  const [row] = await db.select().from(orders).innerJoin(restaurants, eq(orders.restaurantId, restaurants.id))
    .where(and(eq(orders.id, orderId), eq(orders.userId, user.id)));
  if (!row) throw new AppError("NOT_FOUND", `No order with id ${orderId}.`);
  return orderView(row.orders, row.restaurants.name, now);
}

export async function cancelOrder(user: User, orderId: string, now = new Date()): Promise<OrderView> {
  const db = await getDb();
  return db.transaction(async (tx) => {
    const [row] = await tx.select().from(orders).where(and(eq(orders.id, orderId), eq(orders.userId, user.id))).for("update");
    if (!row) throw new AppError("NOT_FOUND", `No order with id ${orderId}.`);
    const status = orderStatus(row, now);
    if (!canCancel(status)) throw new AppError("CANNOT_CANCEL", `The order is ${status} and can no longer be cancelled.`);
    const [updated] = await tx.update(orders).set({ cancelledAt: now }).where(eq(orders.id, row.id)).returning();
    const [r] = await tx.select().from(restaurants).where(eq(restaurants.id, row.restaurantId));
    return orderView(updated, r.name, now);
  });
}
