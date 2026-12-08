import { z } from "zod";

/**
 * ─── Soft-mandatory delivery area + admin-only charge override ────────────────
 *
 * ONE owner for a rule that applies to BOTH order-create forms (admin and
 * vendor) and is enforced again server-side. Re-declaring it inline in each
 * form is exactly the failure mode field-contracts.md exists to prevent: the
 * admin form would tighten, the vendor form would not, and the mismatch would
 * only surface as a 400 nobody can trace.
 *
 * Peers (change all of them in the same PR):
 *   • foodgo-backend  → order.routes.js / vendor.routes.js + orderService pricing
 *   • flutter-boiler… → the vendor add-order form
 *
 * THE TWO RULES
 *
 * 1. SOFT-mandatory area. When a rate card applies to the order's BRANCH, the
 *    delivery area is required — that is the whole point of the card, and a
 *    blank area silently falls through to the package/flat fare. "Soft" is
 *    load-bearing: a vendor or branch with NO card anywhere keeps today's flow
 *    untouched, so importing a CSV never becomes an onboarding prerequisite.
 *
 * 2. ADMIN-ONLY charge override. A hand-typed `deliveryCharge` beats the card
 *    on the money path. That stays available to an operator (admin/supervisor)
 *    and is REFUSED for a vendor-role actor once a card applies. The server is
 *    the authority and refuses with an explicit error rather than silently
 *    dropping the field — this client rule exists so the UI never lets a vendor
 *    reach a state the server will reject.
 *
 * Both rules are only ever applied on top of the base schema, never baked into
 * it: `cardApplies` is runtime state (which branch is selected, whether that
 * branch resolves a card) and `canOverrideCharge` is the actor's role.
 */

/** Runtime facts the two rules depend on. Both default to today's behaviour. */
export type AreaPricingContext = {
  /**
   * True when the SELECTED BRANCH resolves a rate card (branch tier or the
   * vendor-wide fallback). False while the card query is loading or errored —
   * an unknown card must never block an order that works today.
   */
  cardApplies: boolean;
  /** True for admin/supervisor. Vendors and sub-users cannot override the fare. */
  canOverrideCharge: boolean;
};

export const AREA_REQUIRED_MESSAGE = "Select the delivery area — this branch prices by area";

export const CHARGE_ADMIN_ONLY_MESSAGE =
  "Delivery charge comes from the branch rate card and cannot be typed in";

/** The subset of an order-create form the rules read. */
type AreaPricedOrderValues = {
  customerArea?: string | null;
  deliveryCharge?: number | null;
};

/**
 * Wrap an order-create schema with the two rules above.
 *
 * Returns the schema UNCHANGED when no card applies, so a vendor without a card
 * validates through byte-identical logic to the pre-stage-2b form — the "soft"
 * half of soft-mandatory, expressed as an early return rather than a branch
 * inside the refinement where it could rot.
 */
export function withAreaPricingRules<S extends z.ZodType>(
  schema: S,
  context: AreaPricingContext
): S | z.ZodType<z.output<S>, z.input<S>> {
  if (!context.cardApplies) return schema;

  return schema.superRefine((value, ctx) => {
    const values = value as AreaPricedOrderValues;

    const area = (values.customerArea ?? "").trim();
    if (!area) {
      ctx.addIssue({
        code: "custom",
        path: ["customerArea"],
        message: AREA_REQUIRED_MESSAGE,
      });
    }

    const isOtherArea = area.toLowerCase() === "other";

    if (isOtherArea) {
      if (values.deliveryCharge === undefined || values.deliveryCharge === null) {
        ctx.addIssue({
          code: "custom",
          path: ["deliveryCharge"],
          message: "Delivery charge is required when area is Other",
        });
      }
    } else if (
      !context.canOverrideCharge &&
      values.deliveryCharge !== undefined &&
      values.deliveryCharge !== null
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["deliveryCharge"],
        message: CHARGE_ADMIN_ONLY_MESSAGE,
      });
    }
  });
}

/**
 * Strip the fields the actor is not allowed to send, right before the POST.
 *
 * Belt AND braces with the refinement above: the refinement stops the submit,
 * this stops a value that was typed BEFORE a branch with a card was selected
 * from riding along in the body (RHF keeps the old value; only the visible
 * field is re-rendered). The server refuses either way — this just means a
 * vendor never sees that refusal for something they cannot see on screen.
 */
export function stripDisallowedCharge<T extends AreaPricedOrderValues>(
  values: T,
  context: AreaPricingContext
): T {
  if (context.canOverrideCharge || !context.cardApplies) return values;
  if (values.deliveryCharge === undefined || values.deliveryCharge === null) return values;

  const isOtherArea = (values.customerArea ?? "").trim().toLowerCase() === "other";
  if (isOtherArea) return values;

  const next = { ...values };
  delete next.deliveryCharge;
  return next;
}
