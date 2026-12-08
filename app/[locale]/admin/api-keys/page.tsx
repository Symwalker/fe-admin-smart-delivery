"use client";

import { useTranslations } from "next-intl";
import {
  useApiKeysList,
  useVendorsList,
  useUpdateApiKeyStatus,
  type ApiKeyItem,
} from "@/hooks/use-foodgo";
import { Button } from "@/components/ui/button/button";
import { ListChecks, MoreHorizontal, Plus, Search, Webhook, X } from "lucide-react";
import { useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { WEBHOOK_STATES } from "@/validations/api-key-webhook";
import {
  ALL,
  NO_API_KEY_FILTERS,
  filterApiKeys,
  hasApiKeyFilters,
  type ApiKeyFilters,
} from "@/lib/api-keys/filter-api-keys";
import { GenerateKeyModal } from "./components/generate-key-modal";
import { KeyRevealModal } from "./components/key-reveal-modal";
import { WebhookSettingsSheet } from "./components/webhook-settings-sheet";
import { WebhookDeliveriesSheet } from "./components/webhook-deliveries-sheet";
import { WebhookStateBadge } from "./components/webhook-health-summary";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export default function ApiKeysPage() {
  const t = useTranslations("admin.apiKeys");
  const tWebhook = useTranslations("admin.apiKeys.webhook");
  const [isGenerateOpen, setIsGenerateOpen] = useState(false);
  const [revealedKey, setRevealedKey] = useState<string | null>(null);
  const [configuring, setConfiguring] = useState<ApiKeyItem | null>(null);
  const [viewingLog, setViewingLog] = useState<ApiKeyItem | null>(null);
  const [filters, setFilters] = useState<ApiKeyFilters>(NO_API_KEY_FILTERS);
  const setFilter = <K extends keyof ApiKeyFilters>(key: K, value: ApiKeyFilters[K]) =>
    setFilters((f) => ({ ...f, [key]: value }));

  const { data: apiKeys, isLoading } = useApiKeysList();
  const { data: vendorsData } = useVendorsList();
  const updateStatusMutation = useUpdateApiKeyStatus();

  const getVendorName = (vendorId: string) => {
    return vendorsData?.items.find((v) => v.id === vendorId)?.name || vendorId;
  };

  const visibleKeys = useMemo(
    () => filterApiKeys(apiKeys ?? [], filters, getVendorName),
    // getVendorName only reads vendorsData.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [apiKeys, filters, vendorsData]
  );
  const filtering = hasApiKeyFilters(filters);

  // The sheets read the LIVE row from the list, so the badge, pause state and
  // health strip they show stay current while the list polls behind them.
  const live = (key: ApiKeyItem | null) =>
    key ? (apiKeys?.find((k) => k.id === key.id) ?? key) : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-foreground">{t("title")}</h1>
        <Button
          size="sm"
          className="h-9 gap-2 bg-primary text-primary-foreground hover:bg-primary/90 rounded-[var(--radius-pill)]"
          onClick={() => setIsGenerateOpen(true)}
        >
          <Plus className="h-4 w-4" />
          {t("generateKey")}
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
          <Input
            placeholder={t("filters.search")}
            aria-label={t("filters.searchLabel")}
            value={filters.search}
            onChange={(e) => setFilter("search", e.target.value)}
            className="ps-9 h-9 w-56 text-sm bg-card"
          />
        </div>
        <Select
          value={filters.environment}
          onValueChange={(v) => setFilter("environment", v as ApiKeyFilters["environment"])}
        >
          <SelectTrigger className="h-9 w-44 text-sm bg-card" aria-label={t("filters.environment")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>{t("filters.allEnvironments")}</SelectItem>
            <SelectItem value="live">{t("envLive")}</SelectItem>
            <SelectItem value="sandbox">{t("envTest")}</SelectItem>
          </SelectContent>
        </Select>
        <Select
          value={filters.status}
          onValueChange={(v) => setFilter("status", v as ApiKeyFilters["status"])}
        >
          <SelectTrigger className="h-9 w-40 text-sm bg-card" aria-label={t("filters.status")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>{t("filters.allStatuses")}</SelectItem>
            <SelectItem value="active">{t("statusActive")}</SelectItem>
            <SelectItem value="suspended">{t("statusSuspended")}</SelectItem>
          </SelectContent>
        </Select>
        <Select
          value={filters.webhook}
          onValueChange={(v) => setFilter("webhook", v as ApiKeyFilters["webhook"])}
        >
          <SelectTrigger className="h-9 w-40 text-sm bg-card" aria-label={t("filters.webhook")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>{t("filters.allWebhooks")}</SelectItem>
            {WEBHOOK_STATES.map((s) => (
              <SelectItem key={s} value={s}>
                {tWebhook(`state.${s}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {filtering ? (
          <Button
            size="sm"
            variant="ghost"
            className="h-9 gap-1"
            onClick={() => setFilters(NO_API_KEY_FILTERS)}
          >
            <X className="h-4 w-4" aria-hidden />
            {t("filters.clear")}
          </Button>
        ) : null}
      </div>

      <div className="bg-card rounded-[var(--radius)] border border-border overflow-hidden">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead scope="col" className="text-start">
                  {t("columns.vendorName")}
                </TableHead>
                <TableHead scope="col" className="text-start">
                  {t("columns.environment")}
                </TableHead>
                <TableHead scope="col" className="text-start">
                  {t("columns.prefix")}
                </TableHead>
                <TableHead scope="col" className="text-start">
                  {t("columns.status")}
                </TableHead>
                <TableHead scope="col" className="text-start">
                  {tWebhook("column")}
                </TableHead>
                <TableHead scope="col" className="text-end">
                  {t("columns.action")}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                    {t("loading")}
                  </TableCell>
                </TableRow>
              ) : visibleKeys.length > 0 ? (
                visibleKeys.map((key) => (
                  <TableRow key={key.id}>
                    <TableCell className="font-medium">{getVendorName(key.vendorId)}</TableCell>
                    <TableCell>
                      <Badge variant={key.environment === "live" ? "default" : "secondary"}>
                        {key.environment === "live" ? t("envLive") : t("envTest")}
                      </Badge>
                    </TableCell>
                    {/* keyHint already arrives as `…abcd` — no second ellipsis. */}
                    <TableCell className="font-mono text-xs" dir="ltr">
                      {key.keyHint ?? "—"}
                    </TableCell>
                    <TableCell>
                      <Badge variant={key.status === "active" ? "default" : "destructive"}>
                        {key.status === "active" ? t("statusActive") : t("statusSuspended")}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <button
                        type="button"
                        className="rounded-md focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                        onClick={() => setConfiguring(key)}
                        aria-label={tWebhook("configure")}
                      >
                        <WebhookStateBadge state={key.webhook.state} />
                      </button>
                      {key.webhook.pending > 0 ? (
                        <span className="ms-2 text-xs text-muted-foreground tabular-nums">
                          {tWebhook("backlog", { count: key.webhook.pending })}
                        </span>
                      ) : null}
                    </TableCell>
                    <TableCell className="text-end">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 w-7 p-0"
                            aria-label={t("moreActions")}
                          >
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => setConfiguring(key)}>
                            <Webhook className="h-4 w-4" aria-hidden />
                            {tWebhook("configure")}
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => setViewingLog(key)}>
                            <ListChecks className="h-4 w-4" aria-hidden />
                            {tWebhook("deliveryLog")}
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            className={key.status === "active" ? "text-destructive" : undefined}
                            disabled={updateStatusMutation.isPending}
                            onClick={() =>
                              updateStatusMutation.mutate({
                                clientId: key.clientId,
                                status: key.status === "active" ? "suspended" : "active",
                              })
                            }
                          >
                            {key.status === "active" ? t("deactivate") : t("activate")}
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                    {filtering && apiKeys && apiKeys.length > 0 ? t("filters.noMatch") : t("empty")}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </div>

      <GenerateKeyModal
        isOpen={isGenerateOpen}
        onClose={() => setIsGenerateOpen(false)}
        onKeyGenerated={(key) => {
          setIsGenerateOpen(false);
          setRevealedKey(key);
        }}
      />

      <KeyRevealModal apiKey={revealedKey} onClose={() => setRevealedKey(null)} />

      <WebhookSettingsSheet
        apiKey={live(configuring)}
        vendorName={configuring ? getVendorName(configuring.vendorId) : ""}
        onClose={() => setConfiguring(null)}
      />

      <WebhookDeliveriesSheet
        apiKey={live(viewingLog)}
        vendorName={viewingLog ? getVendorName(viewingLog.vendorId) : ""}
        onClose={() => setViewingLog(null)}
      />
    </div>
  );
}
