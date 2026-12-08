// Developer Settings filters — search (vendor name / key hint), environment,
// key status and webhook state, all client-side over the one-page key list.
import type { ApiKeyItem } from "@/hooks/use-foodgo";
import {
  NO_API_KEY_FILTERS,
  filterApiKeys,
  hasApiKeyFilters,
  type ApiKeyFilters,
} from "@/lib/api-keys/filter-api-keys";

const key = (
  id: string,
  vendorId: string,
  over: Partial<Omit<ApiKeyItem, "webhook">> & {
    webhookState?: ApiKeyItem["webhook"]["state"];
  } = {}
): ApiKeyItem => {
  const { webhookState = "off", ...rest } = over;
  return {
    id,
    clientId: `c-${id}`,
    vendorId,
    environment: "live",
    status: "active",
    keyHint: `…${id}9z`,
    webhook: { state: webhookState } as ApiKeyItem["webhook"],
    ...rest,
  } as ApiKeyItem;
};

const NAMES: Record<string, string> = { v1: "Burger Hub", v2: "Pizza Point" };
const name = (id: string) => NAMES[id] ?? id;

const KEYS = [
  key("a1", "v1"),
  key("b2", "v1", { environment: "sandbox", webhookState: "failing" }),
  key("c3", "v2", { status: "suspended", webhookState: "suspended" }),
  key("d4", "v2", { environment: "sandbox", webhookState: "active" }),
];

const run = (f: Partial<ApiKeyFilters>) =>
  filterApiKeys(KEYS, { ...NO_API_KEY_FILTERS, ...f }, name).map((k) => k.id);

describe("filterApiKeys", () => {
  it("no filters → every key, in order", () => {
    expect(run({})).toEqual(["a1", "b2", "c3", "d4"]);
  });

  it("⭐ search matches the vendor NAME shown in the row, case-insensitively", () => {
    expect(run({ search: "  pizza " })).toEqual(["c3", "d4"]);
  });

  it("search matches the key hint without its leading ellipsis", () => {
    expect(run({ search: "b29Z" })).toEqual(["b2"]);
    expect(run({ search: "…" })).toEqual([]);
  });

  it("environment filter uses the wire value (sandbox = the 'Test' label)", () => {
    expect(run({ environment: "sandbox" })).toEqual(["b2", "d4"]);
    expect(run({ environment: "live" })).toEqual(["a1", "c3"]);
  });

  it("status filter", () => {
    expect(run({ status: "suspended" })).toEqual(["c3"]);
  });

  it("webhook state filter", () => {
    expect(run({ webhook: "failing" })).toEqual(["b2"]);
    expect(run({ webhook: "off" })).toEqual(["a1"]);
  });

  it("filters combine (AND)", () => {
    expect(run({ search: "burger", environment: "sandbox", webhook: "failing" })).toEqual(["b2"]);
    expect(run({ search: "burger", status: "suspended" })).toEqual([]);
  });

  it("a key with no hint and an unknown vendor is still searchable by vendor id fallback", () => {
    const keys = [key("e5", "v9", { keyHint: null })];
    expect(filterApiKeys(keys, { ...NO_API_KEY_FILTERS, search: "v9" }, name)).toHaveLength(1);
  });
});

describe("hasApiKeyFilters", () => {
  it("is false for the defaults and a whitespace-only search", () => {
    expect(hasApiKeyFilters(NO_API_KEY_FILTERS)).toBe(false);
    expect(hasApiKeyFilters({ ...NO_API_KEY_FILTERS, search: "   " })).toBe(false);
  });
  it("is true once any filter is set", () => {
    expect(hasApiKeyFilters({ ...NO_API_KEY_FILTERS, webhook: "paused" })).toBe(true);
    expect(hasApiKeyFilters({ ...NO_API_KEY_FILTERS, search: "x" })).toBe(true);
  });
});

describe("filter copy — en/ur/ar", () => {
  const locales = {
    en: require("@/i18n/messages/en/admin").default,
    ur: require("@/i18n/messages/ur/admin").default,
    ar: require("@/i18n/messages/ar/admin").default,
  };
  it.each(Object.entries(locales))("%s has every filter label", (_l, m) => {
    for (const k of [
      "search",
      "searchLabel",
      "environment",
      "allEnvironments",
      "status",
      "allStatuses",
      "webhook",
      "allWebhooks",
      "clear",
      "noMatch",
    ]) {
      expect(typeof m.apiKeys.filters[k]).toBe("string");
    }
  });
  it("ur and ar are translated, not English copies", () => {
    for (const l of ["ur", "ar"] as const) {
      expect(locales[l].apiKeys.filters.noMatch).not.toBe(locales.en.apiKeys.filters.noMatch);
    }
  });
});
