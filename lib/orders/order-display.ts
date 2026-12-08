// lib/orders/order-display.ts
//
// ─── The ONE place an order's status / payment / settlement chip is decided ────
//
// Why this file exists (VB#7): every list, detail page and table used to derive
// its own labels from the RAW `status` + `paymentType` columns with a private
// copy of `formatOrderStatus()` / `orderStatusColor()`. Six copies drifted:
//   • an online-PREPAID order that reached `delivered` rendered "Delivered"
//     instead of "Completed" — the raw column can't tell the two apart,
//     only the backend's `displayStatus` can;
//   • a chip derived from `paymentSubflow` showed "Cash on Delivery" on an
//     order that was paid online, because subflow B/C are *pickup* mechanics,
//     not payment methods.
//
// So: nothing outside this file may look at `order.status`, `order.paymentType`
// or `order.paymentSubflow` to build a user-facing label. Call the helpers here
// (or, better, the components in components/shared/order-badges.tsx).
//
// DEFENSIVE BY DESIGN: `displayStatus` / `paymentLabel` / `settlementSource` are
// new backend fields that may not be live on every environment yet, so each
// helper falls back to a value derived from the legacy columns rather than
// rendering a blank.

/**
 * Backend contract: `order.displayStatus` (foodgo-backend
 * src/helpers/orderDisplay.js — the owner spec).
 *
 * DISPLAY VOCABULARY — exactly two end-state labels:
 *   • `delivered` — goods handed over, the MONEY LEG IS STILL OPEN.
 *   • `completed` — goods AND money closed, regardless of payment type (online,
 *     COD settled with vendor/admin, Pick & Pay, vendor_direct after PIN verify).
 * `settled` is RETIRED as an ORDER label: the backend never emits it any more
 * (`cod_settled` now always renders `completed`). It stays in the closed set so
 * cached client snapshots that still carry it keep parsing — the wire contract
 * only ever NARROWS — and the i18n catalog labels it "Completed". The word
 * "Settled" survives only on settlement RECORDS (history rows, settleTo tabs).
 *
 * ARRIVAL STATES — `arrived_at_vendor` and `arrived_at_customer` are TWO values
 * on purpose, and collapsing them back into one "Arrived" is a regression, not a
 * tidy-up. They ask the dispatcher different questions: a rider parked at the
 * vendor means the FOOD is late (call the vendor, consider reassigning), while a
 * rider parked at the customer means the CUSTOMER is not answering (call the
 * customer, start the failed-delivery clock). They are also not adjacent in the
 * lifecycle — `order_picked_up` / `on_the_way` sit between them — so one shared
 * value would make the board non-monotonic ("Arrived" → "On the Way" →
 * "Arrived"), the same confusion the Delivered/Completed split exists to kill.
 */
export const ORDER_DISPLAY_STATUSES = [
  "pending",
  "assigned",
  "arrived_at_vendor",
  "on_the_way",
  "arrived_at_customer",
  "delivered",
  "completed",
  // LEGACY — never emitted by the backend any more; labelled "Completed".
  "settled",
  "cancelled",
  "returned",
  "failed",
  "conflicted",
  "resolved",
] as const;

export type OrderDisplayStatus = (typeof ORDER_DISPLAY_STATUSES)[number];

/** Backend contract: `order.paymentLabel` — derived from paymentType ONLY. */
export type OrderPaymentLabel = "online" | "cod";

/** Backend contract: `order.settlementSource`. `pickup` == Pick & Pay. */
export type OrderSettlementSource = "vendor" | "admin" | "pickup";

/**
 * COD sub-flows (Axis B — understanding.md §4.3 / §6.2, PRD §9.2). The wire
 * value is the bare letter — `orders.payment_subflow` and
 * `vendors.default_subflow` both store `A | B | C` — but the letter is
 * OPERATOR-HOSTILE on its own, so every user-facing surface must translate it
 * through `useSubflowLabels()` / `<PaymentSubflowBadge>` in
 * components/shared/order-badges.tsx (labels live in the `shared.subflow`
 * i18n namespace, en + ur + ar). Meanings, verbatim from the owner spec:
 *   • A — Pay After Delivery (default): customer pays the rider at the door;
 *     the rider settles with the vendor or admin AFTER delivery.
 *   • B — Pick & Pay: the rider pays the vendor upfront in cash at pickup;
 *     the customer then pays the rider on delivery.
 *   • C — Day-End Settlement: like A the rider collects COD from customers
 *     all day, but settles each vendor ONCE at end of shift (consolidated,
 *     one PIN per vendor).
 * This tuple mirrors the Zod enum in validations/adminValidation.ts
 * (`defaultSubflow: z.enum(["A","B","C"])`) — the contract test
 * __tests__/unit/subflow-label-contract.test.ts pins the two sets together.
 */
export const PAYMENT_SUBFLOWS = ["A", "B", "C"] as const;

export type PaymentSubflow = (typeof PAYMENT_SUBFLOWS)[number];

/**
 * The subset of an order every display helper needs. Both `Order`
 * (hooks/use-foodgo.ts) and `VendorOrder` (hooks/use-vendor.ts) structurally
 * satisfy it, so admin and vendor surfaces share one code path.
 */
export type DisplayableOrder = {
  status: string;
  displayStatus?: string | null;
  paymentType?: string | null;
  paymentLabel?: OrderPaymentLabel | null;
  settlementSource?: OrderSettlementSource | null;
  settledAtPickup?: boolean | null;
  totalTimeMinutes?: number | null;
  /**
   * The vendor still owes this order's rider their online delivery fee, so the
   * MONEY LEG IS OPEN even though the goods are delivered. Server-derived
   * (helpers/codLedger.riderFeeOwed) — never re-derived here.
   *
   * The backend's `displayStatus` already accounts for it, so this field is not
   * needed to pick a label. It is declared so order-detail surfaces can show
   * WHY an online order still reads "Delivered" instead of "Completed" — the
   * question an admin asks first, and the one the status alone cannot answer.
   */
  riderFeeOwed?: boolean | null;
  /**
   * When the order entered its CURRENT display stage (ISO). Server-derived
   * (helpers/orderDisplay.deriveDisplayStatusSince) so the clock measures the
   * stage the badge names — `on_route_to_pickup` still times "Assigned" from
   * assignment. Never re-derive it from the per-stage columns here.
   */
  displayStatusSince?: string | null;
};

/**
 * Fallback map: raw lifecycle status → displayStatus, used only while a backend
 * hasn't shipped `displayStatus` yet. Deliberately CONSERVATIVE: `delivered`
 * maps to `delivered`, never to `completed`, because the raw column carries no
 * payment information — only the server knows an online-prepaid order is done.
 * That caution is now LITERALLY correct rather than merely prudent: an online
 * order whose rider has not been paid their delivery fee stays `delivered`
 * server-side precisely because its money leg is still open, so a client-side
 * "online ⇒ completed" shortcut here would have contradicted the owner.
 * `cod_settled` is the opposite case: reaching it means the money leg closed no
 * matter how the customer paid, so it maps to `completed` — mirroring
 * deriveDisplayStatus() in the backend owner spec. Mapping it to `settled` is
 * what gave one lifecycle point three names ("Delivered" / "Settled" /
 * "COD Completed") across surfaces.
 *
 * SELF-MAPPING ENTRIES ARE LOAD-BEARING, not filler. Every display value that is
 * spelled the same as a raw status maps to itself here (assigned → assigned,
 * on_the_way → on_the_way, and now both arrivals) because useRawStatusLabel()
 * in components/shared/order-badges.tsx pushes its argument back through
 * orderDisplayStatus({ status }) — and BOTH order-detail pages hand it a DISPLAY
 * value as `currentStatus`. Drop the self-map and the TripEventsTimeline header
 * falls through to the humanised raw fallback. That is also why the two arrival
 * values reuse the raw spellings instead of inventing `arrived_pickup` /
 * `arrived_dropoff`.
 */
const RAW_STATUS_TO_DISPLAY: Readonly<Record<string, OrderDisplayStatus>> = {
  pending_assignment: "pending",
  pending: "pending",
  assigned: "assigned",
  on_route_to_pickup: "assigned",
  arrived_at_vendor: "arrived_at_vendor",
  // The rider is still standing at the vendor counter; money just changed hands.
  payment_confirmed_at_pickup: "arrived_at_vendor",
  order_picked_up: "on_the_way",
  on_the_way: "on_the_way",
  arrived_at_customer: "arrived_at_customer",
  delivered: "delivered",
  completed: "completed",
  cod_settled: "completed",
  // Legacy passthrough only — no raw lifecycle status is spelled `settled`, but
  // cached rows that carried the retired display value keep resolving (and the
  // catalog labels it "Completed").
  settled: "settled",
  cancelled: "cancelled",
  returned: "returned",
  failed_delivery: "failed",
  failed: "failed",
  conflicted: "conflicted",
  resolved: "resolved",
};

/** True when the backend sent a value this build already knows how to label. */
export function isKnownDisplayStatus(value: string): value is OrderDisplayStatus {
  return (ORDER_DISPLAY_STATUSES as readonly string[]).includes(value);
}

/**
 * The authoritative status to SHOW for an order.
 *
 * Prefers the backend's `displayStatus`; falls back to a mapping of the raw
 * lifecycle status. An UNRECOGNISED displayStatus is passed through unchanged
 * rather than discarded — the backend is the authority, and the badge's t.has()
 * guard degrades it to readable text. Discarding it would be worse: we would
 * fall back to the raw status and re-introduce exactly the Delivered/Completed
 * confusion this module exists to prevent.
 */
export function orderDisplayStatus(order: DisplayableOrder): OrderDisplayStatus | string {
  const fromBackend = order.displayStatus?.trim();
  if (fromBackend) return fromBackend;
  return RAW_STATUS_TO_DISPLAY[order.status] ?? order.status;
}

/**
 * Display stages whose clock has STOPPED: the stage clock shows when the order
 * got there ("Completed · 14:32") instead of a ticking elapsed time.
 *
 * `delivered` and `conflicted` are deliberately OPEN — the goods are handed
 * over but money (or the dispute) is still outstanding, and how long it has
 * been outstanding is exactly what an operator wants to see. This is why the
 * set differs from the app's `isTerminal`, which is about whether a rider can
 * still act on the order, not whether anyone is still waiting on it.
 */
export const CLOSED_DISPLAY_STATUSES: readonly OrderDisplayStatus[] = [
  "completed",
  "settled",
  "cancelled",
  "returned",
  "failed",
  "resolved",
];

export function isClosedDisplayStatus(displayStatus: string): boolean {
  return (CLOSED_DISPLAY_STATUSES as readonly string[]).includes(displayStatus);
}

/** Tailwind classes for a status chip. Keyed on the DISPLAY status, not the raw one. */
export function orderStatusToneClass(displayStatus: string): string {
  switch (displayStatus) {
    case "delivered":
    case "completed":
    case "settled":
    case "resolved":
      return "bg-success/10 text-success border-success/20";
    case "cancelled":
    case "returned":
    case "failed":
    case "conflicted":
      return "bg-destructive/10 text-destructive border-destructive/20";
    case "pending":
    // Both arrivals are WAIT states — the rider is stationary and someone
    // (vendor or customer) is holding the trip up. They share `pending`'s
    // "needs an operator's attention" tone and must NOT fall through to the
    // info default, or the board would colour them exactly like `on_the_way`
    // and half the reported bug would survive as colour. Which side is waiting
    // is carried by the label, not the tone.
    case "arrived_at_vendor":
    case "arrived_at_customer":
      return "bg-warning/10 text-warning border-warning/20";
    default:
      // assigned / on_the_way / anything new the catalog hasn't caught up to.
      return "bg-info/10 text-info border-info/20";
  }
}

/**
 * Payment chip value. NEVER derived from `paymentSubflow` — A/B/C describe WHERE
 * the rider settles up, not how the customer paid, and reading them as a payment
 * method is exactly what put "Cash on Delivery" on online-paid orders.
 */
export function orderPaymentLabel(order: DisplayableOrder): OrderPaymentLabel {
  if (order.paymentLabel === "online" || order.paymentLabel === "cod") return order.paymentLabel;
  // Fallback: only `cod` is cash. online / wallet / hybrid are all prepaid from
  // the customer's point of view, so none of them may show a COD chip.
  return order.paymentType === "cod" ? "cod" : "online";
}

/**
 * Where the rider hands the cash over for this order, or null when the backend
 * hasn't decided (or hasn't shipped the field).
 */
export function orderSettlementSource(order: DisplayableOrder): OrderSettlementSource | null {
  const source = order.settlementSource;
  if (source === "vendor" || source === "admin" || source === "pickup") return source;
  // `settledAtPickup` is the Pick & Pay marker on settlement rows, which predates
  // `settlementSource` — honour it so Pick & Pay rows tag correctly on older data.
  if (order.settledAtPickup) return "pickup";
  return null;
}

/**
 * The subset of an order the assignability check needs. `Order`
 * (hooks/use-foodgo.ts) structurally satisfies it.
 */
export type AssignableOrder = DisplayableOrder & { riderId?: string | null };

/**
 * Whether the admin can still hand this order to a rider — i.e. whether an
 * "Assign Order" action applies at all.
 *
 * Mirrors the backend transition guard verbatim: `assignRider()` only accepts
 * orders whose raw status is `pending_assignment` (foodgo-backend
 * src/services/order.service.js), and a reassign returns the order to that
 * pool with `riderId = null`. In display terms that is exactly the `pending`
 * status with no rider attached. Everything else — assigned, in flight,
 * delivered, settled, cancelled, returned, failed, conflicted — is not
 * assignable from a list row (conflicted orders go through the reassign
 * dialog on the detail page, not the assign flow).
 */
export function isOrderAssignable(order: AssignableOrder): boolean {
  if (order.riderId != null) return false;
  return orderDisplayStatus(order) === "pending";
}

/** Display statuses at which a trip counts as finished (VB#4 tag visibility). */
const FINISHED_DISPLAY_STATUSES: ReadonlySet<string> = new Set([
  "delivered",
  "completed",
  "settled",
  "resolved",
]);

/**
 * VB#4 — a COMPLETED COD trip is the only place the "Settle with …" tag belongs.
 * An in-flight order has nothing to settle yet, and an online order never will.
 */
export function showsSettlementSourceTag(order: DisplayableOrder): boolean {
  if (orderPaymentLabel(order) !== "cod") return false;
  if (!FINISHED_DISPLAY_STATUSES.has(String(orderDisplayStatus(order)))) return false;
  return orderSettlementSource(order) !== null;
}

// ─── Live-map stage colours ───────────────────────────────────────────────────
//
// The ring around a rider's pin on the admin live maps, one arc per active
// order, coloured by that order's DISPLAY status (never the raw one — so the
// map, the order board and the order detail can't disagree: `order_picked_up`
// is "On the Way" everywhere, including here).
//
// Okabe–Ito hues, chosen to stay distinguishable for colour-blind operators.
// Deliberately NOT the status-chip tones above (orderStatusToneClass): those are
// semantic badge tints, too pale to read as a 3px ring on a basemap, and amber
// here must stay distinct from the brand-orange pin it surrounds.
export const ORDER_STAGE_MAP_COLORS: Readonly<Record<string, string>> = {
  assigned: "#0072B2", // blue
  arrived_at_vendor: "#E69F00", // amber
  on_the_way: "#56B4E9", // sky
  arrived_at_customer: "#CC79A7", // reddish purple
  // Only seen in the 2-minute afterglow after delivery (the server keeps a
  // just-delivered order on the ring so the drop is visible).
  delivered: "#009E73", // green
  completed: "#009E73",
  settled: "#009E73",
};

/** Neutral fallback for a display status this build has no colour for. */
export const ORDER_STAGE_MAP_FALLBACK_COLOR = "#9CA3AF";

export function orderStageMapColor(displayStatus: string): string {
  return ORDER_STAGE_MAP_COLORS[displayStatus] ?? ORDER_STAGE_MAP_FALLBACK_COLOR;
}

/** Legend rows, in lifecycle order. */
export const FLEET_LEGEND_STAGES: readonly OrderDisplayStatus[] = [
  "assigned",
  "arrived_at_vendor",
  "on_the_way",
  "arrived_at_customer",
];
