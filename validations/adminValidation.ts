import { z } from "zod";
import { pkMobileOptional, pkMobile, cnicOptional, cnicEditable } from "./field-contracts";
import { payoutIbanSchema } from "./withdrawal";

/**
 * Rider zones — COMPULSORY (at least one). Mirrors the backend owner
 * (riderService.normalizeZoneIds): a zone-less rider is invisible to the live
 * map's zone filter and to zone dispatch. Shared by Add Rider, the onboarding
 * Approve dialog and the rider Edit page.
 */
export const riderZoneIdsSchema = z
  .array(z.string().uuid({ message: "Invalid zone" }))
  .min(1, { message: "Select at least one zone" });

// ─── Add Rider ───────────────────────────────────────────────────────────────

// One guarantor on a manually-added rider — Lane-G parity with self-onboarding.
// Every field is OPTIONAL at the field level so the two empty default rows don't
// block submit. The all-or-nothing rule (the backend wants 0 OR exactly-2 fully
// complete guarantors) is enforced in addRiderSchema.superRefine below.
const addRiderGuarantorSchema = z.object({
  name: z.string().optional(),
  contact: z.string().optional(),
  address: z.string().optional(),
  cnicFrontUrl: z.string().optional(),
  cnicBackUrl: z.string().optional(),
});

// Fields a guarantor must have when KYC is being captured.
const GUARANTOR_FIELDS = ["name", "contact", "address", "cnicFrontUrl", "cnicBackUrl"] as const;

export const addRiderSchema = z
  .object({
    fullName: z.string().min(2, "Full name must be at least 2 characters"),
    phone: pkMobile(),
    // Login email — REQUIRED so the rider can actually sign in. Without it the
    // backend silently derives `<phone-digits>@foodgo.app`, which nobody knows,
    // so the rider's login fails with "Invalid credentials".
    email: z.string().email("Enter a valid login email for the rider"),
    password: z.string().min(6, "Password must be at least 6 characters"),
    vehicleType: z.string().min(1, "Vehicle type is required"),
    licensePlate: z.string().min(2, "License plate is required"),
    address: z.string().min(5, "Address is required"),
    category: z.string().optional(),
    // CNIC number. Optional to match POST /admin/riders/full (which does not
    // list it in `required`) so ops is never blocked from creating a rider —
    // but strictly 13 digits WHEN filled, which is the actual ask. The rule
    // lives in field-contracts.ts; never re-declare the regex here.
    cnic: cnicOptional(),
    // ─── KYC is OPTIONAL ──────────────────────────────────────────────────────
    // The backend (POST /admin/riders/full) requires ONLY fullName + phone +
    // password. Marking the 7 doc uploads + 2 guarantors as required here made
    // handleSubmit silently refuse — the blocking errors sit off-screen on the
    // document/guarantor cards, so "Add Rider" appeared to do nothing. Ops can
    // now create a rider with just the core fields and attach KYC when they have it.
    cnicFrontUrl: z.string().optional(),
    cnicBackUrl: z.string().optional(),
    licenseUrl: z.string().optional(),
    billPhotoUrl: z.string().optional(),
    // Profile picture → riders.photoUrl. Optional; POST /admin/riders/full
    // whitelists it, so it no longer takes a trip to the Edit page to set.
    photoUrl: z.string().optional(),
    // Rider selfie. POST /admin/riders/full whitelists selfieUrl, and the
    // service pushes it into kycDocuments as type 'selfie' — the same slot the
    // self-onboarding path writes, so both routes converge on one storage.
    selfieUrl: z.string().optional(),
    // Zone assignment at create time — now COMPULSORY (see riderZoneIdsSchema).
    zoneIds: riderZoneIdsSchema,
    guarantors: z.array(addRiderGuarantorSchema),
  })
  .superRefine((val, ctx) => {
    // Guarantors are all-or-nothing (backend accepts 0 OR exactly 2 complete).
    // If the admin starts filling any guarantor field, require BOTH rows fully.
    const rows = val.guarantors ?? [];
    const anyFilled = rows.some((g) =>
      GUARANTOR_FIELDS.some((f) => (g[f] ?? "").trim().length > 0)
    );
    if (!anyFilled) return; // both empty → KYC skipped, valid
    rows.forEach((g, i) => {
      GUARANTOR_FIELDS.forEach((f) => {
        if (!(g[f] ?? "").trim()) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["guarantors", i, f],
            message: "Complete both guarantors or leave both empty",
          });
        }
      });
    });
  });

export type AddRiderFormValues = z.infer<typeof addRiderSchema>;

// ─── Delivery pricing package (Axis A — pricing engine, P1 + P2 + P3) ─────────
// Mirrors the backend ajv PRICING_PACKAGE_SCHEMA field-for-field (one source of
// truth — see execution/FEATURE_pricing-engine.md). Modes: flat | zone_slab | km
// | weight (P2) | hybrid (P3). No discriminatedUnion exists in this repo, so we
// discriminate on `mode` and use .superRefine for the conditional-required +
// cross-field rules. z.coerce.number() matches the form Input's valueAsNumber and
// the backend's coerceTypes:true.
//
// P2 adds three OPTIONAL keys (field-for-field with the extended ajv):
//   - tiers            — weight buckets [{fromKg,toKg,price}], required when mode==='weight'.
//   - vehicleOverrides — a thin per-vehicle-class (motorbike/car/van) override layer;
//                        each value is a PARTIAL of the base numeric/array params.
//   - markupPercent    — now WIRED end-to-end. RAW PERCENT (20 = 20%, NOT 0.20):
//                        the customer pays base*(1+markupPercent/100); the rider still
//                        earns the base. .max(1000) gives the NaN/abuse case a render-
//                        able error code (markupTooHigh) so the form never shows "NaN".
//
// P3 adds a SURGE LAYER + a HYBRID MODE (field-for-field with the extended ajv):
//   - surge            — OPTIONAL on ANY mode. { windows?:[{days?,fromHour,toHour,
//                        multiplier>=1}], manualMultiplier?>=1 }. The backend resolves
//                        the effective multiplier (manual > window in Asia/Karachi >
//                        external > 1.0); the customer pays the surged price, the rider
//                        earns the surge premium. Surge only ever RAISES the price.
//   - components/combine — present (components required) when mode==='hybrid'. Each
//                        component is a base sub-package (NO nested hybrid/surge/markup);
//                        combined sum|max then clamped by the top-level min/max.
//
// Error messages are SHORT STABLE CODES (not English prose) so the hand-built
// pricing form can translate them via i18n (admin.addVendor.pricing.errors.*).
// FormMessage renders error.message raw, so the page maps these codes through t().

const pricingSlabSchema = z.object({
  fromKm: z.coerce.number().min(0),
  toKm: z.coerce.number().min(0),
  price: z.coerce.number().min(0),
});

// P2.3 — weight-tier bucket. Same shape as a slab but keyed on kilograms; required
// (non-empty) when mode==='weight'. Mirrors the ajv `tiers` item exactly.
const pricingTierSchema = z.object({
  fromKg: z.coerce.number().min(0),
  toKg: z.coerce.number().min(0),
  price: z.coerce.number().min(0),
});

// P2.1 — per-vehicle-class override. A PARTIAL of the base mode params (NO nested
// mode-change / markupPercent / vehicleOverrides). Mirrors each ajv vehicleOverrides
// class object (additionalProperties:false). Unknown class at compute → base.
const vehicleOverrideSchema = z
  .object({
    flat: z.coerce.number().min(0),
    base: z.coerce.number().min(0),
    perKm: z.coerce.number().min(0),
    min: z.coerce.number().min(0),
    max: z.coerce.number().min(0),
    slabs: z.array(pricingSlabSchema),
    tiers: z.array(pricingTierSchema),
  })
  .partial();

// P3.1 — surge window. A time bucket resolved against the order-create time in
// TENANT_TZ (Asia/Karachi) by the backend pricing engine. Mirrors the ajv
// SURGE_WINDOW_ITEM field-for-field: optional days (0=Sun..6=Sat), fromHour
// INCLUSIVE (0..23), toHour EXCLUSIVE (1..24, so 24 = end-of-day), multiplier>=1
// (surge only ever RAISES the delivery price, never discounts below base). The
// per-window toHour>fromHour-OR-midnight-wrap rule lives in the package superRefine
// (a wrap window like 22→2 is valid; only fromHour===toHour is rejected).
const surgeWindowSchema = z.object({
  days: z.array(z.coerce.number().int().min(0).max(6)).optional(),
  fromHour: z.coerce.number().int().min(0).max(23),
  toHour: z.coerce.number().int().min(1).max(24),
  multiplier: z.coerce.number().min(1),
});

// P3.2 — hybrid component. A self-contained base sub-package (flat | zone_slab | km
// | weight — 'hybrid' EXCLUDED, no recursion) carrying ONLY the base param keys. NO
// nested surge / components / markupPercent / vehicleOverrides — those layer ONCE on
// the combined hybrid result, never per-component. Mirrors the ajv HYBRID_COMPONENT_ITEM
// (additionalProperties:false). Per-component conditional requireds are enforced in the
// package superRefine (flat→flat, km→base+perKm, zone_slab→slabs, weight→tiers).
const hybridComponentSchema = z.object({
  mode: z.enum(["flat", "zone_slab", "km", "weight"]),
  flat: z.coerce.number().min(0).optional(),
  base: z.coerce.number().min(0).optional(),
  perKm: z.coerce.number().min(0).optional(),
  min: z.coerce.number().min(0).optional(),
  max: z.coerce.number().min(0).optional(),
  slabs: z.array(pricingSlabSchema).optional(),
  tiers: z.array(pricingTierSchema).optional(),
});

export const pricingPackageSchema = z
  .object({
    // P3.2 adds 'hybrid' — a composite base mode whose `components` are computed then
    // combined (sum|max) and clamped [min,max]. The other four are the P1/P2 leaf modes.
    mode: z.enum(["flat", "zone_slab", "km", "weight", "hybrid"]),
    flat: z.coerce.number().min(0).optional(),
    base: z.coerce.number().min(0).optional(),
    perKm: z.coerce.number().min(0).optional(),
    // min/max clamp mode 'km' AND (reused) the combined mode 'hybrid' result.
    min: z.coerce.number().min(0).optional(),
    max: z.coerce.number().min(0).optional(),
    slabs: z.array(pricingSlabSchema).optional(),
    // P2.3 — weight buckets; required (non-empty) when mode==='weight'.
    tiers: z.array(pricingTierSchema).optional(),
    // P2.1 — thin per-class override layer (motorbike/car/van), all optional. Applies
    // ONCE to the resolved base (incl. a hybrid base); carries NO surge/components.
    vehicleOverrides: z
      .object({
        motorbike: vehicleOverrideSchema,
        car: vehicleOverrideSchema,
        van: vehicleOverrideSchema,
      })
      .partial()
      .optional(),
    // P2.2 — RAW PERCENT (20 = 20%). .max(1000) so empty/NaN/abuse → markupTooHigh
    // error code (renderable) instead of a silent NaN. Stacks on the SURGED price (P3):
    // customer pays surgedBase*(1+%/100); rider still earns the (surged) base economics.
    markupPercent: z.coerce.number().min(0).max(1000).optional(),
    // P3.2 — composite components, required (non-empty) when mode==='hybrid'. Each is a
    // base sub-package; combined per `combine` and clamped by the top-level min/max.
    components: z.array(hybridComponentSchema).optional(),
    // P3.2 — how the hybrid components combine; default 'sum' at compute when absent.
    combine: z.enum(["sum", "max"]).optional(),
    // P3.1 — OPTIONAL surge layer, valid on ANY mode (incl. hybrid). manualMultiplier
    // (admin hard override) WINS over windows when set; otherwise the FIRST matching
    // window (Asia/Karachi) applies. Effective multiplier defaults to 1.0 (no surge).
    surge: z
      .object({
        windows: z.array(surgeWindowSchema).optional(),
        manualMultiplier: z.coerce.number().min(1).optional(),
      })
      .optional(),
  })
  .superRefine((v, ctx) => {
    if (v.mode === "flat" && v.flat == null) {
      ctx.addIssue({ code: "custom", path: ["flat"], message: "required" });
    }
    if (v.mode === "km") {
      if (v.base == null) ctx.addIssue({ code: "custom", path: ["base"], message: "required" });
      if (v.perKm == null) ctx.addIssue({ code: "custom", path: ["perKm"], message: "required" });
      if (v.min != null && v.max != null && v.max < v.min) {
        ctx.addIssue({ code: "custom", path: ["max"], message: "maxLtMin" });
      }
    }
    if (v.mode === "zone_slab") {
      if (!v.slabs || v.slabs.length === 0) {
        ctx.addIssue({ code: "custom", path: ["slabs"], message: "slabsRequired" });
      }
      v.slabs?.forEach((s, i) => {
        if (s.toKm < s.fromKm) {
          ctx.addIssue({ code: "custom", path: ["slabs", i, "toKm"], message: "toLtFrom" });
        }
      });
    }
    if (v.mode === "weight") {
      if (!v.tiers || v.tiers.length === 0) {
        ctx.addIssue({ code: "custom", path: ["tiers"], message: "tiersRequired" });
      }
      v.tiers?.forEach((tier, i) => {
        if (tier.toKg < tier.fromKg) {
          ctx.addIssue({ code: "custom", path: ["tiers", i, "toKg"], message: "toLtFromKg" });
        }
      });
    }
    // P3.2 — hybrid: components non-empty + each component's OWN conditional requireds
    // (mirrors the top-level leaf-mode rules). The component schema already excludes
    // mode 'hybrid', so no recursion is reachable here.
    if (v.mode === "hybrid") {
      if (!v.components || v.components.length === 0) {
        ctx.addIssue({ code: "custom", path: ["components"], message: "componentsRequired" });
      }
      v.components?.forEach((c, i) => {
        if (c.mode === "flat" && c.flat == null) {
          ctx.addIssue({ code: "custom", path: ["components", i, "flat"], message: "required" });
        }
        if (c.mode === "km") {
          if (c.base == null) {
            ctx.addIssue({ code: "custom", path: ["components", i, "base"], message: "required" });
          }
          if (c.perKm == null) {
            ctx.addIssue({ code: "custom", path: ["components", i, "perKm"], message: "required" });
          }
          if (c.min != null && c.max != null && c.max < c.min) {
            ctx.addIssue({ code: "custom", path: ["components", i, "max"], message: "maxLtMin" });
          }
        }
        if (c.mode === "zone_slab") {
          if (!c.slabs || c.slabs.length === 0) {
            ctx.addIssue({
              code: "custom",
              path: ["components", i, "slabs"],
              message: "slabsRequired",
            });
          }
          c.slabs?.forEach((s, j) => {
            if (s.toKm < s.fromKm) {
              ctx.addIssue({
                code: "custom",
                path: ["components", i, "slabs", j, "toKm"],
                message: "toLtFrom",
              });
            }
          });
        }
        if (c.mode === "weight") {
          if (!c.tiers || c.tiers.length === 0) {
            ctx.addIssue({
              code: "custom",
              path: ["components", i, "tiers"],
              message: "tiersRequired",
            });
          }
          c.tiers?.forEach((tier, j) => {
            if (tier.toKg < tier.fromKg) {
              ctx.addIssue({
                code: "custom",
                path: ["components", i, "tiers", j, "toKg"],
                message: "toLtFromKg",
              });
            }
          });
        }
      });
    }
    // P3.1 — surge windows (valid on ANY mode). multiplier>=1 is enforced by the field
    // schema (.min(1) → 'multiplierTooLow' surfaced via the code map). Here we reject the
    // degenerate fromHour===toHour window (an empty, never-matching bucket); a true
    // midnight wrap (toHour < fromHour, e.g. 22→2) is VALID and left alone.
    v.surge?.windows?.forEach((w, i) => {
      if (w.toHour === w.fromHour) {
        ctx.addIssue({
          code: "custom",
          path: ["surge", "windows", i, "toHour"],
          message: "toHourLtFromHour",
        });
      }
      if (w.multiplier < 1) {
        ctx.addIssue({
          code: "custom",
          path: ["surge", "windows", i, "multiplier"],
          message: "multiplierTooLow",
        });
      }
    });
  });

/** Inferred pricing-package value — reused by the vendor hook payload + form. */
export type PricingPackage = z.infer<typeof pricingPackageSchema>;

// ─── Add / Edit Vendor ───────────────────────────────────────────────────────

// Vendor billing models (Axis C — "how the tenant earns from the vendor").
// CANONICAL SET, single admin-side source of truth. Mirrors the backend exactly:
//   - Vendor Sequelize ENUM:  foodgo-backend/src/models/vendor.model.js
//   - ajv body enum:          foodgo-backend/src/edge/http/routes/admin.routes.js
//                             (VENDOR_BODY_PROPERTIES.billingModel)
// Product spec: Delivery360_PRD_v3.2_Amendments.md §A.3 / understanding.md §6.2.
// The earlier ['commission','flat','hybrid'] was a bug — 'flat' is a *pricing* mode
// (pricingPackage.mode), not a billing model, and 'hybrid'/'flat' are not backend values.
// The dropdowns + the admin⊆backend contract test (__tests__/unit/billing-model-contract)
// all derive from this tuple so the sets can never silently drift again.
export const BILLING_MODELS = ["commission", "subscription", "platform_only", "combo"] as const;

export type BillingModel = (typeof BILLING_MODELS)[number];

// Vendor wallet type (Axis D — "how the delivery fee and the COD cash move").
// CANONICAL SET, single admin-side source of truth, mirroring the backend's
// `vendors.walletType` Sequelize ENUM + the ajv body enum in admin.routes.js
// (VENDOR_BODY_PROPERTIES.walletType). Same shape as BILLING_MODELS above and
// guarded by __tests__/unit/wallet-type-contract.test.ts.
//
// What each value governs (backend helpers/codLedger.js is the money owner):
//   cash_wallet        settle with vendor OR admin; rider keeps the fee in cash
//   wallet_billing     settle with ADMIN only; rider hands the FULL order total,
//                      the fee is accrued onto the vendor's monthly invoice
//   normal_wallet      settle with ADMIN only; rider hands the FULL order total,
//                      the fee is withheld from the vendor's inbound money
//   normal_wallet_cash settle with vendor OR admin; the fee comes out of the
//                      branch wallet when it is funded, otherwise netted in cash
//
// IMMUTABILITY: the wallet type that governs an order's money is SNAPSHOTTED on
// the order at create time (`orders.walletTypeAtOrder`), never re-read from the
// vendor. Changing this field therefore applies to NEW ORDERS ONLY — which is
// what `shared.vendorWallet.hint` tells the operator on both vendor forms.
export const WALLET_TYPES = [
  "cash_wallet",
  "wallet_billing",
  "normal_wallet",
  "normal_wallet_cash",
] as const;

export type WalletType = (typeof WALLET_TYPES)[number];

/**
 * The wallet types the ADMIN FORM offers — three of the four.
 *
 * `normal_wallet_cash` is deliberately NOT here. It stays fully implemented,
 * tested and settable through the API (the route enum is the complete DB enum,
 * and PostgreSQL cannot drop an enum value anyway) — it is simply not a choice
 * an operator is asked to make yet. Keep this list SEPARATE from WALLET_TYPES:
 * WALLET_TYPES is the wire contract pinned against the backend enum, this one
 * is a product decision about what the form shows, and collapsing them would
 * make hiding an option look like removing support for it.
 */
export const SELECTABLE_WALLET_TYPES = [
  "cash_wallet",
  "normal_wallet",
  "wallet_billing",
] as const satisfies readonly WalletType[];

/**
 * The wallet types an operator may actually CHOOSE today.
 *
 * `wallet_billing` stays in SELECTABLE_WALLET_TYPES above so the form still
 * LISTS it — greyed out, with a "not available yet" marker — rather than hiding
 * a capability that exists and is partly built. Its COD path works and is
 * tested; what is missing is the ONLINE path: an online order at a
 * wallet_billing vendor never reaches `writeCodSettlementPostings`, so nothing
 * invoices that vendor for the rider's fare. Offering it would let an operator
 * put a live vendor into a state where riders are never paid for online orders.
 *
 * `normal_wallet` WAS listed here for the same reason and is now enabled. Both
 * of the blockers named above closed on 2026-10-09:
 *   • the ONLINE path — order.service.settleOnlineFeeFromVendorBalance pays the
 *     rider's fare out of the vendor's balance at delivery, with
 *     onlineFeeSweepService replaying anything that failed; and
 *   • the hand-over total on the rider's bulk-settle screen — the app folded
 *     the LEDGER amount (payableToVendor) where it owed the CASH amount
 *     (orderTotal), understating every normal_wallet hand-over by the rider's
 *     own fee. Fixed in the app's services/cod_amount.dart `codCashHandedOf`,
 *     and now guarded against codLedger.js by test/cod_amount_test.dart.
 * Enabling it before those landed is exactly what this list existed to prevent;
 * do not enable the remaining type without closing its blocker the same way.
 *
 * The ROUTE enum deliberately still accepts all four — backend support is not
 * being revoked, only the choice. Re-enabling is this one list.
 */
export const ENABLED_WALLET_TYPES = [
  "cash_wallet",
  "normal_wallet",
] as const satisfies readonly WalletType[];

/** Is this wallet type choosable in the form yet? */
export const isWalletTypeEnabled = (t: string): boolean =>
  (ENABLED_WALLET_TYPES as readonly string[]).includes(t);

export const vendorDetailsSchema = z.object({
  name: z.string().min(2, "Vendor name must be at least 2 characters"),
  ownerName: z.string().min(2, "Owner name is required"),
  phone: pkMobile(),
  email: z.string().email("Invalid email address"),
  address: z.string().min(5, "Address is required"),
  // Owner's CNIC. `vendors.cnic` is a NEW column, so unlike riders there are no
  // legacy values to strand — cnicOptional() is safe on the edit form too and
  // cnicEditable() would buy nothing. Rule from field-contracts.ts; never inline.
  cnic: cnicOptional(),
  // Vendor branding logo — the uploaded mediaUrl (relative /uploads/* or absolute).
  logoUrl: z.string().nullable().optional(),
  // AP#11 — location hierarchy: City drives the Trip-ID prefix; Area/Block tags.
  cityId: z.string().uuid().optional().or(z.literal("")),
  area: z.string().max(120).optional(),
  block: z.string().max(120).optional(),
  defaultSubflow: z.enum(["A", "B", "C"]).optional(),
  billingModel: z.enum(BILLING_MODELS).optional(),
  // Axis D — see WALLET_TYPES above. Optional: a vendor left untouched keeps the
  // backend default (`cash_wallet`), which is today's behaviour byte-for-byte.
  walletType: z.enum(WALLET_TYPES).optional(),
  // <input type="number"> yields a STRING, so this must coerce — a bare
  // z.number() made the whole form invalid and handleSubmit silently no-op'd
  // (no request, no error). Empty input → undefined, not NaN.
  commissionRate: z.preprocess(
    (v) => (v === "" || v === null || v === undefined ? undefined : v),
    z.coerce.number().min(0).max(100).optional()
  ),
  // Nullable/optional: until set, the backend falls back to the legacy flat
  // deliveryCharge (backward-compat). The mode Select starts empty (undefined).
  //
  // The preprocess is load-bearing, not defensive. Simply RENDERING the
  // Pricing-Mode FormField (name="pricingPackage.mode") makes react-hook-form
  // materialise the parent path, so `pricingPackage` arrives as `{mode: undefined}`
  // rather than `undefined` — `.optional()` therefore never applied and the mode
  // enum failed on EVERY submit. Because that error is nested, the form's
  // top-level error scan found no `.message`, no field highlighted, and
  // handleSubmit never fired: the Save button looked dead and no request was
  // ever sent. Collapse a mode-less package back to undefined so pricing stays
  // genuinely optional; a package WITH a mode still validates in full.
  pricingPackage: z.preprocess((v) => {
    if (!v || typeof v !== "object") return undefined;
    const mode = (v as { mode?: unknown }).mode;
    return mode === undefined || mode === null || mode === "" ? undefined : v;
  }, pricingPackageSchema.optional()),
});

export type VendorDetailsFormValues = z.infer<typeof vendorDetailsSchema>;

// WS3e — optional FIRST BRANCH captured on the Add-Vendor form, mirroring the
// nested `branch{name,address,zoneId,lat,lng}` object POST /admin/vendors/full
// already whitelists, so vendor + branch + zone bind atomically in one step.
// Field-level optional (the empty default row must not block a branch-less
// create); the all-or-nothing rule lives in addVendorSchema.superRefine.
const blankish = (v: unknown) =>
  v === undefined || v === null || (typeof v === "string" && v.trim() === "");

const coordinatePreprocess = (v: unknown) =>
  blankish(v) || (typeof v === "number" && Number.isNaN(v)) ? undefined : v;

const addVendorBranchSchema = z.object({
  name: z.string().optional(),
  address: z.string().optional(),
  zoneId: z.string().optional(),
  lat: z.preprocess(
    coordinatePreprocess,
    z.coerce
      .number({ error: "Latitude must be a number" })
      .min(-90, "Latitude must be between -90 and 90")
      .max(90, "Latitude must be between -90 and 90")
      .optional()
  ),
  lng: z.preprocess(
    coordinatePreprocess,
    z.coerce
      .number({ error: "Longitude must be a number" })
      .min(-180, "Longitude must be between -180 and 180")
      .max(180, "Longitude must be between -180 and 180")
      .optional()
  ),
});

// Add Vendor = vendor details + a REQUIRED login password, so the created
// vendor can actually sign in to the app. (Edit keeps the base schema — no
// password — so editing a vendor never forces a password change.)
export const addVendorSchema = vendorDetailsSchema
  .extend({
    password: z.string().min(6, "Password must be at least 6 characters"),
    // Indolj partner integration: the merchant id from THEIR system, captured
    // only when this vendor also sells through Indolj. It is what inbound Indolj
    // orders arrive carrying, and indolj_merchants is what turns it into this
    // vendor — without the mapping their orders are refused outright.
    //
    // ADD-ONLY, deliberately: POST /admin/vendors/full whitelists the key, the
    // edit route does not, so putting it on vendorDetailsSchema would send a
    // field every PATCH would reject (the body is additionalProperties:false).
    //
    // Blank collapses to undefined rather than "" for the same reason — the
    // backend declares minLength:1, so an empty string 400s the whole create
    // for every ordinary vendor.
    indoljMerchantId: z.preprocess(
      (v) => (blankish(v) ? undefined : typeof v === "string" ? v.trim() : v),
      z.string().max(64, "Merchant ID must be 64 characters or fewer").optional()
    ),
    // Rendering the branch fields makes RHF materialise `branch` as an object of
    // empty strings — same trap the pricingPackage preprocess above documents.
    // Collapse an untouched branch back to undefined so it stays truly optional.
    // Saved payout bank account — pre-fills the vendor's withdrawal form
    // ("Prefetch"). ADD-ONLY like indoljMerchantId: only /vendors/full
    // whitelists these keys. Blank collapses to undefined so an ordinary vendor
    // with no account entered never sends "" (the route has minLength/pattern).
    payoutBankName: z.preprocess(
      (v) => (blankish(v) ? undefined : typeof v === "string" ? v.trim() : v),
      z.string().min(2, "Bank name must be at least 2 characters").max(120).optional()
    ),
    payoutAccountTitle: z.preprocess(
      (v) => (blankish(v) ? undefined : typeof v === "string" ? v.trim() : v),
      z.string().min(2, "Account title must be at least 2 characters").max(120).optional()
    ),
    payoutIban: z.preprocess((v) => (blankish(v) ? undefined : v), payoutIbanSchema.optional()),
    branch: z.preprocess((v) => {
      if (!v || typeof v !== "object") return undefined;
      const b = v as { name?: unknown; address?: unknown; zoneId?: unknown };
      return blankish(b.name) && blankish(b.address) && blankish(b.zoneId) ? undefined : v;
    }, addVendorBranchSchema.optional()),
  })
  .superRefine((v, ctx) => {
    // Payout account is all-or-nothing too: a bank with no IBAN (or the
    // reverse) is nothing an admin can pay out to, and Prefetch would fill a
    // half-account into the withdrawal form.
    const payout = [v.payoutBankName, v.payoutAccountTitle, v.payoutIban];
    if (payout.some(Boolean) && !payout.every(Boolean)) {
      if (!v.payoutBankName) {
        ctx.addIssue({
          code: "custom",
          path: ["payoutBankName"],
          message: "Bank name is required",
        });
      }
      if (!v.payoutAccountTitle) {
        ctx.addIssue({
          code: "custom",
          path: ["payoutAccountTitle"],
          message: "Account title is required",
        });
      }
      if (!v.payoutIban) {
        ctx.addIssue({ code: "custom", path: ["payoutIban"], message: "IBAN is required" });
      }
    }

    // Branch is all-or-nothing: once any of name/address/zone is filled, all
    // three are required (a zone-less branch would defeat the WS3e binding).
    const b = v.branch;
    if (!b) return;
    if (!b.name || b.name.trim().length < 2) {
      ctx.addIssue({
        code: "custom",
        path: ["branch", "name"],
        message: "Branch name must be at least 2 characters",
      });
    }
    if (!b.address || b.address.trim().length < 5) {
      ctx.addIssue({
        code: "custom",
        path: ["branch", "address"],
        message: "Branch address must be at least 5 characters",
      });
    }
    if (!b.zoneId || !b.zoneId.trim()) {
      ctx.addIssue({ code: "custom", path: ["branch", "zoneId"], message: "Zone is required" });
    }
  });

export type AddVendorFormValues = z.infer<typeof addVendorSchema>;

// Edit Vendor = vendor details + an OPTIONAL password reset. The vendor edit
// form had no password input at all (PasswordInput was not even imported), so
// an admin could reset a rider's credential and not a vendor's — item 5 asks
// for both. Optional + `.or(z.literal(""))` so leaving it blank is a normal
// edit, not a validation failure; it is sent to PATCH /admin/vendors/:id/password
// only when actually filled.
export const editVendorSchema = vendorDetailsSchema.extend({
  password: z
    .string()
    .min(6, "Password must be at least 6 characters")
    .optional()
    .or(z.literal("")),
});

export type EditVendorFormValues = z.infer<typeof editVendorSchema>;

// ─── Add Branch ──────────────────────────────────────────────────────────────

export const branchSchema = z.object({
  name: z.string().min(2, "Branch name must be at least 2 characters"),
  address: z.string().min(5, "Address must be at least 5 characters"),
  phone: pkMobileOptional(),
  zoneId: z.string().min(1, "Zone is required"),
  lat: z.coerce
    .number({ error: "Latitude must be a number" })
    .min(-90, "Latitude must be between -90 and 90")
    .max(90, "Latitude must be between -90 and 90"),
  lng: z.coerce
    .number({ error: "Longitude must be a number" })
    .min(-180, "Longitude must be between -180 and 180")
    .max(180, "Longitude must be between -180 and 180"),
});

export type BranchFormValues = z.infer<typeof branchSchema>;

// ─── Edit Rider ──────────────────────────────────────────────────────────────

/**
 * Edit Rider.
 *
 * A FACTORY, not a constant, because of the CNIC rule: `cnicEditable` has to
 * know the value that was loaded so a legacy row (all three cnic columns are
 * STRING(50) with zero validation) stays saveable. Mirrors the backend, which
 * puts the ajv pattern on POST /admin/riders/full and deliberately not on
 * PATCH /admin/riders/:id. Call it inside useMemo keyed on the loaded value.
 */
export const makeEditRiderSchema = (storedCnic?: string | null) =>
  z.object({
    fullName: z.string().min(2, "Full name must be at least 2 characters"),
    phone: pkMobile(),
    // Login email — the address the rider actually signs in with (it lives on the
    // linked User row, not on `riders`). Optional at the field level because a
    // legacy rider row can point at nothing, and because the field renders
    // read-only until the API serves it; the page never SENDS an empty value.
    // Clearing a login email is not a supported operation — it strands the rider
    // at a login screen with credentials that no longer resolve.
    email: z.string().email("Enter a valid login email").optional().or(z.literal("")),
    // Rider profile photo (an uploaded media URL, not a file). Optional — and
    // clearable, which is why the submit handler diffs against the prefill
    // instead of the old "send it only when truthy".
    photoUrl: z.string().optional(),
    cnic: cnicEditable(storedCnic),
    vehicleType: z.string().optional(),
    licensePlate: z.string().optional(),
    address: z.string().optional(),
    // KYC — uniform with Add, but OPTIONAL on edit so basic edits of legacy riders
    // (no KYC) still save. Only persisted when provided (guarantors only when both
    // are complete — enforced at submit time).
    cnicFrontUrl: z.string().optional(),
    cnicBackUrl: z.string().optional(),
    licenseUrl: z.string().optional(),
    billPhotoUrl: z.string().optional(),
    selfieUrl: z.string().optional(),
    // Compulsory here too: saving a rider who has none forces one to be picked,
    // which is how the riders created before zones were required get fixed.
    zoneIds: riderZoneIdsSchema,
    guarantors: z
      .array(
        z.object({
          name: z.string(),
          contact: z.string(),
          address: z.string(),
          cnicFrontUrl: z.string(),
          cnicBackUrl: z.string(),
        })
      )
      .optional(),
  });

/** Shape only — for `useForm<EditRiderFormValues>` and the submit handler. */
export type EditRiderFormValues = z.infer<ReturnType<typeof makeEditRiderSchema>>;

/**
 * Rider password reset — a SEPARATE schema, deliberately not a widening of
 * makeEditRiderSchema.
 *
 * The credential used to be a plain field inside the profile form and was
 * submitted THIRD, after the profile PATCH and the KYC PUT. Any earlier failure
 * (most commonly the backend's 409 one-account-per-mobile guard) aborted before
 * the password call ever ran — and the shared "Rider updated successfully" toast
 * fired anyway, so the operator was told a reset had happened that had not.
 *
 * Two schemas means the profile save can never be blocked by a password rule,
 * and a password reset can never be skipped by a profile failure. `confirm`
 * exists because this value is shown once and typed blind: a typo here is a
 * rider who cannot log in and nobody knows what was set.
 */
export const riderPasswordSchema = z
  .object({
    password: z.string().min(6, "Password must be at least 6 characters"),
    confirmPassword: z.string().min(1, "Re-enter the password to confirm"),
  })
  .refine((v) => v.password === v.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export type RiderPasswordFormValues = z.infer<typeof riderPasswordSchema>;
