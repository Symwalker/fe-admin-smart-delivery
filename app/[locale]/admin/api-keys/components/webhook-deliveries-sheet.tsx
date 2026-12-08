"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useForm, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { RotateCcw } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Button } from "@/components/ui/button/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
  useReplayWebhook,
  useWebhookDeliveries,
  type ApiKeyItem,
  type WebhookDelivery,
} from "@/hooks/use-foodgo";
import { serverErrorMessage } from "@/lib/axios/server-error";
import {
  addTenantDays,
  formatTenantDateTime,
  tenantDayEndIso,
  tenantDayStartIso,
  tenantTodayYmd,
  tenantYmd,
} from "@/lib/dates/tenant-time";
import {
  DELIVERY_STATUSES,
  replaySchema,
  type DeliveryStatus,
  type ReplayValues,
} from "@/validations/api-key-webhook";

interface WebhookDeliveriesSheetProps {
  apiKey: ApiKeyItem | null;
  vendorName: string;
  onClose: () => void;
}

const STATUS_CLASS: Record<DeliveryStatus, string> = {
  pending: "bg-muted text-muted-foreground border-transparent",
  sending: "bg-info/15 text-info border-transparent",
  delivered: "bg-success/15 text-success border-transparent",
  dead: "bg-destructive/15 text-destructive border-transparent",
  skipped: "bg-warning/15 text-warning border-transparent",
};

export function WebhookDeliveriesSheet({
  apiKey,
  vendorName,
  onClose,
}: WebhookDeliveriesSheetProps) {
  const t = useTranslations("admin.apiKeys.webhook.log");
  const tKeys = useTranslations("admin.apiKeys");
  const tCommon = useTranslations("admin.common");
  const [status, setStatus] = useState<DeliveryStatus | "">("");
  const [orderNumber, setOrderNumber] = useState("");
  const [page, setPage] = useState(1);
  const [replayOpen, setReplayOpen] = useState(false);
  const limit = 50;

  const { data, isLoading } = useWebhookDeliveries(
    apiKey?.clientId ?? null,
    { status: status || undefined, orderNumber: orderNumber.trim() || undefined, page, limit },
    { enabled: !!apiKey }
  );
  const replay = useReplayWebhook();

  const replayForm = useForm<ReplayValues>({
    resolver: zodResolver(replaySchema) as Resolver<ReplayValues>,
    defaultValues: { from: "", to: "", statuses: ["dead", "skipped"] },
  });

  // Day-granular on purpose: the window is a PKT calendar range, and replay is
  // idempotent (unique per event) so starting at the day's 00:00 over-covers
  // harmlessly. "Since paused" starts on the PKT day the pause happened.
  const openReplay = (fromYmd: string) => {
    replayForm.reset({ from: fromYmd, to: "", statuses: ["dead", "skipped"] });
    setReplayOpen(true);
  };

  const onReplay = (values: ReplayValues) => {
    if (!apiKey) return;
    replay.mutate(
      {
        clientId: apiKey.clientId,
        from: tenantDayStartIso(values.from) ?? values.from,
        ...(values.to ? { to: tenantDayEndIso(values.to) } : {}),
        statuses: values.statuses,
      },
      {
        onSuccess: (r) => {
          toast.success(t(r.capped ? "replayCapped" : "replayDone", { count: r.requeued }));
          setReplayOpen(false);
        },
        onError: (err: unknown) => toast.error(serverErrorMessage(err) ?? "Replay failed"),
      }
    );
  };

  const envLabel = apiKey?.environment === "live" ? tKeys("envLive") : tKeys("envTest");
  const totalPages = data ? Math.max(1, Math.ceil(data.total / limit)) : 1;
  const pausedAt = apiKey?.webhook.pausedAt;

  return (
    <>
      <Sheet open={!!apiKey} onOpenChange={(open) => !open && onClose()}>
        <SheetContent className="w-full sm:max-w-3xl overflow-y-auto">
          <SheetHeader>
            <SheetTitle>{t("title", { vendor: vendorName, environment: envLabel })}</SheetTitle>
            <SheetDescription>{t("description")}</SheetDescription>
          </SheetHeader>

          <div className="space-y-4 px-4 pb-4">
            {data ? (
              <div className="flex flex-wrap gap-2">
                {(["pending", "sending", "delivered24h", "dead24h", "skipped24h"] as const).map(
                  (k) => (
                    <Badge key={k} variant="outline" className="gap-1 tabular-nums">
                      <span className="text-muted-foreground">{t(`summary.${k}`)}</span>
                      <span dir="ltr">{data.summary[k]}</span>
                    </Badge>
                  )
                )}
              </div>
            ) : null}

            <div className="flex flex-wrap items-end gap-2">
              <div className="grid gap-1">
                <label className="text-xs text-muted-foreground" htmlFor="wh-status">
                  {t("filterStatus")}
                </label>
                <Select
                  value={status || "all"}
                  onValueChange={(v) => {
                    setStatus(v === "all" ? "" : (v as DeliveryStatus));
                    setPage(1);
                  }}
                >
                  <SelectTrigger id="wh-status" className="w-44">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t("filterAll")}</SelectItem>
                    {DELIVERY_STATUSES.map((s) => (
                      <SelectItem key={s} value={s}>
                        {t(`status.${s}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-1">
                <label className="text-xs text-muted-foreground" htmlFor="wh-order">
                  {t("filterOrder")}
                </label>
                <Input
                  id="wh-order"
                  dir="ltr"
                  className="w-44 font-mono text-sm"
                  value={orderNumber}
                  onChange={(e) => {
                    setOrderNumber(e.target.value);
                    setPage(1);
                  }}
                />
              </div>
              <div className="ms-auto flex gap-2">
                {pausedAt ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="gap-1 rounded-[var(--radius-pill)]"
                    onClick={() => openReplay(tenantYmd(pausedAt))}
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden />
                    {t("replaySincePause")}
                  </Button>
                ) : null}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="gap-1 rounded-[var(--radius-pill)]"
                  onClick={() => openReplay(addTenantDays(tenantTodayYmd(), -1))}
                  disabled={!apiKey?.callbackUrl}
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden />
                  {t("replay")}
                </Button>
              </div>
            </div>

            <div className="overflow-x-auto rounded-[var(--radius)] border border-border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead scope="col" className="text-start">
                      {t("columns.event")}
                    </TableHead>
                    <TableHead scope="col" className="text-start">
                      {t("columns.order")}
                    </TableHead>
                    <TableHead scope="col" className="text-start">
                      {t("columns.status")}
                    </TableHead>
                    <TableHead scope="col" className="text-end">
                      {t("columns.attempts")}
                    </TableHead>
                    <TableHead scope="col" className="text-start">
                      {t("columns.lastResult")}
                    </TableHead>
                    <TableHead scope="col" className="text-start">
                      {t("columns.next")}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isLoading ? (
                    <TableRow>
                      <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                        {tKeys("loading")}
                      </TableCell>
                    </TableRow>
                  ) : data && data.items.length > 0 ? (
                    data.items.map((d) => <DeliveryRow key={d.id} d={d} />)
                  ) : (
                    <TableRow>
                      <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                        {t("empty")}
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>

            {data && data.total > limit ? (
              <div className="flex items-center justify-end gap-2 text-sm">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                  aria-label={tCommon("previous")}
                >
                  ‹
                </Button>
                <span className="tabular-nums" dir="ltr">
                  {page} / {totalPages}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  aria-label={tCommon("next")}
                >
                  ›
                </Button>
              </div>
            ) : null}
          </div>
        </SheetContent>
      </Sheet>

      <Dialog open={replayOpen} onOpenChange={setReplayOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("replayTitle")}</DialogTitle>
            <DialogDescription>{t("replayDescription")}</DialogDescription>
          </DialogHeader>
          <Form {...replayForm}>
            <form onSubmit={replayForm.handleSubmit(onReplay)} className="space-y-4">
              <FormField
                control={replayForm.control}
                name="from"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("replayFrom")}</FormLabel>
                    <FormControl>
                      <Input type="date" dir="ltr" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={replayForm.control}
                name="to"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("replayTo")}</FormLabel>
                    <FormControl>
                      <Input type="date" dir="ltr" {...field} value={field.value ?? ""} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={replayForm.control}
                name="statuses"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("replayStatuses")}</FormLabel>
                    <div className="flex flex-wrap gap-4">
                      {(["dead", "skipped", "delivered"] as const).map((s) => (
                        <label key={s} className="flex items-center gap-2 text-sm">
                          <Checkbox
                            checked={field.value.includes(s)}
                            onCheckedChange={(next) =>
                              field.onChange(
                                next ? [...field.value, s] : field.value.filter((x) => x !== s)
                              )
                            }
                            aria-label={t(`status.${s}`)}
                          />
                          {t(`status.${s}`)}
                        </label>
                      ))}
                    </div>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setReplayOpen(false)}
                  disabled={replay.isPending}
                >
                  {tKeys("generateModal.cancel")}
                </Button>
                <Button type="submit" disabled={replay.isPending}>
                  {replay.isPending ? t("replaying") : t("replayConfirm")}
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>
    </>
  );
}

function DeliveryRow({ d }: { d: WebhookDelivery }) {
  const t = useTranslations("admin.apiKeys.webhook.log");
  const lastResult =
    d.status === "skipped" && d.skipReason
      ? t(`skipReason.${d.skipReason}`)
      : d.lastStatusCode
        ? `HTTP ${d.lastStatusCode}${d.lastDurationMs != null ? ` · ${d.lastDurationMs} ms` : ""}`
        : (d.lastError ?? "—");

  return (
    <TableRow>
      <TableCell>
        <div className="flex flex-col">
          {/* Wire identifiers: monospace, LTR, never translated. */}
          <code className="font-mono text-xs" dir="ltr">
            {d.eventType}
          </code>
          <span className="text-xs text-muted-foreground tabular-nums" dir="ltr">
            #{d.sequence} · {d.occurredAt ? formatTenantDateTime(d.occurredAt) : "—"}
          </span>
        </div>
      </TableCell>
      <TableCell>
        <div className="flex flex-col font-mono text-xs" dir="ltr">
          <span>{d.orderNumber ?? d.orderId}</span>
          {d.reference ? <span className="text-muted-foreground">{d.reference}</span> : null}
        </div>
      </TableCell>
      <TableCell>
        <Badge variant="outline" className={STATUS_CLASS[d.status]}>
          {t(`status.${d.status}`)}
        </Badge>
      </TableCell>
      <TableCell className="text-end tabular-nums" dir="ltr">
        {d.attempts}
      </TableCell>
      <TableCell>
        <span
          className={`font-mono text-xs ${d.status === "dead" ? "text-destructive" : ""}`}
          dir="ltr"
          title={d.lastError ?? undefined}
        >
          {lastResult}
        </span>
      </TableCell>
      <TableCell className="text-xs tabular-nums" dir="ltr">
        {d.nextAttemptAt ? formatTenantDateTime(d.nextAttemptAt) : "—"}
      </TableCell>
    </TableRow>
  );
}
