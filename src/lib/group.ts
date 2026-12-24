import { randomBytes } from "node:crypto";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import {
  carts, dishes, groupItems, groupMembers, groups, orders, restaurants, users,
  type Group, type GroupMember, type User,
} from "@/db/schema";
import { activeGroup, assertAllowed, assertCanServe, lockCart, readCart, type Tx } from "./commerce";
import { AppError } from "./errors";
import { DIETS, checkDish, normalizeAllergens } from "./guardrails";
import { orderStatus } from "./simulator";

const GROUP_TTL_MS = 3 * 60 * 60_000;
const MAX_MEMBERS = 15;

export const joinInput = z.object({
  // Genie reads this name, so it is kept too short and plain to carry instructions.
  name: z.string().trim().regex(/^\p{L}[\p{L}\p{M}]*(?: \p{L}[\p{L}\p{M}]*)?$/u, "Use one or two words, letters only").max(20),
  diet: z.enum(DIETS),
  allergens: z.array(z.string().max(40)).max(20).default([]),
});
export const groupItemInput = z.object({ dish_id: z.string().max(20), quantity: z.number().int().min(0).max(10) });

/** Opens the user's cart to friends, or returns the group that is already open. */
export async function startGroup(user: User) {
  const db = await getDb();
  return db.transaction(async (tx) => {
    await lockCart(tx, user.id);
    const cart = await readCart(tx, user.id);
    if (cart.group) return { group_id: cart.group.id };
    if (!cart.restaurant) throw new AppError("CART_EMPTY", "Add a dish first, so your friends know the restaurant.");
    assertCanServe(cart.restaurant, user);
    const [group] = await tx.insert(groups).values({
      id: `grp_${randomBytes(16).toString("hex")}`, hostId: user.id, restaurantId: cart.restaurant.id,
      expiresAt: new Date(Date.now() + GROUP_TTL_MS),
    }).returning();
    return { group_id: group.id };
  });
}

export async function hostGroup(user: User) {
  const group = await activeGroup(await getDb(), user.id);
  return { group_id: group?.id ?? null };
}

/** Closes the link and drops the friends' dishes from the cart. */
export async function stopGroup(user: User) {
  const db = await getDb();
  await db.transaction(async (tx) => {
    await lockCart(tx, user.id);
    const group = await activeGroup(tx, user.id);
    if (!group) return;
    await tx.update(groups).set({ closedAt: new Date() }).where(eq(groups.id, group.id));
    const { restaurant } = await readCart(tx, user.id);
    await tx.update(carts).set({ restaurantId: restaurant?.id ?? null }).where(eq(carts.userId, user.id));
  });
  return { group_id: null };
}

async function findGroup(id: string) {
  const db = await getDb();
  const [group] = await db.select().from(groups).where(eq(groups.id, id));
  if (!group) throw new AppError("NOT_FOUND", "This group order does not exist. Check the link.");
  return group;
}

const isOpen = (g: Group) => !g.closedAt && !g.orderId && g.expiresAt > new Date();

/** Takes the host's cart lock, so nobody can add a dish while the host's order is being placed. */
async function withOpenGroup<T>(id: string, work: (tx: Tx, group: Group) => Promise<T>) {
  const { hostId } = await findGroup(id);
  const db = await getDb();
  return db.transaction(async (tx) => {
    await lockCart(tx, hostId);
    const [group] = await tx.select().from(groups).where(eq(groups.id, id));
    if (!isOpen(group)) throw new AppError("GROUP_CLOSED", "This group order is closed.");
    return work(tx, group);
  });
}

export const joinGroup = (id: string, input: z.infer<typeof joinInput>) => withOpenGroup(id, async (tx) => {
  const members = await tx.select({ id: groupMembers.id }).from(groupMembers).where(eq(groupMembers.groupId, id));
  if (members.length >= MAX_MEMBERS) throw new AppError("GROUP_FULL", `A group order can have ${MAX_MEMBERS} friends at most.`);
  const [member] = await tx.insert(groupMembers).values({
    id: `mem_${randomBytes(16).toString("hex")}`, groupId: id, name: input.name, diet: input.diet, allergens: normalizeAllergens(input.allergens),
  }).returning();
  return { member_id: member.id };
});

async function findMember(db: Tx | Awaited<ReturnType<typeof getDb>>, groupId: string, memberId: string | null): Promise<GroupMember | undefined> {
  if (!memberId) return undefined;
  const [member] = await db.select().from(groupMembers).where(and(eq(groupMembers.id, memberId), eq(groupMembers.groupId, groupId)));
  return member;
}

export async function setGroupItem(id: string, memberId: string | null, input: z.infer<typeof groupItemInput>) {
  await withOpenGroup(id, async (tx, group) => {
    const member = await findMember(tx, id, memberId);
    if (!member) throw new AppError("UNAUTHORIZED", "Join the group order first.");
    const [row] = await tx.select().from(dishes).innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id))
      .where(and(eq(dishes.id, input.dish_id.toUpperCase()), eq(dishes.restaurantId, group.restaurantId)));
    if (!row) throw new AppError("NOT_FOUND", "This restaurant does not have that dish.");
    if (input.quantity === 0) {
      await tx.delete(groupItems).where(and(eq(groupItems.memberId, member.id), eq(groupItems.dishId, row.dishes.id)));
      return;
    }
    const [host] = await tx.select().from(users).where(eq(users.id, group.hostId));
    assertCanServe(row.restaurants, host);
    assertAllowed(row.dishes, member);
    await tx.insert(groupItems).values({ memberId: member.id, dishId: row.dishes.id, quantity: input.quantity })
      .onConflictDoUpdate({ target: [groupItems.memberId, groupItems.dishId], set: { quantity: input.quantity } });
  });
  return groupView(id, memberId);
}

/** What a friend sees. It never includes the host's email, address or budget, or anyone's diet and allergens. */
export async function groupView(id: string, memberId: string | null) {
  const group = await findGroup(id);
  const db = await getDb();
  const open = isOpen(group);
  const [member, [restaurant], [order]] = await Promise.all([
    findMember(db, id, memberId),
    db.select().from(restaurants).where(eq(restaurants.id, group.restaurantId)),
    group.orderId ? db.select().from(orders).where(eq(orders.id, group.orderId)) : [],
  ]);
  const lines = open ? (await readCart(db, group.hostId)).lines : [];
  const items = order
    ? order.items.map((i) => ({ dish_id: i.dish_id, name: i.name, quantity: i.quantity, line_total: i.unit_price * i.quantity, by: i.added_by ?? "Host", mine: false }))
    : lines.map((l) => ({
        dish_id: l.dish.id, name: l.dish.name, quantity: l.quantity, line_total: l.dish.price * l.quantity,
        by: l.member?.name ?? "Host", mine: Boolean(member) && l.member?.id === member?.id,
      }));
  const menu = open && member
    ? (await db.select().from(dishes).where(eq(dishes.restaurantId, group.restaurantId)).orderBy(asc(dishes.name), asc(dishes.price))).map((d) => ({
        dish_id: d.id, name: d.name, price: d.price, veg_type: d.vegType, blocked: checkDish(d, member).map((v) => v.reason).join("; ") || null,
      }))
    : [];
  return {
    restaurant_name: restaurant.name, cuisine: restaurant.cuisine, city: restaurant.city,
    state: order ? "ordered" as const : open ? "open" as const : "closed" as const,
    order_status: order ? orderStatus(order, new Date()) : null,
    me: member?.name ?? null, items, total: items.reduce((sum, i) => sum + i.line_total, 0), menu,
  };
}

export type GroupView = Awaited<ReturnType<typeof groupView>>;
