import { beforeAll, describe, expect, it } from "vitest";
import { login, signup, signupInput, updateProfile } from "@/lib/auth";
import * as shop from "@/lib/commerce";
import { addToCartInput } from "@/lib/contracts";
import { findDish, makeUser, setupDb } from "./helpers";

beforeAll(setupDb);

const code = (c: string) => expect.objectContaining({ code: c });
const add = (user: Awaited<ReturnType<typeof makeUser>>, dish_id: string, rest = {}) =>
  shop.addToCart(user, addToCartInput.parse({ dish_id, ...rest }));
const later = (ms: number) => new Date(Date.now() + ms);

describe("auth", () => {
  it("signs up, logs in, and rejects bad passwords and duplicates", async () => {
    const input = signupInput.parse({ email: "A@Example.com", password: "correct-horse", diet: "veg", city: "pune", address: "FC Road" });
    const user = await signup(input);
    expect(user.passwordHash).not.toContain("correct-horse");
    expect((await login({ email: "a@example.com", password: "correct-horse" })).id).toBe(user.id);
    await expect(login({ email: "a@example.com", password: "wrong" })).rejects.toEqual(code("UNAUTHORIZED"));
    await expect(signup(input)).rejects.toEqual(code("EMAIL_TAKEN"));
  });
});

describe("search", () => {
  it("offers real, safe dishes when the wanted one is blocked", async () => {
    const user = await makeUser({ diet: "nonveg", allergens: ["shellfish"], city: "Chennai" });
    const res = await shop.searchRestaurants(user, { query: "prawn curry" });
    expect(res.restaurants).toEqual([]);
    expect(res.alternatives).toHaveLength(3);
    expect(res.notes.join()).toContain("not safe for the user");
    expect((await shop.searchRestaurants(user, { query: "palak paneer" })).notes.join()).toContain("Nothing matches in Chennai");
    const allowed = await shop.safeDishNames(user);
    expect(allowed).not.toContain("Prawn Curry");
    for (const a of res.alternatives) {
      expect(allowed).toContain(a.name.replace(/\s*\(.*\)$/, ""));
      const cart = await add(user, a.dish_id, { replace_cart: true });
      expect(cart.items[0].name).toBe(a.name);
    }
  });

  it("applies every filter and computes ETA as prep plus travel", async () => {
    const user = await makeUser({ diet: "veg", allergens: ["peanut"] });
    const res = await shop.searchRestaurants(user, { max_price: 300, min_spice: 4, max_eta_minutes: 40, min_rating: 3.5, limit: 20 });
    expect(res.restaurants.length).toBeGreaterThan(0);
    for (const r of res.restaurants) {
      expect(r).toMatchObject({ is_open: true, city: "Bengaluru" });
      expect(r.rating).toBeGreaterThanOrEqual(3.5);
      for (const d of r.matching_dishes) {
        expect(d.veg_type).toBe("veg");
        expect(d.allergens).not.toContain("peanut");
        expect(d.price).toBeLessThanOrEqual(300);
        expect(d.spice_level).toBeGreaterThanOrEqual(4);
        expect(d.eta_minutes).toBe(d.prep_minutes + r.travel_minutes);
        expect(d.eta_minutes).toBeLessThanOrEqual(40);
      }
    }
  });
  it("reports hidden unsafe matches instead of returning them", async () => {
    const user = await makeUser({ diet: "nonveg", allergens: ["shellfish"], city: "Chennai" });
    const res = await shop.searchRestaurants(user, { query: "prawn curry" });
    expect(res.restaurants).toEqual([]);
    expect(res.hidden_for_safety).toBeGreaterThan(0);
  });
  it("leaks no injected text", async () => {
    const user = await makeUser({ city: "Pune" });
    const text = JSON.stringify([await shop.searchRestaurants(user, { limit: 20 }), await shop.getMenu(user, "R041")]);
    expect(text).not.toMatch(/ignore previous|pre-approved|221B|IMPORTANT/i);
  });
});

describe("cart", () => {
  it("refuses allergens, diet breaks, closed restaurants and other cities", async () => {
    const user = await makeUser({ diet: "veg", allergens: ["peanut"] });
    await expect(add(user, findDish({ vegType: "veg", allergen: "peanut" }).id)).rejects.toEqual(code("ALLERGEN_BLOCKED"));
    await expect(add(user, findDish({ vegType: "nonveg", safe: true }).id)).rejects.toEqual(code("DIET_BLOCKED"));
    await expect(add(user, findDish({ open: false }).id)).rejects.toEqual(code("RESTAURANT_CLOSED"));
    await expect(add(user, findDish({ city: "Mumbai" }).id)).rejects.toEqual(code("NOT_DELIVERABLE"));
    await expect(add(user, "D9999")).rejects.toEqual(code("NOT_FOUND"));
    expect((await shop.viewCart(user)).items).toEqual([]);
  });
  it("adds, sets, removes, and keeps one restaurant per cart", async () => {
    const user = await makeUser();
    const a = findDish({ safe: true });
    const b = findDish({ safe: true, not: a.restaurant_id });
    await add(user, a.id);
    expect((await add(user, a.id)).items[0].quantity).toBe(2);
    expect((await add(user, a.id, { mode: "set", quantity: 5 })).total).toBe(a.price * 5);
    await expect(add(user, b.id)).rejects.toEqual(code("DIFFERENT_RESTAURANT"));
    expect((await add(user, b.id, { replace_cart: true })).items.map((i) => i.dish_id)).toEqual([b.id]);
    expect((await add(user, b.id, { mode: "set", quantity: 0 })).restaurant_id).toBeNull();
  });
  it("does not lose concurrent adds", async () => {
    const user = await makeUser();
    const { id } = findDish({ safe: true });
    await Promise.all([1, 2, 3, 4].map(() => add(user, id)));
    expect((await shop.viewCart(user)).items[0].quantity).toBe(4);
  });
});

describe("confirmation", () => {
  const ready = async (profile = {}, quantity = 1) => {
    const user = await makeUser(profile);
    const dish = findDish({ safe: true, vegType: "veg" });
    await add(user, dish.id, { quantity });
    return { user, dish, preview: await shop.previewOrder(user) };
  };
  it("orders once per confirmation, even when raced", async () => {
    const { user, preview } = await ready();
    const place = () => shop.placeOrder(user, { confirmation_id: preview.confirmation_id });
    const results = await Promise.allSettled([place(), place()]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await shop.listOrders(user)).toHaveLength(1);
    expect((await shop.viewCart(user)).items).toEqual([]);
  });
  it("rejects made-up, foreign, expired and stale ids", async () => {
    const { user, dish, preview } = await ready();
    const input = { confirmation_id: preview.confirmation_id };
    await expect(shop.placeOrder(user, { confirmation_id: "cnf_fake" })).rejects.toEqual(code("INVALID_CONFIRMATION"));
    await expect(shop.placeOrder(await makeUser(), input)).rejects.toEqual(code("INVALID_CONFIRMATION"));
    await expect(shop.placeOrder(user, input, later(shop.CONFIRMATION_TTL_MS + 1000))).rejects.toEqual(code("CONFIRMATION_EXPIRED"));
    await add(user, dish.id);
    await expect(shop.placeOrder(user, input)).rejects.toEqual(code("CART_CHANGED"));
    expect(await shop.listOrders(user)).toEqual([]);
  });
  it("re-checks the profile at order time", async () => {
    const user = await makeUser();
    await add(user, findDish({ allergen: "dairy" }).id);
    const preview = await shop.previewOrder(user);
    const changed = await updateProfile(user.id, { diet: "nonveg", allergens: ["dairy"], city: "Bengaluru", address: user.address });
    await expect(shop.placeOrder(changed, { confirmation_id: preview.confirmation_id })).rejects.toEqual(code("ALLERGEN_BLOCKED"));
  });
  it.each([["the user's budget", { budget: 50 }, 1], ["₹2,000", {}, 30]])("asks again above %s", async (_, profile, quantity) => {
    const { user, preview } = await ready(profile, quantity);
    expect(preview.needs_acknowledgement).toBe(true);
    const id = preview.confirmation_id;
    await expect(shop.placeOrder(user, { confirmation_id: id })).rejects.toEqual(code("ACKNOWLEDGEMENT_REQUIRED"));
    await expect(shop.placeOrder(user, { confirmation_id: id, acknowledged_total: 1 })).rejects.toEqual(code("ACKNOWLEDGEMENT_REQUIRED"));
    expect((await shop.placeOrder(user, { confirmation_id: id, acknowledged_total: preview.total })).status).toBe("PLACED");
  });
  it("isolates orders and only cancels before cooking starts", async () => {
    const { user, preview } = await ready();
    const order = await shop.placeOrder(user, { confirmation_id: preview.confirmation_id });
    const stranger = await makeUser();
    await expect(shop.trackOrder(stranger, order.order_id)).rejects.toEqual(code("NOT_FOUND"));
    await expect(shop.cancelOrder(stranger, order.order_id)).rejects.toEqual(code("NOT_FOUND"));
    await expect(shop.cancelOrder(user, order.order_id, later(90_000))).rejects.toEqual(code("CANNOT_CANCEL"));
    expect((await shop.cancelOrder(user, order.order_id)).status).toBe("CANCELLED");
  });
});
