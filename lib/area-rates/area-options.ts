import { normalizeAreaDisplay, normalizeAreaKey } from "./area-rate-contract";

/**
 * ─── Delivery-area dropdown options ───────────────────────────────────────────
 *
 * ONE builder for the "Delivery area" picker on BOTH order-create forms (admin
 * and vendor), so the two can never offer different sets for the same branch.
 *
 * Two sources, deliberately merged rather than one replacing the other:
 *
 *   • the CATALOGUE — the real `areas` rows under the ORDER's branch zone. This
 *     is the list the admin curates (seeded by the 3-column CSV import) and the
 *     reason the typo class of mispricing disappears.
 *   • the resolved RATE CARD for that branch — where the prices come from, and
 *     the only source before the catalogue existed.
 *
 * Card rows that have no catalogue match are kept and appended, never dropped:
 * a pre-stage-2b card resolves by `areaKey` alone, and silently hiding those
 * areas would make an order that priced correctly yesterday fall through to the
 * flat fare today. An empty catalogue therefore degrades to exactly the old
 * behaviour — the card's own names, in the card's own order.
 *
 * A catalogue area with no card row is still offered, with `price: null`. It is
 * a real place the customer can be in; it just falls through to the pricing
 * package or the flat fare, which is what the server will do anyway.
 */

export type AreaOption = {
  /** Normalized key — stable React key, and how a card row is matched. */
  key: string;
  /** Display form. This is the value that travels as `customerArea`. */
  area: string;
  /** Card price for this area on the selected branch, or null when uncovered. */
  price: number | null;
  /** Catalogue area id, when the option came from (or matched) a real area row. */
  areaId: string | null;
  /** True when the area exists in the branch zone's catalogue. */
  inCatalogue: boolean;
};

type CatalogueArea = { id: string; name: string; areaKey?: string; isActive?: boolean };
type RateRow = { area: string; price: number };

export function buildAreaOptions(
  catalogue: readonly CatalogueArea[] | undefined,
  rates: readonly RateRow[] | undefined
): AreaOption[] {
  const priceByKey = new Map<string, number>();
  for (const rate of rates ?? []) {
    priceByKey.set(normalizeAreaKey(rate.area), rate.price);
  }

  const options: AreaOption[] = [];
  const seen = new Set<string>();

  for (const area of catalogue ?? []) {
    if (area.isActive === false) continue;
    const display = normalizeAreaDisplay(area.name);
    if (!display) continue;
    const key = area.areaKey ? normalizeAreaKey(area.areaKey) : normalizeAreaKey(display);
    if (seen.has(key)) continue;
    seen.add(key);
    options.push({
      key,
      area: display,
      price: priceByKey.has(key) ? (priceByKey.get(key) as number) : null,
      areaId: area.id,
      inCatalogue: true,
    });
  }

  for (const rate of rates ?? []) {
    const display = normalizeAreaDisplay(rate.area);
    if (!display) continue;
    const key = normalizeAreaKey(display);
    if (seen.has(key)) continue;
    seen.add(key);
    options.push({ key, area: display, price: rate.price, areaId: null, inCatalogue: false });
  }

  return options;
}

/** The option a chosen `customerArea` string refers to, matched the same way the server will. */
export function findAreaOption(
  options: readonly AreaOption[],
  customerArea: string | null | undefined
): AreaOption | undefined {
  if (!customerArea) return undefined;
  const key = normalizeAreaKey(customerArea);
  if (!key) return undefined;
  return options.find((option) => option.key === key);
}
