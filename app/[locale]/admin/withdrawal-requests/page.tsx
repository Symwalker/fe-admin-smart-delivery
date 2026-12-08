"use client";

// Admin queue for wallet withdrawal (cash-out) requests from riders and vendors.
// Inverse of /admin/topup-requests: marking a request done DEBITS the requester's
// wallet (cash handed over offline), rejecting closes it with no wallet change.

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowDownToLine, CheckCircle2, XCircle, Bike, Store, Search, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { BankAccountSummary } from "@/components/shared/bank-account-summary";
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
  useWithdrawalRequests,
  type WithdrawalRequest,
  type WithdrawalRequestStatus,
  type WithdrawalOwnerType,
} from "@/hooks/use-foodgo";
import { useWithdrawalsLive } from "@/hooks/use-withdrawals-live";
import { useRequesterNames } from "@/hooks/use-requester-names";
import { WithdrawalDecisionModal } from "@/components/shared/withdrawal-decision-modal";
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
const STATUS_CLASSES: Record<WithdrawalRequestStatus, string> = {
  pending: "bg-yellow-500/10 text-yellow-700 border-yellow-400/30 dark:text-yellow-400",
  done: "bg-green-500/10 text-green-700 border-green-400/30 dark:text-green-400",
  rejected: "bg-destructive/10 text-destructive border-destructive/20",
};

// ─── Owner-type chip colours ─────────────────────────────────────────────────
const OWNER_CLASSES: Record<WithdrawalOwnerType, string> = {
  rider: "bg-info/10 text-info border-info/20",
  vendor: "bg-primary/10 text-primary border-primary/20",
};

const OWNER_ICONS: Record<WithdrawalOwnerType, typeof Bike> = {
  rider: Bike,
  vendor: Store,
};

type DecisionState = {
  request: WithdrawalRequest;
  action: "done" | "reject";
} | null;

export default function WithdrawalRequestsPage() {
  const t = useTranslations("admin.withdrawal");
  const tCommon = useTranslations("admin.common");

  // Default to "all" so the admin always sees the full request history (incl.
  // approved/rejected), not an empty page when nothing is pending.
  const [statusFilter, setStatusFilter] = useState<WithdrawalRequestStatus | "all">("all");
  const [decision, setDecision] = useState<DecisionState>(null);
  const [search, setSearch] = useState("");
  // Bare YYYY-MM-DD from `<input type="date">`. The endpoint has no date params,
  // so the range is applied here — as the PKT day's boundary instants, never as
  // midnight UTC, or a same-day from/to pair would cut the day at 05:00.
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const queryStatus = statusFilter === "all" ? undefined : statusFilter;
  const { data, isLoading, isError } = useWithdrawalRequests(queryStatus);
  useWithdrawalsLive({ admin: true });

  // wallet-issues #17 — names for the UUID column. Both owner kinds appear in
  // this queue, so both lists are needed.
  const names = useRequesterNames({ vendors: true });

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
      return [
        r.ownerName ?? names.ownerName(r.ownerType, r.ownerId),
        r.ownerId,
        r.ownerType,
        t(`ownerType.${r.ownerType}`),
        r.branchName,
        r.amount,
        r.note,
        r.bankName,
        r.accountTitle,
        r.iban,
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

  function openDecision(request: WithdrawalRequest, action: "done" | "reject") {
    setDecision({ request, action });
  }

  return (
    <div className="space-y-4">
      {/* Page header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <ArrowDownToLine className="h-5 w-5 text-primary" />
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
            onValueChange={(v) => setStatusFilter(v as WithdrawalRequestStatus | "all")}
          >
            <SelectTrigger className="h-9 w-40 text-sm bg-card">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("filterAll")}</SelectItem>
              <SelectItem value="pending">{t("filterPending")}</SelectItem>
              <SelectItem value="done">{t("filterDone")}</SelectItem>
              <SelectItem value="rejected">{t("filterRejected")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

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
                <TableHead className="text-start">{t("columns.requester")}</TableHead>
                <TableHead className="text-start">{t("columns.amount")}</TableHead>
                <TableHead className="text-start">{t("columns.payout")}</TableHead>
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
                  <WithdrawalRequestRow
                    key={req.id}
                    request={req}
                    ownerName={req.ownerName ?? names.ownerName(req.ownerType, req.ownerId)}
                    statusClasses={STATUS_CLASSES}
                    ownerTypeLabel={t(`ownerType.${req.ownerType}`)}
                    markDoneLabel={t("markDoneBtn")}
                    rejectLabel={t("rejectBtn")}
                    statusLabel={t(`status.${req.status}`)}
                    onMarkDone={() => openDecision(req, "done")}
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
        <WithdrawalDecisionModal
          request={decision.request}
          requesterName={
            decision.request.ownerName ??
            names.ownerName(decision.request.ownerType, decision.request.ownerId)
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

function WithdrawalRequestRow({
  request,
  ownerName,
  statusClasses,
  ownerTypeLabel,
  markDoneLabel,
  rejectLabel,
  statusLabel,
  onMarkDone,
  onReject,
}: {
  request: WithdrawalRequest;
  /** Resolved display name, or null when only the id is knowable. */
  ownerName: string | null;
  statusClasses: Record<WithdrawalRequestStatus, string>;
  ownerTypeLabel: string;
  markDoneLabel: string;
  rejectLabel: string;
  statusLabel: string;
  onMarkDone: () => void;
  onReject: () => void;
}) {
  const isPending = request.status === "pending";
  const OwnerIcon = OWNER_ICONS[request.ownerType];

  // wallet-issues #21 — one money formatter, bound to the page locale.
  const locale = useCurrentLocale();
  const amountDisplay = formatMoney(request.amount, locale);

  return (
    <TableRow className="hover:bg-muted/30">
      {/* Requester — owner-type chip + owner id */}
      <TableCell>
        <div className="flex items-center gap-2">
          <Badge
            variant="outline"
            className={cn(
              "text-[10px] px-2 py-0.5 rounded-full inline-flex items-center gap-1",
              OWNER_CLASSES[request.ownerType]
            )}
          >
            <OwnerIcon className="h-3 w-3" />
            {ownerTypeLabel}
          </Badge>
          {/* Name over id (wallet-issues #17) — the id stays visible because
              it is what every other admin surface is keyed by. */}
          {ownerName ? (
            <div className="min-w-0">
              <p className="text-sm font-medium truncate">{ownerName}</p>
              <p className="font-mono text-[10px] text-muted-foreground truncate" dir="ltr">
                {request.ownerId}
              </p>
            </div>
          ) : (
            <span className="font-mono text-xs font-semibold" dir="ltr">
              {request.ownerId}
            </span>
          )}
        </div>
      </TableCell>

      {/* Amount — always LTR for numerics */}
      <TableCell>
        <p className="text-sm font-semibold tabular-nums" dir="ltr">
          {amountDisplay}
        </p>
      </TableCell>

      {/* Payout account (vendor requests) — falls back to the note for rider rows. */}
      <TableCell className="max-w-xs">
        <BankAccountSummary request={request} />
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
                  onMarkDone();
                }}
                className="bg-primary text-primary-foreground hover:bg-primary/90 rounded-[var(--radius-pill)] text-xs px-3"
              >
                <CheckCircle2 className="h-3.5 w-3.5 me-1" />
                {markDoneLabel}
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
