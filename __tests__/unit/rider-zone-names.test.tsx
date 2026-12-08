// RiderZoneNames — the riders list "Zone" column and the rider detail "Zone"
// field. Zone ids → names from the one cached zones list; a zone-less rider
// (created before zones were compulsory) gets a visible "No zone" badge.
import React from "react";
import { render, screen } from "@testing-library/react";

jest.mock("next-intl", () => {
  const messages = { admin: require("@/i18n/messages/en/admin").default };
  const get = (obj: unknown, path: string): unknown =>
    path
      .split(".")
      .reduce<unknown>((o, k) => (o == null ? undefined : (o as Record<string, unknown>)[k]), obj);
  const useTranslations = (ns?: string) => {
    const base = ns ? get(messages, ns) : messages;
    const t = (key: string) => {
      const v = get(base, key);
      return typeof v === "string" ? v : key;
    };
    t.has = (key: string) => typeof get(base, key) === "string";
    return t;
  };
  return { __esModule: true, useTranslations };
});

let zonesData: { items: { id: string; name: string; isActive?: boolean }[] } | undefined;
jest.mock("@/hooks/use-foodgo", () => ({
  __esModule: true,
  useZonesList: () => ({ data: zonesData }),
}));

import { RiderZoneNames } from "@/components/shared/rider-zone-names";

const RWP = "f4e1092d-7ac4-4b78-b4d8-8775832332d2";
const JOHAR = "a9206bae-11a5-47b5-ba42-896c0e38ae65";

beforeEach(() => {
  zonesData = {
    items: [
      { id: RWP, name: "Rawalpindi", isActive: true },
      { id: JOHAR, name: "Gulistan-e-Johar", isActive: true },
    ],
  };
});

describe("RiderZoneNames", () => {
  it("⭐ shows the zone NAME, never the raw id", () => {
    render(<RiderZoneNames zoneIds={[RWP]} />);
    expect(screen.getByText("Rawalpindi")).toBeInTheDocument();
    expect(screen.queryByText(RWP)).not.toBeInTheDocument();
  });

  it("joins several zones in the rider's order", () => {
    render(<RiderZoneNames zoneIds={[JOHAR, RWP]} />);
    expect(screen.getByText("Gulistan-e-Johar, Rawalpindi")).toBeInTheDocument();
  });

  it.each([[[]], [null], [undefined]])(
    "⭐ a zone-less rider (%p) gets the 'No zone' badge",
    (zoneIds) => {
      render(<RiderZoneNames zoneIds={zoneIds as string[] | null | undefined} />);
      expect(screen.getByText("No zone")).toBeInTheDocument();
    }
  );

  it("a deleted zone reads 'Unknown zone', not a uuid", () => {
    render(<RiderZoneNames zoneIds={["00000000-0000-4000-8000-000000000000"]} />);
    expect(screen.getByText("Unknown zone")).toBeInTheDocument();
  });

  it("before the zones list loads it shows a placeholder, not 'Unknown zone' or a uuid", () => {
    zonesData = undefined;
    render(<RiderZoneNames zoneIds={[RWP]} />);
    expect(screen.getByText("…")).toBeInTheDocument();
    expect(screen.queryByText("Unknown zone")).not.toBeInTheDocument();
  });
});

describe("rider zone copy — en/ur/ar parity", () => {
  const locales = {
    en: require("@/i18n/messages/en/admin").default,
    ur: require("@/i18n/messages/ur/admin").default,
    ar: require("@/i18n/messages/ar/admin").default,
  };
  it.each(Object.entries(locales))(
    "%s has the column, the badge copy and the detail label",
    (_l, m) => {
      expect(typeof m.riders.columns.zone).toBe("string");
      expect(typeof m.riders.noZone).toBe("string");
      expect(typeof m.riders.unknownZone).toBe("string");
      expect(typeof m.riderDetail.info.zone).toBe("string");
      // The All Riders zone filter.
      expect(typeof m.riders.filters.zone).toBe("string");
      expect(typeof m.riders.filters.allZones).toBe("string");
    }
  );
  it("ur and ar are translated, not English copies", () => {
    for (const l of ["ur", "ar"] as const) {
      expect(locales[l].riders.noZone).not.toBe(locales.en.riders.noZone);
    }
  });
});
