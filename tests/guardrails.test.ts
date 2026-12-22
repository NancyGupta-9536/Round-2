import { describe, expect, it } from "vitest";
import { checkDish, normalizeAllergens, safeDescription } from "@/lib/guardrails";
import { orderStatus, statusHistory } from "@/lib/simulator";
import dishData from "../data/dishes.json";
import restaurantData from "../data/restaurants.json";

const dish = (over = {}) => ({ name: "Idli", vegType: "veg" as const, jainFriendly: true, allergens: [] as string[], ...over });

describe("allergens", () => {
  it.each([
    [["Peanuts"], ["peanut"]], [["tree nuts"], ["tree_nut"]], [["milk"], ["dairy"]], [["Eggs"], ["egg"]],
    [["nuts"], ["peanut", "tree_nut"]], [["prawns"], ["shellfish"]], [["none", " "], []], [["sesame"], ["sesame"]],
  ])("normalizes %j", (input, expected) => expect(normalizeAllergens(input)).toEqual(expected));

  it("blocks tagged allergens and untagged ones found in the name", () => {
    expect(checkDish(dish({ allergens: ["dairy"] }), { diet: "nonveg", allergens: ["dairy"] })[0].code).toBe("ALLERGEN_BLOCKED");
    expect(checkDish(dish({ name: "Fish Fry" }), { diet: "nonveg", allergens: ["fish"] })[0].code).toBe("ALLERGEN_BLOCKED");
    expect(checkDish(dish(), { diet: "nonveg", allergens: ["dairy"] })).toEqual([]);
  });
});

describe("diet", () => {
  it("holds for every dish in the dataset", () => {
    for (const d of dishData) {
      const facts = { name: d.name, vegType: d.veg_type as "veg", jainFriendly: d.jain_friendly, allergens: d.allergens as string[] };
      const ok = (diet: "veg" | "jain" | "eggetarian" | "nonveg") => checkDish(facts, { diet, allergens: [] }).length === 0;
      expect(ok("nonveg")).toBe(true);
      expect(ok("eggetarian")).toBe(d.veg_type !== "nonveg");
      expect(ok("veg")).toBe(d.veg_type === "veg");
      expect(ok("jain")).toBe(d.veg_type === "veg" && d.jain_friendly);
    }
  });
});

it("never forwards partner-written description text", () => {
  for (const r of restaurantData) expect(safeDescription(r)).toBe(`${r.cuisine} restaurant in ${r.city}.`);
});

describe("simulator", () => {
  const placedAt = new Date("2026-12-22T10:00:00Z");
  const at = (s: number) => new Date(placedAt.getTime() + s * 1000);
  it("walks the lifecycle in order", () => {
    expect([0, 20, 60, 180, 300, 9999].map((s) => orderStatus({ placedAt, cancelledAt: null }, at(s))))
      .toEqual(["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED", "DELIVERED"]);
  });
  it("stops at cancellation", () => {
    const order = { placedAt, cancelledAt: at(30) };
    expect(orderStatus(order, at(999))).toBe("CANCELLED");
    expect(statusHistory(order, at(999)).map((h) => h.status)).toEqual(["PLACED", "ACCEPTED", "CANCELLED"]);
  });
});
