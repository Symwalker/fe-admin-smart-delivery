// The vendor-webhook contract, pinned on the admin side.
//
// The eight event identifiers are a wire contract shared with the backend
// (PUBLIC_EVENT_TYPES in src/edge/http/serializers/public.v1.js, pinned there by
// tests/unit/routes/publicEventSerializer.test.js to this same literal list) AND
// with every vendor's own code. Two literal pins, one per repo, is the parity
// check: if either side changes the list, its own test goes red first.

import {
  DELIVERY_STATUSES,
  WEBHOOK_EVENT_TYPES,
  WEBHOOK_STATES,
  callbackUrlSchema,
  replaySchema,
  webhookSettingsSchema,
} from "@/validations/api-key-webhook";
import { addTenantDays, tenantTodayYmd } from "@/lib/dates/tenant-time";

describe("WEBHOOK_EVENT_TYPES — the backend's literal list, in order", () => {
  it("⭐ is exactly the eight public events", () => {
    expect([...WEBHOOK_EVENT_TYPES]).toEqual([
      "order.created",
      "order.rider_assigned",
      "order.rider_at_pickup",
      "order.picked_up",
      "order.on_the_way",
      "order.delivered",
      "order.cancelled",
      "order.returned",
    ]);
  });

  it("states and delivery statuses match the backend enums", () => {
    expect([...WEBHOOK_STATES]).toEqual(["off", "active", "failing", "paused", "suspended"]);
    expect([...DELIVERY_STATUSES]).toEqual(["pending", "sending", "delivered", "dead", "skipped"]);
  });
});

describe("callbackUrlSchema — the cheap half of the SSRF guard", () => {
  it("accepts https and the empty string (= remove)", () => {
    expect(callbackUrlSchema.safeParse("https://apidbbeta.dvago.pk/goodgostataus").success).toBe(
      true
    );
    expect(callbackUrlSchema.safeParse("  https://x.y/z  ").data).toBe("https://x.y/z");
    expect(callbackUrlSchema.safeParse("").success).toBe(true);
  });

  it("⭐ rejects plain http, a bare host, and anything over 500 characters", () => {
    expect(callbackUrlSchema.safeParse("http://vendor.pk/hook").success).toBe(false);
    expect(callbackUrlSchema.safeParse("vendor.pk/hook").success).toBe(false);
    expect(callbackUrlSchema.safeParse(`https://x.y/${"a".repeat(500)}`).success).toBe(false);
  });
});

describe("webhookSettingsSchema", () => {
  it("rejects an event outside the vocabulary", () => {
    const r = webhookSettingsSchema.safeParse({
      callbackUrl: "https://x.y/z",
      subscribedEvents: ["order.delivered", "order.exploded"],
      webhookPaused: false,
    });
    expect(r.success).toBe(false);
  });

  it("an empty subscription is valid and means all", () => {
    expect(
      webhookSettingsSchema.safeParse({
        callbackUrl: "",
        subscribedEvents: [],
        webhookPaused: true,
      }).success
    ).toBe(true);
  });
});

describe("replaySchema — mirrors the server's 7-day window, on PKT calendar days", () => {
  const today = tenantTodayYmd();

  it("accepts up to 7 days back from today and rejects 8", () => {
    expect(
      replaySchema.safeParse({ from: addTenantDays(today, -6), statuses: ["dead"] }).success
    ).toBe(true);
    expect(
      replaySchema.safeParse({ from: addTenantDays(today, -8), statuses: ["dead"] }).success
    ).toBe(false);
  });

  it("an explicit `to` is inclusive: 7 calendar days fit, 8 do not", () => {
    const from = "2026-10-01";
    expect(replaySchema.safeParse({ from, to: "2026-10-07", statuses: ["dead"] }).success).toBe(
      true
    );
    expect(replaySchema.safeParse({ from, to: "2026-10-08", statuses: ["dead"] }).success).toBe(
      false
    );
  });

  it("rejects an inverted window, a non-day value and an empty status list", () => {
    expect(
      replaySchema.safeParse({ from: "2026-10-05", to: "2026-10-04", statuses: ["dead"] }).success
    ).toBe(false);
    expect(replaySchema.safeParse({ from: "2026-10-05T10:00", statuses: ["dead"] }).success).toBe(
      false
    );
    expect(replaySchema.safeParse({ from: "2026-10-05", statuses: [] }).success).toBe(false);
  });
});
