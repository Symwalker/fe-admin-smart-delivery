// Three-locale parity for the order stage clock keys (2026-10-24).
//
// Same reason as order-chats-i18n-parity.test.ts: each locale's admin.ts
// exports its own type with no cross-locale constraint, so a key missing from
// ur/ar compiles fine and only surfaces as a raw key ("columns.inStage") or a
// next-intl error on an Urdu/Arabic dispatcher's board. Placeholders must match
// too — "{time}" renamed in one locale renders the literal braces.

import enAdmin from "@/i18n/messages/en/admin";
import urAdmin from "@/i18n/messages/ur/admin";
import arAdmin from "@/i18n/messages/ar/admin";

type Messages = Record<string, unknown>;

const LOCALES: [string, Messages][] = [
  ["en", enAdmin as unknown as Messages],
  ["ur", urAdmin as unknown as Messages],
  ["ar", arAdmin as unknown as Messages],
];

const get = (obj: unknown, path: string): unknown =>
  path
    .split(".")
    .reduce<unknown>((o, k) => (o == null ? undefined : (o as Record<string, unknown>)[k]), obj);

const placeholders = (message: string): string[] =>
  [...message.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

const KEYS = [
  "orders.columns.inStage",
  "orderDetail.tripEvents.since",
  "orderDetail.tripEvents.closedAt",
  "orderDetail.tripEvents.eventType.on_route",
  "orderDetail.tripEvents.duration.lessThanMinute",
  "orderDetail.tripEvents.duration.days",
  "orderDetail.tripEvents.duration.daysHours",
  // The pre-existing duration keys the stage clock now also renders.
  "orderDetail.tripEvents.duration.minutes",
  "orderDetail.tripEvents.duration.hours",
  "orderDetail.tripEvents.duration.hoursMinutes",
];

const EXPECTED_PLACEHOLDERS: Record<string, string[]> = {
  "orderDetail.tripEvents.since": ["time"],
  "orderDetail.tripEvents.closedAt": ["time"],
  "orderDetail.tripEvents.duration.days": ["value"],
  "orderDetail.tripEvents.duration.daysHours": ["days", "hours"],
  "orderDetail.tripEvents.duration.minutes": ["value"],
  "orderDetail.tripEvents.duration.hours": ["value"],
  "orderDetail.tripEvents.duration.hoursMinutes": ["hours", "minutes"],
};

describe("order stage clock — i18n parity (en / ur / ar)", () => {
  for (const [locale, messages] of LOCALES) {
    describe(locale, () => {
      it.each(KEYS)("has a non-empty string at admin.%s", (key) => {
        const v = get(messages, key);
        expect(typeof v).toBe("string");
        expect((v as string).trim().length).toBeGreaterThan(0);
      });

      it.each(Object.keys(EXPECTED_PLACEHOLDERS))(
        "%s carries the same placeholders as the code passes",
        (key) => {
          expect(placeholders(get(messages, key) as string)).toEqual(EXPECTED_PLACEHOLDERS[key]);
        }
      );

      it("lessThanMinute has no placeholder (the clock passes no value)", () => {
        expect(
          placeholders(get(messages, "orderDetail.tripEvents.duration.lessThanMinute") as string)
        ).toEqual([]);
      });
    });
  }

  it.each([["ur"], ["ar"]])(
    "%s translates the new words rather than shipping English",
    (locale) => {
      const m = LOCALES.find(([l]) => l === locale)![1];
      for (const key of [
        "orders.columns.inStage",
        "orderDetail.tripEvents.eventType.on_route",
        "orderDetail.tripEvents.since",
        "orderDetail.tripEvents.closedAt",
      ]) {
        expect(get(m, key)).not.toBe(get(enAdmin as unknown as Messages, key));
      }
    }
  );
});
