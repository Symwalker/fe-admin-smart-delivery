// Settlement status vocabulary contract (pin_events ENUM ⊆ admin chips).
//
// GET /settlement returns `pe.status` raw — the pin_events ENUM is
// ('issued', 'verified', 'expired', 'failed') (foodgo-backend
// src/models/pinEvent.model.js). The history chips originally keyed on
// 'active'/'used', which no list response ever sends, so every settled
// ('verified') row rendered the default grey chip with the untranslated raw
// word — first visible on the history tab, the first surface to show
// non-active rows. This test pins: every real enum value gets a non-default
// tone AND resolves to a label in en, ur and ar.

jest.mock("next-intl", () => ({
  __esModule: true,
  useTranslations: () => {
    const t = (key: string) => key;
    t.has = () => true;
    return t;
  },
}));

import { settlementStatusClass } from "@/components/settlement/settlement-history";
import enAdmin from "@/i18n/messages/en/admin";
import urAdmin from "@/i18n/messages/ur/admin";
import arAdmin from "@/i18n/messages/ar/admin";

/** The backend's pin_events.status ENUM, verbatim. */
const PIN_EVENT_STATUSES = ["issued", "verified", "expired", "failed"] as const;

const DEFAULT_TONE = settlementStatusClass("something-unknown");

type Messages = { settlements: { statusBadge: Record<string, string> } };

describe("settlement status chips speak the pin_events vocabulary", () => {
  it.each(PIN_EVENT_STATUSES)("'%s' gets a deliberate (non-default) chip tone", (status) => {
    expect(settlementStatusClass(status)).not.toBe(DEFAULT_TONE);
  });

  it.each([
    ["en", enAdmin as unknown as Messages],
    ["ur", urAdmin as unknown as Messages],
    ["ar", arAdmin as unknown as Messages],
  ])("every enum value has a statusBadge label in %s", (_locale, messages) => {
    for (const status of PIN_EVENT_STATUSES) {
      const label = messages.settlements.statusBadge[status];
      expect(typeof label).toBe("string");
      expect(label!.length).toBeGreaterThan(0);
    }
  });

  it("keeps the legacy 'active'/'used' aliases mapped to the same tones", () => {
    expect(settlementStatusClass("active")).toBe(settlementStatusClass("issued"));
    expect(settlementStatusClass("used")).toBe(settlementStatusClass("verified"));
  });
});

// ─── COD settlement claim: the clearance reuses the settle-with-admin words ──
//
// Approving a claim writes, per order, a trip event
// `{ eventType: 'completed', toStatus: 'cod_settled',
//    metadata: { completionMode: 'settled_with_admin', conflictId } }`
// and sets `settlementSource` 'admin'. No new completionMode or settlement
// source exists for it, so the timeline line and the order chip must resolve
// through the EXISTING keys in every locale — a missing one would render the
// raw machine word on the one surface that explains where the cash went.
describe("a COD-claim clearance speaks the existing settlement vocabulary", () => {
  type CompletionMessages = {
    orderDetail: { tripEvents: { completion: Record<string, string> } };
  };

  it.each([
    ["en", enAdmin as unknown as CompletionMessages],
    ["ur", urAdmin as unknown as CompletionMessages],
    ["ar", arAdmin as unknown as CompletionMessages],
  ])("tripEvents.completion.settled_with_admin is labelled in %s", (_locale, messages) => {
    const label = messages.orderDetail.tripEvents.completion.settled_with_admin;
    expect(typeof label).toBe("string");
    expect(label.length).toBeGreaterThan(0);
    expect(label).not.toBe("settled_with_admin");
  });
});
