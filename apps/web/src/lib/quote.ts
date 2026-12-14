import type { components } from "./api/schema";

export type Dish = components["schemas"]["Dish"];
export type MenuPackage = components["schemas"]["MenuPackage"];
export type Menu = components["schemas"]["Menu"];
export type Selection = components["schemas"]["Selection"];
export type Quote = components["schemas"]["Quote"];

/**
 * Adambaşı və yekun məbləği qəpiklə hesablayır.
 * Server `POST /quotes` ilə eyni formula istifadə olunur.
 */
export function calculateLocalQuote(menu: Menu, selection: Selection): Quote | null {
  const pkg = menu.packages.find((p) => p.id === selection.packageId);
  if (!pkg || !Number.isInteger(selection.guests) || selection.guests < 1) {
    return null;
  }

  const allDishes = new Map<string, Dish>();
  for (const d of pkg.dishes) allDishes.set(d.id, d);
  for (const d of menu.extras) allDishes.set(d.id, d);

  let perPerson = pkg.pricePerPerson;

  // Apply dish swaps: delta = addDish.pricePerPerson - removeDish.pricePerPerson
  for (const swap of selection.swaps) {
    const removed = pkg.dishes.find((d) => d.id === swap.removeDishId);
    const added = allDishes.get(swap.addDishId);
    if (!removed || !added || !added.available) continue;
    perPerson += added.pricePerPerson - removed.pricePerPerson;
  }

  // Apply extra dishes (deduplicated)
  const uniqueExtras = new Set(selection.extraDishIds);
  for (const extraId of uniqueExtras) {
    const extra = menu.extras.find((d) => d.id === extraId && d.available);
    if (extra) {
      perPerson += extra.pricePerPerson;
    }
  }

  perPerson = Math.max(0, perPerson);
  const total = perPerson * selection.guests;
  const deposit = Math.round(total * 0.2);

  return {
    perPerson,
    total,
    deposit,
    currency: "AZN",
  };
}
