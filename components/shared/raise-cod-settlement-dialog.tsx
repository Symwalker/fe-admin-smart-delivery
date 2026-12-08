"use client";

// components/shared/raise-cod-settlement-dialog.tsx
//
// The vendor OWNER asks admin to settle the COD one rider is holding for them.
// Shared by /vendor/settlements (the "Riders holding your COD" strip, rider
// pre-picked) and /vendor/disputes (the "Raise COD claim" button, rider picked
// here).
//
// What the vendor sends is a rider and a reason — never an amount. The figure
// shown ("{rider} holds {amount} across {count} orders") is the server's
// candidates read, and the server re-snapshots it on submit
// (POST /api/v1/conflict/cod-settlement). Re-submitting is safe: the same
// clientRequestId, or any active claim for (vendor, rider), answers with the
// existing claim and `deduped: true`.
//
// Callers must hide the entry point for a sub-user (canRaiseCodSettlement) —
// the server answers 403 forbidden_role and this dialog is not where that
// should be discovered.

import { useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import { useForm, type FieldErrors } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button/button";
import {
  useCodSettlementCandidates,
  useRaiseCodSettlement,
  type CodSettlementCandidate,
  type Conflict,
} from "@/hooks/use-conflicts";
import { useCurrentLocale } from "@/hooks/use-current-locale";
import { serverErrorCode, serverErrorMessage } from "@/lib/axios/server-error";
import { firstErrorMessage } from "@/lib/forms/first-error-message";
import { formatMoneyWithCurrency, isolateLtr } from "@/lib/money/money";
import {
  CLAIM_DESCRIPTION_MAX,
  raiseCodSettlementSchema,
  type RaiseCodSettlementValues,
} from "@/validations/cod-settlement";

// The form edits rider + reason; clientRequestId is minted per dialog-open and
// added at submit, so a double-click or a retry after a dropped response lands
// on the same server-side claim.
const raiseFormSchema = raiseCodSettlementSchema.omit({ clientRequestId: true });
type RaiseFormValues = Omit<RaiseCodSettlementValues, "clientRequestId">;

function newClientRequestId(): string {
  const c = typeof globalThis !== "undefined" ? globalThis.crypto : undefined;
  if (c && typeof c.randomUUID === "function") return c.randomUUID();
  return `codclaim-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/** "Ali (R-102)" — the code disambiguates two riders with the same name. */
export function candidateLabel(c: Pick<CodSettlementCandidate, "riderName" | "riderCode">) {
  const name = c.riderName?.trim();
  if (name && c.riderCode) return `${name} (${c.riderCode})`;
  return name || c.riderCode || "—";
}

interface RaiseCodSettlementDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Pre-pick a rider (the settlements strip). Omit to let the vendor choose. */
  initialRiderId?: string | null;
  onRaised?: (conflict: Conflict, deduped: boolean) => void;
}

export function RaiseCodSettlementDialog({
  open,
  onOpenChange,
  initialRiderId,
  onRaised,
}: RaiseCodSettlementDialogProps) {
  const t = useTranslations("vendor.codClaim");
  const locale = useCurrentLocale();

  // Only while open — the strip that opens this already holds the same key
  // warm, so this is a cache hit there and one request from /vendor/disputes.
  const { data: candidates = [], isLoading } = useCodSettlementCandidates({ enabled: open });
  const { mutate, isPending } = useRaiseCodSettlement();

  const requestIdRef = useRef<string>(newClientRequestId());

  const form = useForm<RaiseFormValues>({
    resolver: zodResolver(raiseFormSchema),
    mode: "onChange",
    defaultValues: { riderId: initialRiderId ?? "", description: "" },
  });

  useEffect(() => {
    if (!open) return;
    requestIdRef.current = newClientRequestId();
    form.reset({ riderId: initialRiderId ?? "", description: "" });
  }, [open, initialRiderId, form]);

  const riderId = form.watch("riderId");
  const selected = useMemo(
    () => candidates.find((c) => c.riderId === riderId) ?? null,
    [candidates, riderId]
  );

  function onSubmit(values: RaiseFormValues) {
    mutate(
      {
        riderId: values.riderId,
        description: values.description.trim(),
        clientRequestId: requestIdRef.current,
      },
      {
        onSuccess: (data) => {
          toast.success(data.deduped ? t("deduped") : t("raised"));
          onOpenChange(false);
          onRaised?.(data.conflict, data.deduped);
        },
        onError: (err) => {
          const code = serverErrorCode(err);
          toast.error(
            code && t.has(`errors.${code}`)
              ? t(`errors.${code}`)
              : (serverErrorMessage(err) ?? t("errors.cod_settlement_nothing_pending"))
          );
        },
      }
    );
  }

  function onInvalid(invalid: FieldErrors<RaiseFormValues>) {
    toast.error(firstErrorMessage(invalid));
  }

  const alreadyOpen = selected?.openConflictId ?? null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit, onInvalid)} className="space-y-4 py-2">
            <FormField
              control={form.control}
              name="riderId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                    {t("riderLabel")}
                  </FormLabel>
                  <Select
                    value={field.value || undefined}
                    onValueChange={field.onChange}
                    disabled={isLoading || candidates.length === 0}
                  >
                    <FormControl>
                      <SelectTrigger className="w-full">
                        <SelectValue placeholder={t("riderPlaceholder")} />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {candidates.map((c) => (
                        <SelectItem key={c.riderId} value={c.riderId}>
                          {candidateLabel(c)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />

            {!isLoading && candidates.length === 0 && (
              <p className="text-xs text-muted-foreground bg-muted/30 rounded-[var(--radius)] border border-border p-3">
                {t("noCandidates")}
              </p>
            )}

            {/* The server's figure, shown BEFORE the vendor commits. */}
            {selected && (
              <p className="text-sm text-foreground bg-muted/30 rounded-[var(--radius)] border border-border p-3">
                {t("summary", {
                  rider: candidateLabel(selected),
                  amount: isolateLtr(formatMoneyWithCurrency(selected.pendingAmount, locale)),
                  count: selected.orderCount,
                })}
              </p>
            )}

            {alreadyOpen && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-warning bg-warning/5 rounded-[var(--radius)] border border-warning/20 p-3">
                <span>{t("deduped")}</span>
                <Link
                  href={`/${locale}/vendor/conflicts/${alreadyOpen}`}
                  className="font-medium text-primary underline underline-offset-2"
                >
                  {t("viewClaim")}
                </Link>
              </div>
            )}

            <FormField
              control={form.control}
              name="description"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                    {t("reasonLabel")}
                  </FormLabel>
                  <FormControl>
                    <Textarea
                      placeholder={t("reasonPlaceholder")}
                      maxLength={CLAIM_DESCRIPTION_MAX}
                      rows={3}
                      className="resize-none text-sm"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <DialogFooter className="gap-2 sm:gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={isPending}
                className="rounded-[var(--radius-pill)]"
              >
                {t("cancel")}
              </Button>
              <Button
                type="submit"
                disabled={isPending || !selected || !!alreadyOpen}
                className="bg-primary text-primary-foreground hover:bg-primary/90 rounded-[var(--radius-pill)]"
              >
                {isPending ? t("submitting") : t("submit")}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
