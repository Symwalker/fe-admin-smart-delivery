"use client";

import { useState, useMemo } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { Search, ChevronRight } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/tailwindUtils/utils";
import { useOrdersList, useRidersList, useVendorsList } from "@/hooks/use-foodgo";
import { useOrderStatusLabel } from "@/components/shared/order-badges";
import { useCurrentLocale } from "@/hooks/use-current-locale";
import { useDebounce } from "@/hooks/use-debounce";

// ─── Types ───────────────────────────────────────────────────────────────────

type ResultKind = "order" | "rider" | "vendor";

type SearchResult = {
  id: string;
  kind: ResultKind;
  primary: string;
  secondary: string;
  href: string;
};

// ─── Helpers ─────────────────────────────────────────────────────────────────

function normalise(s: string): string {
  return s.toLowerCase().trim();
}

function matches(haystack: string, needle: string): boolean {
  if (!needle) return false;
  return normalise(haystack).includes(normalise(needle));
}

// ─── Result row ───────────────────────────────────────────────────────────────

function ResultRow({
  result,
  onNavigate,
}: {
  result: SearchResult;
  onNavigate: (href: string) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onNavigate(result.href)}
      className={cn(
        "w-full flex items-center gap-3 px-4 py-3 text-start",
        "hover:bg-muted/40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      )}
    >
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-foreground truncate">{result.primary}</p>
        <p className="text-xs text-muted-foreground truncate">{result.secondary}</p>
      </div>
      <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0 rtl:rotate-180" />
    </button>
  );
}

// ─── Section ──────────────────────────────────────────────────────────────────

function ResultSection({
  label,
  results,
  onNavigate,
}: {
  label: string;
  results: SearchResult[];
  onNavigate: (href: string) => void;
}) {
  if (results.length === 0) return null;
  return (
    <div>
      <div className="px-4 py-2 bg-muted/30 border-b border-border">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
          {label}
        </p>
      </div>
      <div className="divide-y divide-border">
        {results.map((r) => (
          <ResultRow key={`${r.kind}-${r.id}`} result={r} onNavigate={onNavigate} />
        ))}
      </div>
    </div>
  );
}

// ─── Page ────────────────────────────────────────────────────────────────────

export default function SearchPage() {
  const t = useTranslations("admin.search");
  // VB#7 — the order subtitle used to print the RAW status, untranslated.
  const orderStatusLabel = useOrderStatusLabel();
  const [query, setQuery] = useState("");
  const debouncedQuery = useDebounce(query, 200);
  const locale = useCurrentLocale();
  const router = useRouter();

  // All data fetched via the existing hooks — client-side filter only (Phase 1)
  const { data: ordersData } = useOrdersList({ limit: 200 });
  const { data: ridersData } = useRidersList();
  const { data: vendorsData } = useVendorsList();

  const results = useMemo<{
    orders: SearchResult[];
    riders: SearchResult[];
    vendors: SearchResult[];
  }>(() => {
    const q = debouncedQuery.trim();
    if (!q) return { orders: [], riders: [], vendors: [] };

    const orders: SearchResult[] = (ordersData?.orders ?? [])
      .filter(
        (o) =>
          matches(o.orderNumber, q) ||
          matches(o.customerName, q) ||
          matches(o.customerPhone, q) ||
          matches(o.customerAddress, q) ||
          (o.riderId ? matches(o.riderId, q) : false)
      )
      .slice(0, 10)
      .map((o) => ({
        id: o.id,
        kind: "order" as const,
        primary: `${o.orderNumber} — ${o.customerName}`,
        secondary: `${t("result.order.sublabel")} · ${orderStatusLabel(o)}`,
        href: `/${locale}/admin/orders/${o.id}`,
      }));

    const riders: SearchResult[] = (ridersData?.items ?? [])
      .filter((r) => matches(r.fullName, q) || matches(r.code, q) || matches(r.phone, q))
      .slice(0, 10)
      .map((r) => ({
        id: r.id,
        kind: "rider" as const,
        primary: r.fullName,
        secondary: `${t("result.rider.sublabel")} · ${r.code}`,
        href: `/${locale}/admin/riders/${r.id}`,
      }));

    const vendors: SearchResult[] = (vendorsData?.items ?? [])
      .filter(
        (v) => matches(v.name, q) || matches(v.code, q) || (v.phone ? matches(v.phone, q) : false)
      )
      .slice(0, 10)
      .map((v) => ({
        id: v.id,
        kind: "vendor" as const,
        primary: v.name,
        secondary: `${t("result.vendor.sublabel")} · ${v.code}`,
        href: `/${locale}/admin/vendors/${v.id}`,
      }));

    return { orders, riders, vendors };
  }, [debouncedQuery, orderStatusLabel, ordersData, ridersData, vendorsData, locale, t]);

  const hasResults =
    results.orders.length > 0 || results.riders.length > 0 || results.vendors.length > 0;

  function handleNavigate(href: string) {
    router.push(href);
  }

  return (
    <div className="max-w-2xl mx-auto space-y-6 pt-4">
      {/* Large search input */}
      <div className="relative">
        <Search className="absolute start-4 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground pointer-events-none" />
        <Input
          autoFocus
          type="search"
          placeholder={t("placeholder")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="ps-12 h-12 text-base bg-card rounded-[var(--radius)] border border-border shadow-sm"
        />
      </div>

      {/* Results area */}
      <div className="bg-card rounded-[var(--radius)] border border-border overflow-hidden">
        {!debouncedQuery.trim() ? (
          <div className="py-14 text-center text-muted-foreground text-sm px-6">
            {t("empty.noQuery")}
          </div>
        ) : !hasResults ? (
          <div className="py-14 text-center text-muted-foreground text-sm px-6">
            {t("empty.noResults", { query: debouncedQuery.trim() })}
          </div>
        ) : (
          <div className="divide-y divide-border">
            <ResultSection
              label={t("sections.orders")}
              results={results.orders}
              onNavigate={handleNavigate}
            />
            <ResultSection
              label={t("sections.riders")}
              results={results.riders}
              onNavigate={handleNavigate}
            />
            <ResultSection
              label={t("sections.vendors")}
              results={results.vendors}
              onNavigate={handleNavigate}
            />
          </div>
        )}
      </div>
    </div>
  );
}
