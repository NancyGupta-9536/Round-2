import type { Profile } from "@/lib/client";
import { CITY_NAMES } from "@/lib/geo";

const DIETS = { veg: "Vegetarian", jain: "Jain", eggetarian: "Vegetarian + egg", nonveg: "Non-vegetarian" };
const ALLERGENS = { dairy: "Dairy", gluten: "Gluten", soy: "Soy", peanut: "Peanut", tree_nut: "Tree nuts", egg: "Egg", shellfish: "Shellfish" };

export function DietField({ value }: { value?: Profile }) {
  return (
    <label className="block text-sm font-medium">Diet
      <select name="diet" className="field mt-1" defaultValue={value?.diet ?? "veg"}>
        {Object.entries(DIETS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
    </label>
  );
}

export function AllergyField({ value }: { value?: Profile }) {
  return (
    <fieldset className="text-sm font-medium">
      <legend>Allergies</legend>
      <div className="mt-1 flex flex-wrap gap-2">
        {Object.entries(ALLERGENS).map(([k, v]) => (
          <label key={k} className="cursor-pointer rounded-full border border-line bg-white px-3.5 py-1.5 font-medium transition-colors has-checked:border-chilli has-checked:bg-chilli-soft has-checked:text-chilli has-focus-visible:ring-2 has-focus-visible:ring-leaf">
            <input type="checkbox" name="allergens" value={k} defaultChecked={value?.allergens.includes(k)} className="sr-only" />{v}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Uncontrolled on purpose: the parent form reads everything once, through readProfile. */
export function ProfileFields({ value }: { value?: Profile }) {
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <DietField value={value} />
        <label className="block text-sm font-medium">City
          <select name="city" className="field mt-1" defaultValue={value?.city ?? "Bengaluru"}>
            {CITY_NAMES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
      </div>
      <AllergyField value={value} />
      <label className="block text-sm font-medium">Delivery address
        <input name="address" required minLength={3} maxLength={200} className="field mt-1" defaultValue={value?.address} autoComplete="street-address" />
      </label>
      <label className="block text-sm font-medium">Budget per order in ₹ (optional)
        <input name="budget" type="number" min={1} max={100000} className="field mt-1" defaultValue={value?.budget ?? ""} />
      </label>
    </>
  );
}

export function readProfile(form: FormData, previous?: Profile) {
  // Keep allergens the checkboxes do not cover, for example "fish".
  const extra = previous?.allergens.filter((a) => !(a in ALLERGENS)) ?? [];
  return {
    diet: form.get("diet"), city: form.get("city"), address: form.get("address"),
    allergens: [...form.getAll("allergens"), ...extra], budget: form.get("budget") ? Number(form.get("budget")) : null,
  };
}
