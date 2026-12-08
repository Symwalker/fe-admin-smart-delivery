"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter, useSearchParams } from "next/navigation";
import { Bike, CheckCircle2, Store, Wallet, X, XCircle, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  useTopupRequests,
  topupOwnerOf,
  type TopupOwnerType,
  type TopupRequest,
  type TopupRequestStatus,
} from "@/hooks/use-foodgo";
import { useRequesterNames } from "@/hooks/use-requester-names";
import { TopupDecisionModal } from "@/components/shared/topup-decision-modal";
import { cn } from "@/lib/tailwindUtils/utils";
import {
  formatTenantDate,
  formatTenantDateTime,
  tenantDayEndMs,
  tenantDayStartMs,
} from "@/lib/dates/tenant-time";
import { formatMoney } from "@/lib/money/money";
import { useCurrentLocale } from "@/hooks/use-current-locale";

// ─── Status badge colours ────────────────────────────────────────────────────
const STATUS_CLASSES: Record<TopupRequestStatus, string> = {
  pending: "bg-yellow-500/10 text-yellow-700 border-yellow-400/30 dark:text-yellow-400",
  approved: "bg-green-500/10 text-green-700 border-green-400/30 dark:text-green-400",
  rejected: "bg-destructive/10 text-destructive border-destructive/20",
};

type DecisionState = {
  request: TopupRequest;
  action: "approve" | "reject";
} | null;

// Owner-type chip, lifted verbatim from admin/withdrawal-requests so the two
// money queues look identical. This is not decoration: an admin is releasing
// real money, and a RIDER top-up credits a personal wallet while a VENDOR one
// credits a branch's payable. Telling them apart at a glance is the point.
const OWNER_CLASSES: Record<TopupOwnerType, string> = {
  rider: "bg-info/10 text-info border-info/20",
  vendor: "bg-primary/10 text-primary border-primary/20",
};

const OWNER_ICONS: Record<TopupOwnerType, typeof Bike> = {
  rider: Bike,
  vendor: Store,
};

export default function TopupRequestsPage() {
  const t = useTranslations("admin.topup");
  const tCommon = useTranslations("admin.common");
  const router = useRouter();
  const locale = useCurrentLocale();

  // Default to "all" so the admin always sees the full request history (incl.
  // approved/rejected). Defaulting to "pending" made the page look empty
  // whenever there were no pending requests, even though history existed.
  const [statusFilter, setStatusFilter] = useState<TopupRequestStatus | "all">("all");
  const [decision, setDecision] = useState<DecisionState>(null);
  const [search, setSearch] = useState("");
  // Bare YYYY-MM-DD from `<input type="date">`. The endpoint has no date params,
  // so the range is applied here — as the PKT day's boundary instants, never as
  // midnight UTC, or a same-day from/to pair would cut the day at 05:00.
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  // ?riderId= scopes the queue to one rider — this is where the rider-detail
  // E-Wallet card's "Top Up" control lands (wallet-issues #16). The filter is
  // applied SERVER-side (the endpoint already declares it), not by slicing a
  // page of results client-side.
  const searchParams = useSearchParams();
  const riderIdFilter = searchParams.get("riderId") ?? undefined;

  const queryStatus = statusFilter === "all" ? undefined : statusFilter;
  const { data, isLoading, isError } = useTopupRequests(queryStatus, riderIdFilter);

  // wallet-issues #17 — names for the UUID column, server value first.
  // vendors: true — the queue is no longer rider-only, so a vendor row needs a
  // name too. The old comment on useRequesterNames said the top-up queue "does
  // not pay for a vendor fetch"; that stopped being true when vendors could
  // file top-ups.
  const names = useRequesterNames({ vendors: true });
  // One place that applies the legacy fallback, used by every render below.
  const ownerNameOf = (r: TopupRequest) => {
    const { ownerType, ownerId } = topupOwnerOf(r);
    return ownerId ? names.ownerName(ownerType, ownerId) : null;
  };

  // Search runs over the rows already loaded for the chosen status — every
  // field an operator can see in the table, plus the decision note.
  const rows = useMemo(() => {
    const all = data?.rows ?? [];
    const q = search.trim().toLowerCase();
    const fromMs = tenantDayStartMs(dateFrom);
    const toMs = tenantDayEndMs(dateTo);
    return all.filter((r) => {
      if (fromMs !== null || toMs !== null) {
        const at = new Date(r.requestedAt).getTime();
        if (fromMs !== null && at < fromMs) return false;
        if (toMs !== null && at > toMs) return false;
      }
      if (!q) return true;
      const { ownerType, ownerId } = topupOwnerOf(r);
      return [
        r.ownerName ?? r.riderName ?? (ownerId ? names.ownerName(ownerType, ownerId) : null),
        ownerId,
        ownerType,
        t(`ownerType.${ownerType}`),
        r.branchName,
        r.amount,
        r.note,
        r.decisionNote,
        r.status,
        t(`status.${r.status}`),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [data?.rows, search, dateFrom, dateTo, names, t]);

  function openDecision(request: TopupRequest, action: "approve" | "reject") {
    setDecision({ request, action });
  }

  return (
    <div className="space-y-4">
      {/* Page header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Wallet className="h-5 w-5 text-primary" />
          <h1 className="text-xl font-bold text-foreground">{t("title")}</h1>
          {statusFilter === "pending" && (data?.count ?? 0) > 0 && (
            <Badge className="bg-yellow-500/10 text-yellow-700 border-yellow-400/30 dark:text-yellow-400 text-[10px] px-1.5 py-0 h-5 rounded-full">
              {data!.count}
            </Badge>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
            <Input
              placeholder={tCommon("search")}
              aria-label={tCommon("search")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="ps-9 h-9 w-48 text-sm bg-card"
            />
          </div>

          <Input
            type="date"
            value={dateFrom}
            max={dateTo || undefined}
            onChange={(e) => setDateFrom(e.target.value)}
            aria-label={t("dateFrom")}
            title={t("dateFrom")}
            className="h-9 w-36 text-sm bg-card"
          />
          <Input
            type="date"
            value={dateTo}
            min={dateFrom || undefined}
            onChange={(e) => setDateTo(e.target.value)}
            aria-label={t("dateTo")}
            title={t("dateTo")}
            className="h-9 w-36 text-sm bg-card"
          />
          {(dateFrom || dateTo) && (
            <Button
              size="sm"
              variant="ghost"
              className="h-9 gap-1 text-xs"
              onClick={() => {
                setDateFrom("");
                setDateTo("");
              }}
            >
              <X className="h-3.5 w-3.5" />
              {t("clearDates")}
            </Button>
          )}

          {/* Status filter */}
          <Select
            value={statusFilter}
            onValueChange={(v) => setStatusFilter(v as TopupRequestStatus | "all")}
          >
            <SelectTrigger className="h-9 w-40 text-sm bg-card">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("filterAll")}</SelectItem>
              <SelectItem value="pending">{t("filterPending")}</SelectItem>
              <SelectItem value="approved">{t("filterApproved")}</SelectItem>
              <SelectItem value="rejected">{t("filterRejected")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Rider scope chip — shown only when the page was entered from a rider's
          E-Wallet card, with a one-click way back to the whole queue. */}
      {riderIdFilter && (
        <div className="flex items-center gap-2 text-sm bg-primary/5 rounded-[var(--radius)] border border-primary/20 px-4 py-2.5">
          <span className="text-muted-foreground">{t("filteredByRider")}</span>
          <span className="font-medium text-foreground truncate">
            {names.riderName(riderIdFilter) ?? riderIdFilter}
          </span>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 gap-1 text-xs ms-auto"
            onClick={() => router.replace(`/${locale}/admin/topup-requests`)}
          >
            <X className="h-3.5 w-3.5" />
            {t("clearRiderFilter")}
          </Button>
        </div>
      )}

      {/* Helper note */}
      <p className="text-sm text-muted-foreground bg-muted/30 rounded-[var(--radius)] border border-border px-4 py-2.5">
        {t("helperNote")}
      </p>

      {/* Table */}
      <div className="bg-card rounded-[var(--radius)] border border-border overflow-hidden">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="text-start">{t("columns.rider")}</TableHead>
                <TableHead className="text-start">{t("columns.amount")}</TableHead>
                <TableHead className="text-start">{t("columns.note")}</TableHead>
                <TableHead className="text-start">{t("columns.status")}</TableHead>
                <TableHead className="text-start">{t("columns.requestedAt")}</TableHead>
                <TableHead className="text-end">{t("columns.action")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                    {tCommon("loading")}
                  </TableCell>
                </TableRow>
              ) : isError ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-8 text-destructive">
                    {tCommon("error")}
                  </TableCell>
                </TableRow>
              ) : rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                    {t("empty")}
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((req) => (
                  <TopupRequestRow
                    key={req.id}
                    request={req}
                    riderName={req.ownerName ?? req.riderName ?? ownerNameOf(req)}
                    ownerTypeLabel={t(`ownerType.${topupOwnerOf(req).ownerType}`)}
                    statusClasses={STATUS_CLASSES}
                    approveLabel={t("approveBtn")}
                    rejectLabel={t("rejectBtn")}
                    statusLabel={t(`status.${req.status}`)}
                    onApprove={() => openDecision(req, "approve")}
                    onReject={() => openDecision(req, "reject")}
                  />
                ))
              )}
            </TableBody>
          </Table>
        </div>

        {/* Pagination footer */}
        <div className="flex items-center justify-between px-6 py-3 border-t border-border">
          <p className="text-xs text-muted-foreground">
            {rows.length} / {data?.count ?? 0}
          </p>
        </div>
      </div>

      {/* Decision modal */}
      {decision && (
        <TopupDecisionModal
          request={decision.request}
          requesterName={
            decision.request.ownerName ??
            decision.request.riderName ??
            ownerNameOf(decision.request)
          }
          action={decision.action}
          open={!!decision}
          onOpenChange={(open) => {
            if (!open) setDecision(null);
          }}
          onDone={() => setDecision(null)}
        />
      )}
    </div>
  );
}

// ─── Row component ────────────────────────────────────────────────────────────

function TopupRequestRow({
  request,
  riderName,
  ownerTypeLabel,
  statusClasses,
  approveLabel,
  rejectLabel,
  statusLabel,
  onApprove,
  onReject,
}: {
  request: TopupRequest;
  /** Resolved display name, or null when only the id is knowable. */
  riderName: string | null;
  /** Localised "Rider" / "Vendor" for the owner chip. */
  ownerTypeLabel: string;
  statusClasses: Record<TopupRequestStatus, string>;
  approveLabel: string;
  rejectLabel: string;
  statusLabel: string;
  onApprove: () => void;
  onReject: () => void;
}) {
  const isPending = request.status === "pending";

  // wallet-issues #21 — one money formatter, bound to the page locale.
  const locale = useCurrentLocale();
  const amountDisplay = formatMoney(request.amount, locale);

  return (
    <TableRow className="hover:bg-muted/30">
      {/* Rider — name over id (wallet-issues #17). The id stays visible: it is
          what the rest of the admin is keyed by, and an id that resolves to no
          name is exactly the signal an operator needs. */}
      <TableCell>
        {/* WHICH KIND of owner — a rider wallet or a vendor branch payable. */}
        <Badge
          variant="outline"
          className={cn(
            "mb-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium",
            OWNER_CLASSES[topupOwnerOf(request).ownerType]
          )}
        >
          {(() => {
            const Icon = OWNER_ICONS[topupOwnerOf(request).ownerType];
            return <Icon className="h-3 w-3 shrink-0" />;
          })()}
          {ownerTypeLabel}
        </Badge>
        {riderName ? (
          <div className="min-w-0">
            <p className="text-sm font-medium truncate">{riderName}</p>
            <p className="font-mono text-[10px] text-muted-foreground truncate" dir="ltr">
              {topupOwnerOf(request).ownerId ?? "—"}
            </p>
            {/* Which branch balance this credits. A multi-branch vendor picks
                one, and approving sends the money there — the admin needs to
                see it before the click, not after. */}
            {request.branchName && (
              <p className="text-[10px] text-muted-foreground truncate">{request.branchName}</p>
            )}
          </div>
        ) : (
          <p className="font-mono text-xs font-semibold" dir="ltr">
            {topupOwnerOf(request).ownerId ?? "—"}
          </p>
        )}
      </TableCell>

      {/* Amount — always LTR for numerics */}
      <TableCell>
        <p className="text-sm font-semibold tabular-nums" dir="ltr">
          {amountDisplay}
        </p>
      </TableCell>

      {/* Note */}
      <TableCell className="max-w-xs">
        <p className="text-xs text-muted-foreground truncate">{request.note ?? "—"}</p>
      </TableCell>

      {/* Status badge */}
      <TableCell>
        <Badge
          variant="outline"
          className={cn("text-[10px] px-2 py-0.5 rounded-full", statusClasses[request.status])}
        >
          {statusLabel}
        </Badge>
      </TableCell>

      {/* Requested at */}
      <TableCell>
        <p className="text-xs text-muted-foreground" dir="ltr">
          {formatTenantDateTime(request.requestedAt)}
        </p>
      </TableCell>

      {/* Actions */}
      <TableCell className="text-end">
        <div className="flex items-center justify-end gap-2">
          {isPending ? (
            <>
              <Button
                size="sm"
                onClick={(e) => {
                  e.stopPropagation();
                  onApprove();
                }}
                className="bg-primary text-primary-foreground hover:bg-primary/90 rounded-[var(--radius-pill)] text-xs px-3"
              >
                <CheckCircle2 className="h-3.5 w-3.5 me-1" />
                {approveLabel}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={(e) => {
                  e.stopPropagation();
                  onReject();
                }}
                className="border-destructive/40 text-destructive hover:bg-destructive/10 rounded-[var(--radius-pill)] text-xs px-3"
              >
                <XCircle className="h-3.5 w-3.5 me-1" />
                {rejectLabel}
              </Button>
            </>
          ) : (
            <span className="text-xs text-muted-foreground">
              {request.decidedAt ? formatTenantDate(request.decidedAt) : "—"}
            </span>
          )}
        </div>
      </TableCell>
    </TableRow>
  );
}
