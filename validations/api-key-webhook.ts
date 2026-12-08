import { z } from "zod";
import { tenantDayEndMs, tenantDayStartMs } from "@/lib/dates/tenant-time";

/**
 * ─── Vendor webhook settings contract ─────────────────────────────────────────
 *
 * Peers that MUST keep the same vocabulary (change them in the same PR):
 *   • foodgo-backend → src/edge/http/serializers/public.v1.js  (PUBLIC_EVENT_TYPES —
 *     the ONE owner; derived from PUBLIC_STATUS, pinned to these eight strings by
 *     tests/unit/routes/publicEventSerializer.test.js)
 *   • foodgo-backend → src/edge/http/routes/admin.routes.js    (PATCH /api-keys/:clientId
 *     body enum is that same list)
 *
 * The strings are a wire contract shared with the vendor's own code, so they
 * are NEVER translated: the UI shows them in monospace as identifiers.
 * __tests__/unit/api-key-webhook-contract.test.ts pins this list literally.
 */
export const WEBHOOK_EVENT_TYPES = [
  "order.created",
  "order.rider_assigned",
  "order.rider_at_pickup",
  "order.picked_up",
  "order.on_the_way",
  "order.delivered",
  "order.cancelled",
  "order.returned",
] as const;

export type WebhookEventType = (typeof WEBHOOK_EVENT_TYPES)[number];

export const WEBHOOK_STATES = ["off", "active", "failing", "paused", "suspended"] as const;
export type WebhookState = (typeof WEBHOOK_STATES)[number];

export const DELIVERY_STATUSES = ["pending", "sending", "delivered", "dead", "skipped"] as const;
export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];

/**
 * The callback URL as typed in the form. `""` means "remove the webhook" and
 * is sent as `null`; anything else must be https (the server's SSRF guard
 * refuses plain http and private hosts — those reasons come back verbatim as
 * `callback_url_rejected` and are shown under the field, so the client-side
 * check is only the cheap, obvious half).
 */
export const callbackUrlSchema = z
  .string()
  .trim()
  .max(500, { message: "URL is too long (max 500 characters)" })
  .refine((v) => v === "" || /^https:\/\/\S+$/i.test(v), {
    message: "Callback URL must start with https://",
  });

export const webhookSettingsSchema = z.object({
  callbackUrl: callbackUrlSchema,
  /** Empty = every event (the server treats [] as "all"). */
  subscribedEvents: z.array(z.enum(WEBHOOK_EVENT_TYPES)),
  webhookPaused: z.boolean(),
});

export type WebhookSettingsValues = z.infer<typeof webhookSettingsSchema>;

/**
 * Mirrors POST /api-keys/:clientId/webhook/replay, at DAY granularity.
 *
 * The inputs are `<input type="date">` → bare YYYY-MM-DD, which name PKT
 * calendar days (lib/dates/tenant-time owns that conversion — a browser Date
 * here would be the viewer's day, which is the exact bug the tenant-time sweep
 * guard exists to catch). The sheet turns them into instants with
 * tenantDayStartIso / tenantDayEndIso; the server re-checks the 7-day window.
 */
export const replaySchema = z
  .object({
    from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { message: "Start day is required" }),
    to: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .or(z.literal(""))
      .optional(),
    statuses: z.array(z.enum(["dead", "skipped", "delivered"])).min(1),
  })
  .refine((v) => !v.to || v.to >= v.from, {
    message: "End must not be before start",
    path: ["to"],
  })
  .refine(
    (v) => {
      // Inclusive calendar window: from 00:00 to (to 23:59:59 | now) ≤ 7 days.
      const startMs = tenantDayStartMs(v.from);
      if (startMs === null) return false;
      const endMs = v.to ? tenantDayEndMs(v.to) : Date.now();
      if (endMs === null) return false;
      return endMs - startMs <= 7 * 24 * 3600 * 1000;
    },
    { message: "Window may not exceed 7 days", path: ["from"] }
  );

export type ReplayValues = z.infer<typeof replaySchema>;
