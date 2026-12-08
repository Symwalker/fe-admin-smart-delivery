"use client";

// app/[locale]/admin/conflicts/page.tsx
// Conflict ticket inbox (Feature #8). Separate from /admin/conflicted (which is
// COD-conflict order STATUS based). This is the ticket surface backed by the
// /api/v1/conflict module. Status tabs filter the list; a row opens the detail.

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { HandCoins, ShieldAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/tailwindUtils/utils";
import {
  useConflictsList,
  useConflictsLive,
  type Conflict,
  type ConflictStatus,
} from "@/hooks/use-conflicts";
import { useChatUnread } from "@/hooks/use-chat-unread";
import { conflictStatusBadgeClass } from "@/components/shared/conflict-status-control";
import { useCurrentLocale } from "@/hooks/use-current-locale";
import { useDebounce } from "@/hooks/use-debounce";
import {
  ChatFilterBar,
  EMPTY_CHAT_FILTER,
  type ChatFilterValue,
} from "@/components/shared/chat-filter-bar";
import { formatTenantDateTime, tenantDayEndMs, tenantDayStartMs } from "@/lib/dates/tenant-time";
import { useCurrentActor } from "@/hooks/use-current-actor";
import { canRaiseCodSettlement, isCodSettlementClaim } from "@/lib/conflicts/cod-settlement";
import { formatMoneyWithCurrency, isolateLtr } from "@/lib/money/money";
import { RaiseCodSettlementDialog } from "@/components/shared/raise-cod-settlement-dialog";

// Status tab order. "all" shows everything; the rest map 1:1 to a status filter.
const STATUS_TABS = ["all", "open", "pending", "in_process", "closed"] as const;
type StatusTab = (typeof STATUS_TABS)[number];

function categoryBadgeClass(category: string): string {
  switch (category) {
    case "payment":
      return "bg-warning/10 text-warning border-warning/20";
    case "damaged_item":
    case "wrong_item":
      return "bg-[#F15922]/10 text-[#F15922] border-[#F15922]/20";
    case "rider_behavior":
    case "vendor_behavior":
      return "bg-[#CF2121]/10 text-[#CF2121] border-[#CF2121]/20";
    case "cod_settlement":
      return "bg-info/10 text-info border-info/20";
    default:
      return "bg-muted text-muted-foreground border-border";
  }
}

export default function ConflictsPage() {
  const t = useTranslations("vendor.conflicts");
  const tClaim = useTranslations("vendor.codClaim");
  const tCommon = useTranslations("admin.common");
  const locale = useCurrentLocale();
  const router = useRouter();

  // Owner only — a sub-user would be refused 403 forbidden_role.
  const canClaim = canRaiseCodSettlement(useCurrentActor());
  const [raiseOpen, setRaiseOpen] = useState(false);

  const [tab, setTab] = useState<StatusTab>("all");
  // VB#3 — the free-text box already existed; the date range is new, and the
  // whole thing now lives in the shared ChatFilterBar so the conflict list,
  // support inbox and unified inbox cannot drift apart.
  const [chatFilter, setChatFilter] = useState<ChatFilterValue>(EMPTY_CHAT_FILTER);
  const debouncedFilter = useDebounce(chatFilter, 300);

  // Keep all conflict surfaces live (list invalidates on conflict.created/updated).
  useConflictsLive();

  const statusParam: ConflictStatus | undefined = tab === "all" ? undefined : tab;
  const { data, isLoading, isError } = useConflictsList(statusParam ? { status: statusParam } : {});

  // Per-conversation unread map → drives the "unread" column dot.
  const { byConversation } = useChatUnread();

  const items = useMemo(() => {
    const list = data?.items ?? [];
    const q = debouncedFilter.q.trim().toLowerCase();
    // The picked day is a PKT calendar day (the business day), not the browser's
    // — resolving it locally made this re-filter hide rows the server had
    // legitimately returned whenever the admin's machine wasn't set to PKT.
    const from = tenantDayStartMs(debouncedFilter.dateFrom);
    // dateTo is an inclusive day, so compare against the end of it.
    const to = tenantDayEndMs(debouncedFilter.dateTo);
    if (!q && from === null && to === null) return list;

    return list.filter((c) => {
      if (q) {
        // orderNumber IS the Trip ID (field-contracts.md, "Order / trip identifiers").
        // A COD claim has no Trip ID — it is found by its rider instead.
        const haystack = [c.orderNumber, c.riderName, c.category, c.description]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      if (from !== null || to !== null) {
        const stamp = new Date(c.createdAt).getTime();
        if (Number.isNaN(stamp)) return false;
        if (from !== null && stamp < from) return false;
        if (to !== null && stamp > to) return false;
      }
      return true;
    });
  }, [data?.items, debouncedFilter]);

  const categoryLabel = (category: string) =>
    t.has(`category.${category}`) ? t(`category.${category}`) : category.replace(/_/g, " ");
  const roleLabel = (role: string) =>
    t.has(`raisedByRole.${role}`) ? t(`raisedByRole.${role}`) : role;
  const statusLabel = (status: string) =>
    t.has(`status.${status}`) ? t(`status.${status}`) : status.replace(/_/g, " ");

  return (
    <div className="space-y-4">
      {/* Page header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-5 w-5 text-[#CF2121]" />
          <h1 className="text-xl font-bold text-foreground">{t("title")}</h1>
          {(data?.count ?? 0) > 0 && (
            <Badge className="bg-[#CF2121]/10 text-[#CF2121] border-[#CF2121]/20 text-[10px] px-1.5 py-0 h-5 rounded-full">
              {data!.count}
            </Badge>
          )}
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <ChatFilterBar
            value={chatFilter}
            onChange={setChatFilter}
            className="w-full sm:w-80"
            searchPlaceholder={tCommon("search")}
          />
          {canClaim && (
            <Button
              size="sm"
              onClick={() => setRaiseOpen(true)}
              className="h-9 gap-1.5 rounded-[var(--radius-pill)] bg-primary text-primary-foreground hover:bg-primary/90"
            >
              <HandCoins className="h-4 w-4" />
              {tClaim("raiseButton")}
            </Button>
          )}
        </div>
      </div>

      {canClaim && (
        <RaiseCodSettlementDialog
          open={raiseOpen}
          onOpenChange={setRaiseOpen}
          onRaised={(conflict) => router.push(`/${locale}/vendor/conflicts/${conflict.id}`)}
        />
      )}

      {/* Helper note */}
      <p className="text-sm text-muted-foreground bg-muted/30 rounded-[var(--radius)] border border-border px-4 py-2.5">
        {t("helperNote")}
      </p>

      {/* Status tabs */}
      <Tabs value={tab} onValueChange={(v) => setTab(v as StatusTab)}>
        <TabsList>
          {STATUS_TABS.map((s) => (
            <TabsTrigger key={s} value={s}>
              {s === "all" ? t("tabs.all") : statusLabel(s)}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      {/* Table */}
      <div className="bg-card rounded-[var(--radius)] border border-border overflow-hidden">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="text-start">{t("columns.orderNumber")}</TableHead>
                <TableHead className="text-start">{t("columns.raisedBy")}</TableHead>
                <TableHead className="text-start">{t("detail.rider")}</TableHead>
                <TableHead className="text-start">{t("columns.category")}</TableHead>
                <TableHead className="text-start">{t("columns.status")}</TableHead>
                <TableHead className="text-start">{t("columns.createdAt")}</TableHead>
                <TableHead className="text-center">{t("columns.unread")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                    {tCommon("loading")}
                  </TableCell>
                </TableRow>
              ) : isError ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-8 text-destructive">
                    {tCommon("error")}
                  </TableCell>
                </TableRow>
              ) : items.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                    {t("empty")}
                  </TableCell>
                </TableRow>
              ) : (
                items.map((conflict) => (
                  <ConflictRow
                    key={conflict.id}
                    conflict={conflict}
                    unreadCount={byConversation[conflict.conversationId] ?? 0}
                    unreadLabel={t("unreadLabel")}
                    statusLabelText={statusLabel(conflict.status)}
                    categoryLabelText={categoryLabel(conflict.category)}
                    roleLabelText={roleLabel(conflict.raisedByRole)}
                    claimLabelText={
                      isCodSettlementClaim(conflict) && conflict.codSettlement
                        ? tClaim("listLabel", {
                            amount: isolateLtr(
                              formatMoneyWithCurrency(conflict.codSettlement.claimAmount, locale)
                            ),
                          })
                        : null
                    }
                    onOpen={() => router.push(`/${locale}/vendor/conflicts/${conflict.id}`)}
                  />
                ))
              )}
            </TableBody>
          </Table>
        </div>

        {/* Footer count */}
        <div className="flex items-center justify-between px-6 py-3 border-t border-border">
          <p className="text-xs text-muted-foreground">
            {items.length} / {data?.count ?? 0}
          </p>
        </div>
      </div>
    </div>
  );
}

function ConflictRow({
  conflict,
  unreadCount,
  unreadLabel,
  statusLabelText,
  categoryLabelText,
  roleLabelText,
  claimLabelText,
  onOpen,
}: {
  conflict: Conflict;
  unreadCount: number;
  unreadLabel: string;
  statusLabelText: string;
  categoryLabelText: string;
  roleLabelText: string;
  /** Set on a COD settlement claim — it has no Trip ID to show. */
  claimLabelText: string | null;
  onOpen: () => void;
}) {
  return (
    <TableRow className="hover:bg-muted/30 cursor-pointer" onClick={onOpen}>
      {/* Order # — or, for a COD claim (no order), the claimed amount */}
      <TableCell>
        {claimLabelText ? (
          <p className="text-xs font-semibold">{claimLabelText}</p>
        ) : conflict.orderNumber ? (
          <p className="font-mono text-xs font-semibold" dir="ltr">
            #{conflict.orderNumber}
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">—</p>
        )}
        <p className="text-xs text-muted-foreground mt-0.5 truncate max-w-[200px]">
          {conflict.description}
        </p>
      </TableCell>

      {/* Raised by role */}
      <TableCell>
        <span className="text-xs font-medium text-foreground capitalize">{roleLabelText}</span>
      </TableCell>

      {/* Rider Name */}
      <TableCell>
        <span className="text-xs text-muted-foreground truncate block max-w-[150px]">
          {conflict.riderName || "—"}
        </span>
      </TableCell>

      {/* Category */}
      <TableCell>
        <Badge
          variant="outline"
          className={cn("text-[10px] font-normal", categoryBadgeClass(conflict.category))}
        >
          {categoryLabelText}
        </Badge>
      </TableCell>

      {/* Status */}
      <TableCell>
        <Badge
          className={cn(
            "text-[10px] px-2 py-0.5 rounded-full border font-medium",
            conflictStatusBadgeClass(conflict.status)
          )}
        >
          {statusLabelText}
        </Badge>
      </TableCell>

      {/* Created at — LTR for the date/number */}
      <TableCell>
        <span className="text-xs text-muted-foreground tabular-nums" dir="ltr">
          {formatTenantDateTime(conflict.createdAt)}
        </span>
      </TableCell>

      {/* Unread indicator */}
      <TableCell className="text-center">
        {unreadCount > 0 ? (
          <span
            aria-label={`${unreadCount} ${unreadLabel}`}
            className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground tabular-nums"
            dir="ltr"
          >
            {unreadCount}
          </span>
        ) : (
          <span className="text-muted-foreground/40">—</span>
        )}
      </TableCell>
    </TableRow>
  );
}
