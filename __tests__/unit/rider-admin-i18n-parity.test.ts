// Three-locale parity for the namespaces the rider-management surface reads:
// `admin.riderEdit`, `admin.riderDetail` and `admin.activity`.
//
// WHY: each locale's admin.ts exports its OWN `AdminMessages` type with no
// cross-locale constraint, so a key added to `en` and forgotten in `ur` or `ar`
// compiles cleanly and surfaces at RUNTIME as a next-intl error on an Urdu or
// Arabic operator's screen. Modelled on auto-assign-i18n-parity.test.ts.
//
// It caught real pre-existing drift when it was written: `ar.riderDetail` was
// missing `tabs.*`, `noRiderLabel`, `liveLabel` and `connectingLabel` — all four
// read unconditionally by app/[locale]/admin/riders/[id]/page.tsx — while
// carrying an unused `mapPlaceholder` that no rider screen has ever asked for.

import enAdmin from "@/i18n/messages/en/admin";
import urAdmin from "@/i18n/messages/ur/admin";
import arAdmin from "@/i18n/messages/ar/admin";

type Messages = Record<string, unknown>;

const LOCALES: [string, Messages][] = [
  ["en", enAdmin as unknown as Messages],
  ["ur", urAdmin as unknown as Messages],
  ["ar", arAdmin as unknown as Messages],
];

/** The namespaces this feature reads. */
// `riders` (issuePin dialog) and `onboarding` (application statuses) joined with
// PIN-less self-registration: their copy changed in all three locales at once.
const NAMESPACES = [
  "riderEdit",
  "riderDetail",
  "activity",
  "liveAlerts",
  "riders",
  "onboarding",
  // Live map part 2: the live-map pin, rider card, legend and counters
  // (components/shared/fleet-*.tsx) read admin.map.*.
  "map",
  // NOT YET "addRider": ar is missing addRider.categories.{prepaid,salaried,
  // hybrid} (pre-existing — Add Rider renders the raw key in Arabic). Add the
  // namespace here once those three keys exist; the zone keys it carries are
  // pinned per-key in "rider zones are compulsory" below meanwhile.
] as const;

function flatten(obj: unknown, prefix = ""): Record<string, string> {
  const out: Record<string, string> = {};
  if (obj == null || typeof obj !== "object") return out;
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (typeof v === "string") out[path] = v;
    else if (typeof v === "object" && v !== null) Object.assign(out, flatten(v, path));
  }
  return out;
}

/** The {placeholders} a message interpolates — order-independent. */
function placeholders(message: string): string[] {
  return [...message.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
}

function nsOf(messages: Messages, ns: string): Record<string, string> {
  return flatten(messages[ns]);
}

describe.each(NAMESPACES)("admin.%s parity across en / ur / ar", (ns) => {
  it("exists in every locale", () => {
    for (const [locale, messages] of LOCALES) {
      expect({ locale, defined: messages[ns] !== undefined }).toEqual({ locale, defined: true });
      expect(Object.keys(nsOf(messages, ns)).length).toBeGreaterThan(0);
    }
  });

  it("has identical key sets", () => {
    const expected = Object.keys(nsOf(LOCALES[0][1], ns)).sort();
    for (const [locale, messages] of LOCALES.slice(1)) {
      const actual = Object.keys(nsOf(messages, ns)).sort();
      // Named so a failure says WHICH locale and WHICH key drifted.
      expect({ locale, keys: actual }).toEqual({ locale, keys: expected });
    }
  });

  it("interpolates the same placeholders everywhere", () => {
    const enFlat = nsOf(LOCALES[0][1], ns);
    for (const [locale, messages] of LOCALES.slice(1)) {
      const flat = nsOf(messages, ns);
      for (const [key, enMessage] of Object.entries(enFlat)) {
        expect({ locale, key, tokens: placeholders(flat[key] ?? "") }).toEqual({
          locale,
          key,
          tokens: placeholders(enMessage),
        });
      }
    }
  });
});

describe("the new rider-management copy is present, not just parallel", () => {
  // Keys with no fallback path in the UI: a missing one renders the raw key.
  const REQUIRED: Record<string, string[]> = {
    riderEdit: [
      "sections.identity",
      "sections.password",
      "fields.email",
      "fields.riderId",
      "fields.riderUuid",
      "fields.loginStatus",
      "fields.lastLogin",
      "identity.copied",
      "password.confirm",
      "password.submit",
      "password.success",
      "password.signOutWarning",
      "password.noAccount",
      "password.unsavedWarning",
    ],
    riderDetail: [
      "info.email",
      "info.lastLogin",
      "info.noLoginAccount",
      "badges.duty",
      "badges.account",
      "badges.login",
      "recentChanges.title",
      "recentChanges.empty",
    ],
    activity: ["columns.changes", "noChanges", "masked", "showAll", "actorUnknown", "filters.all"],
    // Mock location: the live toast (use-rider-availability-live.ts) and the
    // nearby-riders notice on the order detail ({count} riders hidden).
    liveAlerts: ["riderMockLocation", "riderMockLocationCleared"],
    orderDetail: ["mockLocationHidden"],
    riders: ["issuePin.trigger", "issuePin.title", "issuePin.description", "issuePin.submit"],
    // Every status the backend's rider_onboardings.status enum can hold — the
    // applications table renders t(`status.${row.status}`) with no fallback.
    onboarding: [
      "status.pin_issued",
      "status.pin_verified",
      "status.submitted",
      "status.changes_requested",
      "status.approved",
      "status.rejected",
    ],
  };

  it.each(LOCALES)("%s carries every required key", (locale, messages) => {
    for (const [ns, keys] of Object.entries(REQUIRED)) {
      const flat = nsOf(messages, ns);
      for (const key of keys) {
        expect({ locale, key, present: typeof flat[key] === "string" }).toEqual({
          locale,
          key,
          present: true,
        });
      }
    }
  });

  // The password moved out of the profile form into its own action, so the copy
  // that told an operator "leave blank to keep unchanged" is not just unused —
  // it describes behaviour the page no longer has.
  const REMOVED = ["riderEdit.fields.password", "riderEdit.placeholders.password"];

  it.each(LOCALES)("%s carries no stale password-in-profile copy", (_locale, messages) => {
    const flat = flatten(messages);
    for (const key of REMOVED) {
      expect(flat[key]).toBeUndefined();
    }
  });
});

describe("mock-location copy carries its placeholders in every locale", () => {
  // The toast names WHICH rider; the notice says HOW MANY are hidden. A locale
  // that drops the token renders "Rider () is using a mock location".
  const CASES: [string, string, string[]][] = [
    ["liveAlerts", "riderMockLocation", ["code", "name"]],
    ["liveAlerts", "riderMockLocationCleared", ["code", "name"]],
    ["orderDetail", "mockLocationHidden", ["count"]],
  ];
  it.each(LOCALES)("%s", (locale, messages) => {
    for (const [ns, key, tokens] of CASES) {
      expect({ locale, ns, key, tokens: placeholders(nsOf(messages, ns)[key] ?? "") }).toEqual({
        locale,
        ns,
        key,
        tokens,
      });
    }
  });
});

describe("PIN-less self-registration — admin copy", () => {
  // A self-started applicant sits in pin_verified without ever having seen a
  // PIN, so the old "PIN Verified" label described something that never
  // happened to them; and the issue-PIN dialog must not read as the required
  // first step any more.
  it("pin_verified is not labelled as a PIN verification in English", () => {
    const flat = nsOf(enAdmin as unknown as Messages, "onboarding");
    expect(flat["status.pin_verified"]).not.toMatch(/pin/i);
  });

  it.each(LOCALES)("%s labels pin_verified differently from pin_issued", (_locale, messages) => {
    const flat = nsOf(messages, "onboarding");
    expect(flat["status.pin_verified"]).not.toEqual(flat["status.pin_issued"]);
  });

  it("the issue-PIN dialog says new applicants need no PIN", () => {
    const flat = nsOf(enAdmin as unknown as Messages, "riders");
    expect(flat["issuePin.description"]).toMatch(/no PIN needed|without a PIN|older app/i);
  });
});

describe("live map (admin.map) — the stage-ring copy is present and well-formed", () => {
  const KEYS = [
    "live",
    "connecting",
    "riderCount",
    "legend.title",
    "legend.show",
    "legend.idle",
    "legend.done",
    "legend.multi",
    "rider.noActiveOrder",
    "rider.ordersLoading",
    "rider.ordersUnavailable",
    "rider.markerAria",
    "rider.openRider",
  ];

  it.each(LOCALES)(
    "%s has a non-empty string for every key the map components read",
    (locale, messages) => {
      const flat = nsOf(messages, "map");
      for (const key of KEYS) {
        expect({
          locale,
          key,
          ok: typeof flat[key] === "string" && flat[key].trim().length > 0,
        }).toEqual({
          locale,
          key,
          ok: true,
        });
      }
    }
  );

  it.each(LOCALES)(
    "%s riderCount is an ICU plural on {count} with an `other` branch that prints the number",
    (locale, messages) => {
      const msg = nsOf(messages, "map").riderCount;
      expect(msg).toMatch(/^\{count, plural,/);
      expect(msg).toMatch(/other \{#[^}]*\}/);
    }
  );

  it.each(LOCALES)(
    "%s markerAria interpolates the rider {name} and pluralises the order {count}",
    (locale, messages) => {
      const msg = nsOf(messages, "map")["rider.markerAria"];
      // {count} is an ICU plural ("1 active order" / "2 active orders"), so a
      // plain-placeholder scan only sees {name}.
      expect(placeholders(msg)).toEqual(["name"]);
      expect(msg).toMatch(/\{count, plural,/);
      expect(msg).toMatch(/other \{#[^}]*\}/);
    }
  );
});

// Rider zones became COMPULSORY on Add Rider, the onboarding Approve dialog and
// the rider Edit page. A label still saying "(optional)" invites the operator to
// skip a field the form (and the backend: 400 zone_required) will refuse.
describe("rider zones are compulsory — no locale labels them optional", () => {
  const ZONE_LABELS: [string, string][] = [
    ["addRider", "fields.zones"],
    ["addRider", "sections.zones"],
    ["addRider", "zonesEmpty"],
    ["onboarding", "approve.zonesLabel"],
    ["onboarding", "approve.zonesEmpty"],
  ];
  const OPTIONAL = /optional|اختیاری|اختياري/i;

  it.each(LOCALES)("%s has every zone label the three surfaces read", (locale, messages) => {
    for (const [ns, key] of ZONE_LABELS) {
      const v = nsOf(messages, ns)[key];
      expect({ locale, ns, key, ok: typeof v === "string" && v.trim().length > 0 }).toEqual({
        locale,
        ns,
        key,
        ok: true,
      });
    }
  });

  it.each(LOCALES)("%s does not call the rider zone picker optional", (locale, messages) => {
    for (const [ns, key] of ZONE_LABELS.filter(([, k]) => !/zonesEmpty/.test(k))) {
      expect({ locale, key, label: nsOf(messages, ns)[key] }).toEqual({
        locale,
        key,
        label: expect.not.stringMatching(OPTIONAL),
      });
    }
  });
});
