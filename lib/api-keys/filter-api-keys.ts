import type { ApiKeyItem } from "@/hooks/use-foodgo";
import type { WebhookState } from "@/validations/api-key-webhook";

/** Sentinel for "no filter" — a Radix Select item cannot carry an empty value. */
export const ALL = "all";

export type ApiKeyFilters = {
  search: string;
  environment: ApiKeyItem["environment"] | typeof ALL;
  status: ApiKeyItem["status"] | typeof ALL;
  webhook: WebhookState | typeof ALL;
};

export const NO_API_KEY_FILTERS: ApiKeyFilters = {
  search: "",
  environment: ALL,
  status: ALL,
  webhook: ALL,
};

export const hasApiKeyFilters = (f: ApiKeyFilters) =>
  f.search.trim() !== "" || f.environment !== ALL || f.status !== ALL || f.webhook !== ALL;

/**
 * Developer Settings filters. The list endpoint returns every key in one page,
 * so filtering is client-side. Search matches the vendor's NAME (what the
 * admin sees in the row, resolved by the caller) or the key hint — the hint
 * arrives as `…abcd`, so the ellipsis is ignored and "abcd" finds it.
 */
export function filterApiKeys(
  keys: ApiKeyItem[],
  f: ApiKeyFilters,
  vendorName: (vendorId: string) => string
): ApiKeyItem[] {
  const q = f.search.trim().toLowerCase();
  return keys.filter((k) => {
    if (f.environment !== ALL && k.environment !== f.environment) return false;
    if (f.status !== ALL && k.status !== f.status) return false;
    if (f.webhook !== ALL && k.webhook.state !== f.webhook) return false;
    if (q) {
      const hint = (k.keyHint ?? "").replace(/^…/, "").toLowerCase();
      if (!vendorName(k.vendorId).toLowerCase().includes(q) && !hint.includes(q)) return false;
    }
    return true;
  });
}
