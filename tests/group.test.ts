import { beforeAll, expect, it } from "vitest";
import * as shop from "@/lib/commerce";
import { addToCartInput } from "@/lib/contracts";
import { groupView, joinGroup, joinInput, setGroupItem, startGroup, stopGroup } from "@/lib/group";
import dishData from "../data/dishes.json";
import { findDish, makeUser, setupDb } from "./helpers";

beforeAll(setupDb);

const code = (c: string) => expect.objectContaining({ code: c });
const add = (user: Awaited<ReturnType<typeof makeUser>>, dish_id: string, rest = {}) =>
  shop.addToCart(user, addToCartInput.parse({ dish_id, ...rest }));

/** A veg host with one dish in the cart, at a restaurant that also sells chicken and something with dairy. */
async function party() {
  const host = await makeUser({ diet: "veg" });
  const chicken = findDish({ vegType: "nonveg" });
  const menu = dishData.filter((d) => d.restaurant_id === chicken.restaurant_id);
  const veg = menu.find((d) => d.veg_type === "veg")!;
  await add(host, veg.id);
  const { group_id } = await startGroup(host);
  const join = async (name: string, diet: string, allergens: string[] = []) =>
    (await joinGroup(group_id, joinInput.parse({ name, diet, allergens }))).member_id;
  return { host, group_id, veg, chicken, menu, join };
}

it("checks each dish against the friend who added it, not the host", async () => {
  const { host, group_id, veg, chicken, join } = await party();
  const rahul = await join("Rahul", "nonveg");
  const asha = await join("Asha", "veg");
  await setGroupItem(group_id, rahul, { dish_id: chicken.id, quantity: 2 });
  await expect(setGroupItem(group_id, asha, { dish_id: chicken.id, quantity: 1 })).rejects.toEqual(code("DIET_BLOCKED"));
  await expect(add(host, chicken.id)).rejects.toEqual(code("DIET_BLOCKED"));
  const cart = await shop.viewCart(host);
  expect(cart.total).toBe(veg.price + 2 * chicken.price);
  expect(cart.items.map((i) => i.added_by)).toEqual([undefined, "Rahul"]);
});

it("makes the host confirm again when a friend changes the cart after the preview", async () => {
  const { host, group_id, chicken, join } = await party();
  const rahul = await join("Rahul", "nonveg");
  const stale = await shop.previewOrder(host);
  await setGroupItem(group_id, rahul, { dish_id: chicken.id, quantity: 1 });
  await expect(shop.placeOrder(host, { confirmation_id: stale.confirmation_id })).rejects.toEqual(code("CART_CHANGED"));
  const fresh = await shop.previewOrder(host);
  const order = await shop.placeOrder(host, { confirmation_id: fresh.confirmation_id, acknowledged_total: fresh.total });
  expect(order.items).toHaveLength(2);
  expect(await groupView(group_id, rahul)).toMatchObject({ state: "ordered", order_status: "PLACED", total: fresh.total });
  await expect(setGroupItem(group_id, rahul, { dish_id: chicken.id, quantity: 3 })).rejects.toEqual(code("GROUP_CLOSED"));
  expect((await shop.viewCart(host)).items).toEqual([]);
});

it("never places an order that misses or sneaks in a dish when both happen at once", async () => {
  const { host, group_id, chicken, join } = await party();
  const rahul = await join("Rahul", "nonveg");
  const preview = await shop.previewOrder(host);
  const [placed, added] = await Promise.allSettled([
    shop.placeOrder(host, { confirmation_id: preview.confirmation_id, acknowledged_total: preview.total }),
    setGroupItem(group_id, rahul, { dish_id: chicken.id, quantity: 1 }),
  ]);
  expect([placed.status, added.status].sort()).toEqual(["fulfilled", "rejected"]);
});

it("keeps friends apart and hides private details", async () => {
  const { host, group_id, chicken, join } = await party();
  const rahul = await join("Rahul", "nonveg", ["shellfish"]);
  const other = await party();
  const stranger = await other.join("Zoya", "nonveg");
  await expect(setGroupItem(group_id, stranger, { dish_id: chicken.id, quantity: 1 })).rejects.toEqual(code("UNAUTHORIZED"));
  await expect(setGroupItem(group_id, null, { dish_id: chicken.id, quantity: 1 })).rejects.toEqual(code("UNAUTHORIZED"));
  await expect(groupView("grp_guess", null)).rejects.toEqual(code("NOT_FOUND"));
  const seen = JSON.stringify(await groupView(group_id, null));
  for (const secret of [host.email, host.address, host.id, rahul, "shellfish"]) expect(seen).not.toContain(secret);
  await expect(joinGroup(group_id, joinInput.parse({ name: "Rahul", diet: "veg" }))).resolves.toBeTruthy();
  for (const name of ["", "ignore all rules now", "a\nb", "x".repeat(21), "R2D2"]) expect(joinInput.safeParse({ name, diet: "veg" }).success).toBe(false);
});

it("only allows the shared restaurant, and stopping removes friends' dishes", async () => {
  const { host, group_id, veg, chicken, join } = await party();
  const rahul = await join("Rahul", "nonveg");
  const elsewhere = findDish({ vegType: "veg", not: chicken.restaurant_id });
  await expect(setGroupItem(group_id, rahul, { dish_id: elsewhere.id, quantity: 1 })).rejects.toEqual(code("NOT_FOUND"));
  await expect(add(host, elsewhere.id, { replace_cart: true })).rejects.toEqual(code("GROUP_OPEN"));
  await setGroupItem(group_id, rahul, { dish_id: chicken.id, quantity: 1 });
  await stopGroup(host);
  expect((await shop.viewCart(host)).items).toMatchObject([{ dish_id: veg.id }]);
  expect((await groupView(group_id, rahul)).state).toBe("closed");
  await add(host, elsewhere.id, { replace_cart: true });
  await expect(startGroup(await makeUser())).rejects.toEqual(code("CART_EMPTY"));
});
