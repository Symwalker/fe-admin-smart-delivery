"use client";

// Phase-5 #9 — Rider onboarding review queue.
// Lists onboarding applications (default status='submitted'); each row links to
// the detail/review page. Server state via React Query (useOnboardingList).

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button/button";
import { Badge } from "@/components/ui/badge";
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
import { Breadcrumbs } from "@/components/shared/breadcrumbs";
import { cn } from "@/lib/tailwindUtils/utils";
import { useCurrentLocale } from "@/hooks/use-current-locale";
import {
  useOnboardingList,
  type OnboardingStatus,
  type OnboardingListItem,
} from "@/hooks/use-onboarding";
import { formatTenantDate } from "@/lib/dates/tenant-time";

// `changes_requested` MUST be here. It is a live round trip — the applicant is
// mid-fix — and without a filter for it those applications are invisible in
// every queue view, which is the same as losing them.
const STATUS_OPTIONS: OnboardingStatus[] = [
  "submitted",
  "changes_requested",
  "pin_issued",
  "pin_verified",
  "approved",
  "rejected",
];

function statusColor(status: OnboardingStatus): string {
  switch (status) {
    case "approved":
      return "bg-[#00AA2F]/10 text-[#00AA2F] border-[#00AA2F]/20";
    case "rejected":
      return "bg-destructive/10 text-destructive border-destructive/20";
    case "submitted":
      return "bg-warning/10 text-warning border-warning/20";
    // Not the destructive colour: changes_requested is still in play, and
    // colouring it like a rejection is how an operator abandons a live one.
    case "changes_requested":
      return "bg-primary/10 text-primary border-primary/20";
    default:
      return "bg-info/10 text-info border-info/20";
  }
}

export default function OnboardingQueuePage({ params }: { params: Promise<{ locale: string }> }) {
  void params;
  const t = useTranslations("admin.onboarding");
  const tCommon = useTranslations("admin.common");
  const locale = useCurrentLocale();
  const router = useRouter();

  const [status, setStatus] = useState<OnboardingStatus>("submitted");
  const [search, setSearch] = useState("");

  const { data, isLoading, isError } = useOnboardingList(status);

  const items = (data?.items ?? []).filter((it) =>
    search
      ? (it.fullName ?? "").toLowerCase().includes(search.toLowerCase()) ||
        it.phone.toLowerCase().includes(search.toLowerCase())
      : true
  );

  const breadcrumbItems = [
    { title: t("breadcrumb.dashboard"), link: `/${locale}/admin` },
    { title: t("breadcrumb.allRiders"), link: `/${locale}/admin/riders` },
    { title: t("breadcrumb.onboarding"), link: `/${locale}/admin/riders/onboarding` },
  ];

  return (
    <div className="space-y-4">
      <Breadcrumbs items={breadcrumbItems} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-foreground">{t("title")}</h1>
          <p className="text-sm text-muted-foreground mt-0.5">{t("subtitle")}</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
            <Input
              placeholder={t("search")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="ps-9 h-9 w-48 text-sm bg-card"
            />
          </div>
          <Select value={status} onValueChange={(v) => setStatus(v as OnboardingStatus)}>
            <SelectTrigger className="h-9 w-44 bg-card text-sm" aria-label={t("filterStatus")}>
              <SelectValue placeholder={t("filterStatus")} />
            </SelectTrigger>
            <SelectContent>
              {STATUS_OPTIONS.map((s) => (
                <SelectItem key={s} value={s}>
                  {t(`status.${s}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="bg-card rounded-[var(--radius)] border border-border overflow-hidden">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="text-start">{t("columns.phone")}</TableHead>
                <TableHead className="text-start">{t("columns.fullName")}</TableHead>
                <TableHead className="text-start">{t("columns.status")}</TableHead>
                <TableHead className="text-start">{t("columns.createdAt")}</TableHead>
                <TableHead className="text-end">{t("columns.action")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-center py-8 text-muted-foreground">
                    {tCommon("loading")}
                  </TableCell>
                </TableRow>
              ) : isError ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-center py-8 text-destructive">
                    {tCommon("error")}
                  </TableCell>
                </TableRow>
              ) : items.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-center py-8 text-muted-foreground">
                    {t("empty")}
                  </TableCell>
                </TableRow>
              ) : (
                items.map((item) => (
                  <OnboardingRow
                    key={item.id}
                    item={item}
                    statusLabel={t(`status.${item.status}`)}
                    reviewLabel={t("review")}
                    noName={t("detail.noName")}
                    onRowClick={() => router.push(`/${locale}/admin/riders/onboarding/${item.id}`)}
                  />
                ))
              )}
            </TableBody>
          </Table>
        </div>
        <div className="flex items-center justify-between px-6 py-3 border-t border-border">
          <p className="text-xs text-muted-foreground">
            {tCommon("showing", { count: items.length, total: data?.count ?? 0 })}
          </p>
        </div>
      </div>
    </div>
  );
}

function OnboardingRow({
  item,
  statusLabel,
  reviewLabel,
  noName,
  onRowClick,
}: {
  item: OnboardingListItem;
  statusLabel: string;
  reviewLabel: string;
  noName: string;
  onRowClick: () => void;
}) {
  return (
    <TableRow className="hover:bg-muted/30 cursor-pointer" onClick={onRowClick}>
      <TableCell>
        <p className="text-xs font-medium">{item.phone}</p>
      </TableCell>
      <TableCell>
        <p className="text-sm font-medium">{item.fullName ?? noName}</p>
      </TableCell>
      <TableCell>
        <Badge
          className={cn(
            "text-[10px] px-2 py-0.5 rounded-full border font-medium",
            statusColor(item.status)
          )}
        >
          {statusLabel}
        </Badge>
      </TableCell>
      <TableCell>
        <p className="text-xs text-muted-foreground">{formatTenantDate(item.createdAt)}</p>
      </TableCell>
      <TableCell className="text-end">
        <Button
          size="sm"
          variant="outline"
          onClick={(e) => {
            e.stopPropagation();
            onRowClick();
          }}
          className="rounded-[var(--radius-pill)] text-xs px-4 border-primary text-primary hover:bg-primary/10"
        >
          {reviewLabel}
        </Button>
      </TableCell>
    </TableRow>
  );
}
