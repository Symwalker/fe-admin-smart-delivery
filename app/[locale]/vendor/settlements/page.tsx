"use client";

// Vendor Settlements page — the vendor's settlement surfaces in one tabbed view,
// split the same way the rider/vendor APP splits them so a vendor who uses both
// is not learning two layouts:
//
// Individual tab: pending CODs (PendingCodsTable) + any live SINGLE-order code
//                 (CodCodesStrip). One order, nothing to choose — the code is
//                 just read out.
// Batch tab:      a rider's BATCH requests, tickable. The vendor takes all or
//                 fewer and one code is issued for what they took. The code
//                 stays hidden until that choice is made.
// Pick & Pay:     counter-paid pickup codes.
// Pay Riders:     the opposite direction — fees the vendor owes riders.
// History:        settled/expired records (SettlementHistory).
//
// The Batch tab used to be a read-only table of active PIN events linking to
// the ADMIN detail page — a history list under a heading that promised an
// action, whose only button bounced the vendor off an admin route. History has
// its own tab; this one acts.

import { use, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Checkbox } from "@/components/ui/checkbox";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alertDialog/alert-dialog";
import {
  useInitiateVendorFeeSettlement,
  useInitiateVendorSettlement,
} from "@/hooks/use-vendor-fee-settlement";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { Wallet, Receipt, KeyRound, HandCoins, History } from "lucide-react";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/tailwindUtils/utils";
import { PendingCodsTable } from "@/components/settlement/pending-cods-table";
import { SettlementHistory } from "@/components/settlement/settlement-history";
import {
  useVendorOrders,
  useVendorPendingCods,
  useVendorPendingPickAndPay,
  type VendorPendingCodItem,
  type VendorPickAndPayItem,
} from "@/hooks/use-vendor";
import { useVendorBranchScope } from "@/contexts/branch-context";
import { formatMoneyWithCurrency, DEFAULT_CURRENCY } from "@/lib/money/money";
import { useCurrentLocale } from "@/hooks/use-current-locale";
import { useCurrentActor } from "@/hooks/use-current-actor";
import { canRaiseCodSettlement } from "@/lib/conflicts/cod-settlement";
import { CodClaimCandidatesStrip } from "./components/cod-claim-candidates-strip";

// ─── Batch tab helpers (mirrors admin/settlements/page.tsx logic) ─────────────

/**
 * Live m:ss countdown for a SETTLEMENT CODE.
 *
 * Separate from the whole-minute countdown the old PIN-event table used:
 * that one rendered whole minutes
 * and computes once on render — fine for the long settlement-record expiries it
 * was written for, useless for a 120-second code: 95 seconds reads "1m", 30
 * seconds reads "0m", and neither ever updates.
 *
 * A vendor reading a code aloud to a rider needs to know it is about to die.
 * Without this the portal was the ONLY surface showing a live code with no
 * deadline — the Flutter vendor app has had a timer all along — and a vendor
 * reading a dead code gets "Invalid PIN" on a code that looks right, which is
 * the stale-PIN failure this whole flow exists to end.
 */
function PinCountdown({ expiresAt }: { expiresAt: string }) {
  const t = useTranslations("vendor.settlements");
  const target = useMemo(() => new Date(expiresAt).getTime(), [expiresAt]);
  const [left, setLeft] = useState(() => target - Date.now());

  useEffect(() => {
    // Ticks every second so the number on screen is the truth, not the truth
    // as it was when the list last re-rendered.
    const id = setInterval(() => setLeft(target - Date.now()), 1000);
    return () => clearInterval(id);
  }, [target]);

  if (!Number.isFinite(target)) return null;

  if (left <= 0) {
    return (
      <span className="text-xs font-medium text-destructive">{t("payRiders.codeExpired")}</span>
    );
  }

  const secs = Math.floor(left / 1000);
  const mm = Math.floor(secs / 60);
  const ss = String(secs % 60).padStart(2, "0");
  return (
    <span className="text-xs font-semibold tabular-nums text-muted-foreground" dir="ltr">
      {t("payRiders.expiresIn", { time: `${mm}:${ss}` })}
    </span>
  );
}

// ─── Batch tab content ────────────────────────────────────────────────────────

/**
 * The Batch tab: rider settlement requests the vendor decides the shape of.
 *
 * WHAT THIS REPLACED, and why. It used to be a read-only table of active PIN
 * events with a "View" button — a history list under a heading that promised an
 * action. It is now the app's Batch tab: the rider's requests, tickable, with
 * one code issued for whatever the vendor actually takes. (History already has
 * its own tab.)
 *
 * THE RULE THIS SURFACE EXISTS FOR. A rider asks to settle three orders, so the
 * server mints one code over all three. Handing the vendor that code presents
 * the decision as already made — but the vendor may only be willing to take two,
 * and a 3-order code settles three orders when two changed hands. So the code
 * stays hidden until the vendor has chosen, and issuing names the rider's code
 * as the one being replaced (`supersedePinEventId`) so it is retired explicitly
 * rather than expiring under someone mid-sentence.
 *
 * SELECTION ONLY WHERE A RIDER ASKED. Every group here is one rider's live
 * request. A vendor cannot start a batch over arbitrary pending CODs — there is
 * no live code to narrow and no rider at the counter.
 */
function BatchTab({
  items,
  isLoading,
  isError,
  t,
}: {
  items: VendorPendingCodItem[];
  isLoading: boolean;
  isError: boolean;
  t: ReturnType<typeof useTranslations>;
}) {
  // One group per rider request. Cash only — a vendor_direct row is the
  // opposite direction and belongs to Pay Riders.
  const groups = useMemo(() => {
    const byPin = new Map<string, VendorPendingCodItem[]>();
    for (const i of items) {
      if (i.settlementMode === "vendor_direct") continue;
      if (!i.settlementRequested || !i.pinEventId) continue;
      // Singles are the Individual tab's — same split as the app.
      if (i.settlementType !== "batch") continue;
      const g = byPin.get(i.pinEventId) ?? [];
      g.push(i);
      byPin.set(i.pinEventId, g);
    }
    return [...byPin.entries()];
  }, [items]);

  if (isLoading)
    return <p className="py-8 text-center text-sm text-muted-foreground">{t("loading")}</p>;
  if (isError) return <p className="py-8 text-center text-sm text-destructive">{t("error")}</p>;
  if (groups.length === 0)
    return <p className="py-8 text-center text-sm text-muted-foreground">{t("batchTab.empty")}</p>;

  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground">{t("batchTab.selectHint")}</p>
      {groups.map(([pinEventId, group]) => (
        <BatchRequestCard key={pinEventId} pinEventId={pinEventId} group={group} t={t} />
      ))}
    </div>
  );
}

/** One rider's request: tick what you're taking, issue one code for it. */
function BatchRequestCard({
  pinEventId,
  group,
  t,
}: {
  pinEventId: string;
  group: VendorPendingCodItem[];
  t: ReturnType<typeof useTranslations>;
}) {
  const locale = useCurrentLocale();
  const settle = useInitiateVendorSettlement();
  const first = group[0];
  const riderName = first.riderName ?? "";

  // Default: everything the rider asked for is ticked. "All or less" — the
  // vendor removes what they are not taking rather than building the set up
  // from nothing, because taking the whole request is the common case.
  const [picked, setPicked] = useState<Set<string>>(() => new Set(group.map((i) => i.id)));
  const [confirming, setConfirming] = useState(false);

  /// The pinEventId this vendor just issued from this card.
  ///
  /// NOT the code itself: POST /vendor/cods/settle does NOT return `pin` (the
  /// fee flow has the same constraint and solves it the same way). The code
  /// arrives on the refetched ROW as `settlementPin`, so this only records
  /// WHICH code is ours — reading the pin off the ticket would render five
  /// empty boxes.
  const [issuedPinId, setIssuedPinId] = useState<string | null>(null);

  // Rows can arrive/leave on a refetch; keep the tick set to what exists.
  const liveIds = useMemo(() => group.map((i) => i.id).join(","), [group]);
  useEffect(() => {
    setPicked((prev) => {
      const ids = new Set(group.map((i) => i.id));
      const next = new Set([...prev].filter((id) => ids.has(id)));
      // A brand-new row the vendor has not seen defaults to ticked.
      for (const id of ids) if (!prev.has(id) && prev.size === 0) next.add(id);
      return next.size === 0 ? ids : next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveIds]);

  const pickedRows = group.filter((i) => picked.has(i.id));
  // codAmount is the SERVER's per-order cash figure (wallet-type resolved by
  // codAmountSql). Summing it is adding up server numbers, not deriving them —
  // see lib/orders/cod-pending.ts on why the amount is never computed here.
  const pickedTotal = pickedRows.reduce((sum, i) => sum + i.codAmount, 0);
  const narrowing = pickedRows.length < group.length;

  const submit = () => {
    if (pickedRows.length === 0) {
      toast.error(t("batchTab.noneSelected"));
      return;
    }
    settle.mutate(
      {
        orderIds: pickedRows.map((i) => i.id),
        mode: "cash",
        // Names the rider's live code. Omitted, the server refuses the
        // narrowing with 409 settlement_in_flight rather than quietly expiring
        // a code the rider has on screen. Taking the whole request is
        // harmless: exact-set reuse hands back the same code.
        supersedePinEventId: pinEventId,
      },
      {
        onSuccess: (ticket) => {
          setIssuedPinId(ticket.pinEventId);
          setConfirming(false);
        },
        onError: (err: unknown) => {
          setConfirming(false);
          const body = (err as { response?: { data?: { code?: string; message?: string } } })
            ?.response?.data;
          const key = body?.code ? `payRiders.errors.${body.code}` : null;
          toast.error(key && t.has(key) ? t(key) : body?.message || t("error"));
        },
      }
    );
  };

  return (
    <div className="rounded-[var(--radius)] border-2 border-primary bg-card p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-foreground">
            {riderName ? t("payRiders.rider", { name: riderName }) : t("batchTab.title")}
          </p>
          <span className="mt-1 inline-flex items-center rounded-full border border-primary/40 bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
            {t("batchTab.requested", { count: group.length })}
          </span>
        </div>
        <p className="text-lg font-bold tabular-nums text-primary" dir="ltr">
          {formatMoneyWithCurrency(pickedTotal, locale, DEFAULT_CURRENCY)}
        </p>
      </div>

      <ul className="mt-3 space-y-1 border-t border-border pt-2">
        {group.map((i) => (
          <li key={i.id} className="flex items-center gap-2 text-xs">
            <Checkbox
              checked={picked.has(i.id)}
              disabled={issuedPinId !== null || settle.isPending}
              onCheckedChange={() =>
                setPicked((prev) => {
                  const next = new Set(prev);
                  if (next.has(i.id)) next.delete(i.id);
                  else next.add(i.id);
                  return next;
                })
              }
              aria-label={i.orderNumber}
            />
            <span className="flex-1 font-mono text-muted-foreground">{i.orderNumber}</span>
            <span className="tabular-nums text-muted-foreground" dir="ltr">
              {formatMoneyWithCurrency(i.codAmount, locale, DEFAULT_CURRENCY)}
            </span>
          </li>
        ))}
      </ul>

      {issuedPinId ? (
        // Issued — NOW the code is the thing to show, because the decision has
        // been made. Same reveal component as every other code on this page.
        <>
          <p className="mt-3 text-xs font-medium text-primary">
            {t("batchTab.issued", { name: riderName })}
          </p>
          {/* From the ROW, not the mutation result — see issuedPinId. Until the
              refetch lands there is no code to show, so the label stands alone
              rather than five blank boxes pretending to be one. */}
          {first.settlementPin && (
            <CodeReveal pin={first.settlementPin} expiresAt={first.settlementPinExpiresAt} t={t} />
          )}
        </>
      ) : (
        <Button
          className="mt-3 w-full"
          disabled={settle.isPending}
          onClick={() => (narrowing ? setConfirming(true) : submit())}
        >
          {t("batchTab.issue", {
            count: pickedRows.length,
            amount: formatMoneyWithCurrency(pickedTotal, locale, DEFAULT_CURRENCY),
          })}
        </Button>
      )}

      {/* Taking fewer EXPIRES the rider's code. They may be looking at it, so
          the vendor confirms with the consequence spelled out. Taking all of it
          needs no confirm — nothing is replaced. */}
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("batchTab.narrowTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("batchTab.narrowBody", {
                count: pickedRows.length,
                total: group.length,
                name: riderName,
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("batchTab.cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={submit}>{t("batchTab.narrowConfirm")}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function PickPayCard({
  item,
  t,
}: {
  item: VendorPickAndPayItem;
  t: ReturnType<typeof useTranslations>;
}) {
  const locale = useCurrentLocale();
  return (
    <div className="rounded-[var(--radius)] border border-primary/30 bg-primary/5 p-4">
      <div className="flex items-center justify-between gap-3">
        <p className="font-mono text-sm font-semibold text-foreground">
          {item.orderNumber || item.customerName}
        </p>
        <p className="text-sm font-semibold text-primary tabular-nums" dir="ltr">
          {formatMoneyWithCurrency(item.payableToVendor, locale, DEFAULT_CURRENCY)}
        </p>
      </div>
      {item.riderName && (
        <p className="text-xs text-muted-foreground mt-0.5">
          {t("pickpay.rider", { name: item.riderName })}
        </p>
      )}
      <p className="text-[11px] text-muted-foreground uppercase tracking-wide mt-3">
        {t("pickpay.codeLabel")}
      </p>
      <div className="mt-1.5 flex gap-1.5" dir="ltr">
        {item.pickupPin.split("").map((d, i) => (
          <span
            key={i}
            className="inline-flex h-11 w-9 items-center justify-center rounded-[var(--radius)] border-2 border-primary bg-background text-lg font-bold text-foreground"
          >
            {d}
          </span>
        ))}
      </div>
    </div>
  );
}

function PickPayTab() {
  const t = useTranslations("vendor.settlements");
  const { data, isLoading, isError } = useVendorPendingPickAndPay();
  const items = data ?? [];

  if (isLoading)
    return <p className="text-sm text-muted-foreground py-8 text-center">{t("loading")}</p>;
  if (isError) return <p className="text-sm text-destructive py-8 text-center">{t("error")}</p>;
  if (items.length === 0)
    return <p className="text-sm text-muted-foreground py-8 text-center">{t("pickpay.empty")}</p>;

  return (
    <div className="space-y-3">
      {items.map((it) => (
        <PickPayCard key={it.id} item={it} t={t} />
      ))}
    </div>
  );
}

// ─── Pay Riders tab — vendor-direct rows (the money flows vendor → rider) ─────
// The customer paid the VENDOR directly (bank transfer), so the vendor owes the
// RIDER the delivery fee — the opposite direction from cash COD collection,
// which is why this list gets its own tab. Exactly two states per row:
//   • WAITING    — the rider hasn't initiated settlement: neutral pill, NO
//     actions. The vendor can NEVER initiate from here — the rider must be
//     present (the server 422s vendor_direct_pending on cash initiates anyway).
//   • COLLECTING — settlementRequested with a live PIN: highlighted card + the
//     code the vendor reads to the rider after paying the fee in cash.
// Settled rows never appear here — they live in the History tab with the
// existing Direct-payment badge.

function PayRiderCard({
  item,
  t,
}: {
  item: VendorPendingCodItem;
  t: ReturnType<typeof useTranslations>;
}) {
  const locale = useCurrentLocale();
  const collecting = item.settlementRequested;
  const amount = formatMoneyWithCurrency(item.amountDue, locale, DEFAULT_CURRENCY);
  // Which vendor-direct population this row is. Prefer the server's own
  // `feeReason`; fall back to `paymentType` so an older backend that has not
  // shipped the field yet still renders the right copy.
  const isOnlineFee = item.feeReason === "online_prepaid" || item.paymentType === "online";

  return (
    <div
      className={cn(
        "rounded-[var(--radius)] border p-4",
        collecting ? "border-primary/30 bg-primary/5" : "border-border bg-card"
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <p className="font-mono text-sm font-semibold text-foreground">
          {item.orderNumber || item.customerName}
        </p>
        <p className="text-sm font-semibold text-primary tabular-nums" dir="ltr">
          {amount}
        </p>
      </div>
      {/* BRANCHED: "{name} paid you by bank" is factually WRONG for an online
          order — that customer paid the GATEWAY, which settles to this vendor.
          Asserting a bank transfer that does not exist is how a reconciliation
          dispute starts, so the online population gets its own line. */}
      <p className="text-xs text-muted-foreground mt-0.5">
        {isOnlineFee
          ? t("payRiders.paidOnline", { name: item.customerName })
          : t("payRiders.paidByBank", { name: item.customerName })}
      </p>
      {item.riderName && (
        <p className="text-xs text-muted-foreground mt-0.5">
          {t("payRiders.rider", { name: item.riderName })}
        </p>
      )}

      {collecting ? (
        <>
          <p className="text-xs font-medium text-primary mt-3">
            {isOnlineFee
              ? t("payRiders.collectingOnline", { amount })
              : t("payRiders.collecting", { amount })}
          </p>
          {/* Same PIN-box affordance as the Pick & Pay card above. A null pin
              means the code belongs to another party (owner-only visibility) —
              the collecting state still shows, just label-only. */}
          {item.settlementPin && (
            <>
              <p className="text-[11px] text-muted-foreground uppercase tracking-wide mt-3">
                {t("payRiders.codeLabel")}
              </p>
              <div className="mt-1.5 flex gap-1.5" dir="ltr">
                {item.settlementPin.split("").map((d, i) => (
                  <span
                    key={i}
                    className="inline-flex h-11 w-9 items-center justify-center rounded-[var(--radius)] border-2 border-primary bg-background text-lg font-bold text-foreground"
                  >
                    {d}
                  </span>
                ))}
              </div>
            </>
          )}
        </>
      ) : (
        // WAITING — deliberately no actions: only the rider can start this.
        //
        // An ONLINE fee is owed from PICKUP onward, so this row can appear
        // while the rider is still at the counter. "Rider hasn't started
        // collection" reads as "they've gone and left it", which is the
        // opposite of the truth in that case — so the copy splits on whether
        // the order has actually been delivered yet.
        <Badge className="mt-3 text-[10px] px-2 py-0.5 rounded-full border font-medium bg-muted/20 text-muted-foreground border-border">
          {isOnlineFee
            ? item.deliveredAt
              ? t("payRiders.waitingAfterDelivery")
              : t("payRiders.waitingOnline")
            : t("payRiders.waiting")}
        </Badge>
      )}
    </div>
  );
}

/**
 * ONE CARD PER LIVE CODE — rows sharing a pinEventId collapse here.
 *
 * The group total is the number that must be unmissable: flat, a vendor sees
 * three cards each saying "pay PKR 180", pays once, and considers the batch
 * done. Every covered order is listed under it so they can see WHAT they are
 * paying for, not just a sum.
 */
/**
 * ONE owner for putting a live settlement code in front of the party who has
 * to read it out loud.
 *
 * Hidden until tapped, with the countdown visible BEFORE the reveal. Both
 * halves are deliberate: a five-digit code used to render expanded for its
 * whole two-minute life on a counter tablet, and revealing one with four
 * seconds left on it is worse than not revealing it at all.
 *
 * Shared by the Pay-Riders collecting card, the Batch-tab dialog and the
 * Individual tab, so a vendor reads a code the same way wherever they are and
 * the three surfaces cannot drift apart.
 */
function CodeReveal({
  pin,
  expiresAt,
  t,
}: {
  pin: string;
  expiresAt?: string | null;
  t: ReturnType<typeof useTranslations>;
}) {
  const [revealed, setRevealed] = useState(false);

  return (
    <>
      <div className="mt-3 flex items-center justify-between gap-2">
        <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
          {t("payRiders.codeLabel")}
        </p>
        {expiresAt && <PinCountdown expiresAt={expiresAt} />}
      </div>

      {revealed ? (
        <>
          {/* dir=ltr so digits read consistently under Urdu/Arabic. */}
          <div className="mt-1.5 flex gap-1.5" dir="ltr">
            {pin.split("").map((d, idx) => (
              <span
                key={idx}
                className="inline-flex h-11 w-9 items-center justify-center rounded-[var(--radius)] border-2 border-primary bg-background text-lg font-bold text-foreground"
              >
                {d}
              </span>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setRevealed(false)}
            className="mt-2 text-xs font-medium text-muted-foreground underline underline-offset-2"
          >
            {t("payRiders.hideCode")}
          </button>
        </>
      ) : (
        <button
          type="button"
          onClick={() => setRevealed(true)}
          className="mt-1.5 w-full rounded-[var(--radius)] border-2 border-dashed border-primary/50 bg-primary/5 px-3 py-3 text-center transition-colors hover:bg-primary/10"
        >
          <span className="block text-sm font-semibold text-primary">
            {t("payRiders.showCode")}
          </span>
          <span className="mt-0.5 block text-[11px] text-muted-foreground">
            {t("payRiders.codeHidden")}
          </span>
        </button>
      )}
    </>
  );
}

function CollectingGroupCard({
  group,
  t,
}: {
  group: VendorPendingCodItem[];
  t: ReturnType<typeof useTranslations>;
}) {
  const locale = useCurrentLocale();
  const first = group[0];
  const total = group.reduce((sum, i) => sum + i.amountDue, 0);
  const isOnlineFee = first.feeReason === "online_prepaid" || first.paymentType === "online";

  // `settlementType` is the server's own classification (purpose
  // 'settle_bulk'), not a guess from the row count: a batch the rider started
  // over two orders must still read as a batch after one of them drops off
  // this page. The length check only covers an older row that predates the
  // field.
  //
  // It says BATCH, not WHO STARTED IT. settlement.service.js picks
  // settle_bulk by order count on both paths (rider `initiate` and vendor
  // `initiateAsVendor`), and a vendor_direct fee PIN is always issued
  // issuerType:'vendor' whoever tapped first — so nothing on this payload
  // distinguishes the two. The copy is therefore neutral on purpose; wording
  // it as "the rider requested this" would be a lie every time the vendor
  // started it from this page.
  const isBatch = first.settlementType === "batch" || group.length > 1;

  // A pin of null is NOT a missing code — it means the rider chose to settle
  // with the ADMIN, so the code was issued to them and the vendor is not a
  // party to it. Every read-back route 403s the vendor on it, so there is
  // nothing to reveal and no button is offered (see vendor.service.js).
  const canReveal = Boolean(first.settlementPin);

  return (
    <div className="rounded-[var(--radius)] border-2 border-primary bg-card p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-foreground">
            {first.riderName ? t("payRiders.rider", { name: first.riderName }) : t("payRiders.tab")}
          </p>
          {isBatch && (
            <span className="mt-1 inline-flex items-center rounded-full border border-primary/40 bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
              {t("payRiders.batchBadge", { count: group.length })}
            </span>
          )}
        </div>
        {/* THE GROUP TOTAL — the single figure the vendor hands over. */}
        <p className="text-lg font-bold tabular-nums text-primary" dir="ltr">
          {formatMoneyWithCurrency(total, locale, DEFAULT_CURRENCY)}
        </p>
      </div>
      <p className="mt-1 text-xs font-medium text-primary">
        {isOnlineFee
          ? t("payRiders.collectingOnline", {
              amount: formatMoneyWithCurrency(total, locale, DEFAULT_CURRENCY),
            })
          : t("payRiders.collecting", {
              amount: formatMoneyWithCurrency(total, locale, DEFAULT_CURRENCY),
            })}
      </p>
      {isBatch && (
        <p className="mt-0.5 text-xs text-muted-foreground">
          {t("payRiders.batchRequested", { count: group.length })}
        </p>
      )}

      <ul className="mt-3 space-y-1 border-t border-border pt-2">
        {group.map((i) => (
          <li
            key={i.id}
            className="flex items-center justify-between text-xs text-muted-foreground"
          >
            <span className="font-mono">{i.orderNumber}</span>
            <span className="tabular-nums" dir="ltr">
              {formatMoneyWithCurrency(i.amountDue, locale, DEFAULT_CURRENCY)}
            </span>
          </li>
        ))}
      </ul>

      {canReveal && (
        <CodeReveal pin={first.settlementPin!} expiresAt={first.settlementPinExpiresAt} t={t} />
      )}
    </div>
  );
}

/**
 * One rider's unpaid fees: name, count, total, select-all and "Pay all".
 *
 * "ALL" IS PER-RIDER and that is a hard constraint, not a layout preference:
 * one PIN has one verifier. A vendor owing two riders sees two groups and takes
 * two codes, one at a time.
 */
/**
 * One rider's unpaid fees, with ONE action: pay all of them.
 *
 * NO PER-FEE SELECTION. This carried a checkbox on every row, a select-all on
 * the header and a sticky submit bar — the machinery for "pay 2 of this
 * rider's 3 fares". Removed to match the vendor app: the ticks read as a state
 * ("paid?", "chosen?") rather than a pending choice, and the "Pay all" button
 * beside the select-all already did the same job.
 *
 * The one-rider rule those checkboxes needed a lock for is now STRUCTURAL — a
 * group IS one rider, and Pay all acts on that group alone — so
 * `400 mixed_riders` is unreachable from this screen rather than guarded
 * against.
 */
function RiderFeeGroup({
  group,
  t,
  busy,
  onPayAll,
}: {
  group: VendorPendingCodItem[];
  t: ReturnType<typeof useTranslations>;
  busy: boolean;
  onPayAll: (group: VendorPendingCodItem[]) => void;
}) {
  const locale = useCurrentLocale();
  const payable = group.filter(
    (i) => i.feeReason === "online_prepaid" || i.paymentType === "online"
  );
  const total = payable.reduce((sum, i) => sum + i.amountDue, 0);
  const name = group[0]?.riderName ?? "";

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-foreground">
            {name || t("payRiders.tab")}
          </p>
          <p className="text-xs text-muted-foreground tabular-nums" dir="ltr">
            {group.length} {t("payRiders.ordersCount")} ·{" "}
            {formatMoneyWithCurrency(total, locale, DEFAULT_CURRENCY)}
          </p>
        </div>
        {payable.length > 0 && (
          <Button size="sm" disabled={busy} onClick={() => onPayAll(group)}>
            {t("payRiders.payAll", { count: payable.length })}
          </Button>
        )}
      </div>
      <div className="space-y-3">
        {group.map((i) => (
          <PayRiderCard key={i.id} item={i} t={t} />
        ))}
      </div>
    </div>
  );
}

function PayRidersTab({
  items,
  isLoading,
  isError,
}: {
  items: VendorPendingCodItem[];
  isLoading: boolean;
  isError: boolean;
}) {
  const locale = useCurrentLocale();
  const t = useTranslations("vendor.settlements");
  const initiate = useInitiateVendorFeeSettlement();

  // Only the ONLINE population is vendor-initiable. The COD "customer paid me
  // by bank" rows stay read-only — the server answers
  // 422 fee_population_not_vendor_initiable.
  const isOnlineFee = (i: VendorPendingCodItem) =>
    i.feeReason === "online_prepaid" || i.paymentType === "online";

  const groups = useMemo(() => {
    const byPin = new Map<string, VendorPendingCodItem[]>();
    const waiting: VendorPendingCodItem[] = [];
    for (const i of items) {
      if (i.settlementRequested && i.pinEventId) {
        const g = byPin.get(i.pinEventId) ?? [];
        g.push(i);
        byPin.set(i.pinEventId, g);
      } else {
        waiting.push(i);
      }
    }
    const byRider = new Map<string, VendorPendingCodItem[]>();
    for (const i of waiting) {
      const key = i.riderId ?? "—";
      const g = byRider.get(key) ?? [];
      g.push(i);
      byRider.set(key, g);
    }
    return {
      byPin: [...byPin.entries()],
      byRider: [...byRider.entries()].sort(([, a], [, b]) =>
        (a[0].riderName ?? "").localeCompare(b[0].riderName ?? "")
      ),
    };
  }, [items]);

  const submit = (ids: string[]) => {
    if (ids.length === 0) return;
    initiate.mutate(ids, {
      onSuccess: () => {
        // No dialog needed: onSuccess invalidates ["vendor-pending-cods"], so
        // these rows come straight back carrying the live pinEventId and
        // re-render as a CollectingGroupCard with the code already on it. The
        // grouped card IS the durable surface — and it survives a reload,
        // which a dialog would not.
      },
      onError: (err: unknown) => {
        const body = (err as { response?: { data?: { code?: string; message?: string } } })
          ?.response?.data;
        // `fee_settlement_in_flight` is CONSTRUCTIVE, not a retry: a live code
        // already covers some of these orders and the server refuses to kill
        // it. Tell the vendor to use the one on screen.
        const key = body?.code ? `payRiders.errors.${body.code}` : null;
        toast.error(key && t.has(key) ? t(key) : body?.message || t("error"));
      },
    });
  };

  const payAll = (group: VendorPendingCodItem[]) =>
    submit(group.filter(isOnlineFee).map((i) => i.id));

  if (isLoading)
    return <p className="text-sm text-muted-foreground py-8 text-center">{t("loading")}</p>;
  if (isError) return <p className="text-sm text-destructive py-8 text-center">{t("error")}</p>;
  if (items.length === 0)
    return <p className="text-sm text-muted-foreground py-8 text-center">{t("payRiders.empty")}</p>;

  // Fold over amountDue (= deliveryCharge on vendor-direct rows) — codAmount is
  // deliberately 0 here so the CASH totals elsewhere never count these.
  const totalOwed = items.reduce((sum, i) => sum + i.amountDue, 0);

  return (
    <div className="space-y-4">
      {/* Header total — the vendor's outstanding delivery fees */}
      <div className="bg-card rounded-[var(--radius)] border border-border p-4 flex items-center gap-4">
        <HandCoins className="h-8 w-8 text-primary shrink-0" />
        <div>
          <p className="text-xs text-muted-foreground">{t("payRiders.totalOwed")}</p>
          <p className="text-xl font-bold tabular-nums" dir="ltr">
            {formatMoneyWithCurrency(totalOwed, locale, DEFAULT_CURRENCY)}
          </p>
          <p className="text-xs text-muted-foreground">
            {items.length} {t("payRiders.ordersCount")}
          </p>
        </div>
      </div>

      {/* GROUPED BY CODE FIRST, then by rider.
          Rows sharing a live pinEventId collapse into ONE card. Flat, a batch
          renders N cards each carrying the SAME code with its own per-order fee
          and no group total — a vendor reads one code off three cards that each
          say "pay PKR 180", pays 180 once, and stops. */}
      <div className="space-y-3">
        {groups.byPin.map(([pinEventId, group]) => (
          <CollectingGroupCard key={pinEventId} group={group} t={t} />
        ))}
        {groups.byRider.map(([riderId, group]) => (
          <RiderFeeGroup
            key={riderId}
            group={group}
            t={t}
            busy={initiate.isPending}
            onPayAll={payAll}
          />
        ))}
      </div>

      {/* No sticky submit bar: with nothing selectable there is nothing for it
          to submit. Each rider's "Pay all" is the action. */}
    </div>
  );
}

/**
 * The COD codes waiting on THIS vendor, above the Individual table.
 *
 * WHY IT EXISTS. The Individual tab is fed by `useVendorOrders`, and
 * `activeSettlementPin` is set only in `vendor.getOrder` — the DETAIL
 * endpoint. `listOrders` never populates it, and the field being optional on
 * VendorOrder hid that: every row arrived with it undefined, so the tab could
 * not show a code even though one was live. The only route to it was clicking
 * a row through to the order page, with nothing on the list saying which row
 * to click.
 *
 * The pending-COD payload DOES carry the overlay (settlementRequested /
 * settlementPin / pinEventId / settlementPinExpiresAt, vendor.service.js
 * VA10), and the page already fetches it for the Pay-Riders badge. So this
 * reads what is in hand rather than adding a second source of truth.
 *
 * Grouped by pinEventId: one batch PIN covers N orders, and a card per row
 * would show the same code N times with a per-row amount under it.
 *
 * Copy lives under `settlements.payRiders`, NOT the order-detail screen's
 * `orderDetail.settlementPin` block: this page's `t` is scoped to
 * `vendor.settlements`, so a key filed one level out renders as its own path
 * and type-checks clean (each locale exports its own inferred type).
 */
function CodCodesStrip({
  items,
  t,
}: {
  items: VendorPendingCodItem[];
  t: ReturnType<typeof useTranslations>;
}) {
  const locale = useCurrentLocale();

  const groups = useMemo(() => {
    const byPin = new Map<string, VendorPendingCodItem[]>();
    for (const i of items) {
      // vendor_direct rows are the OPPOSITE direction (the vendor owes the
      // rider a fee) and belong to the Pay-Riders tab. This strip is only the
      // cash the rider is handing over.
      if (i.settlementMode === "vendor_direct") continue;
      if (!i.settlementRequested || !i.pinEventId) continue;
      // SINGLES ONLY. A batch is a decision the vendor has to make — it lives
      // on the Batch tab, where the orders are tickable and the code is
      // withheld until they have chosen. Showing it here too would offer the
      // whole-batch code as a fait accompli, which is the thing we stopped.
      if (i.settlementType === "batch") continue;
      const g = byPin.get(i.pinEventId) ?? [];
      g.push(i);
      byPin.set(i.pinEventId, g);
    }
    return [...byPin.entries()];
  }, [items]);

  if (groups.length === 0) return null;

  return (
    <div className="mb-4 space-y-3">
      {groups.map(([pinEventId, group]) => {
        const first = group[0];
        const total = group.reduce((sum, i) => sum + i.amountDue, 0);
        const isBatch = first.settlementType === "batch" || group.length > 1;

        return (
          <div
            key={pinEventId}
            className="rounded-[var(--radius)] border-2 border-primary bg-card p-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-foreground">
                  {first.riderName
                    ? t("payRiders.rider", { name: first.riderName })
                    : t("payRiders.codeLabel")}
                </p>
                {isBatch && (
                  <span className="mt-1 inline-flex items-center rounded-full border border-primary/40 bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                    {t("payRiders.batchBadge", { count: group.length })}
                  </span>
                )}
              </div>
              <p className="text-lg font-bold tabular-nums text-primary" dir="ltr">
                {formatMoneyWithCurrency(total, locale, DEFAULT_CURRENCY)}
              </p>
            </div>

            <p className="mt-1 text-xs font-medium text-primary">{t("payRiders.codTakeCash")}</p>

            <ul className="mt-3 space-y-1 border-t border-border pt-2">
              {group.map((i) => (
                <li
                  key={i.id}
                  className="flex items-center justify-between text-xs text-muted-foreground"
                >
                  <span className="font-mono">{i.orderNumber}</span>
                  <span className="tabular-nums" dir="ltr">
                    {formatMoneyWithCurrency(i.amountDue, locale, DEFAULT_CURRENCY)}
                  </span>
                </li>
              ))}
            </ul>

            {first.settlementPin ? (
              <CodeReveal
                pin={first.settlementPin}
                expiresAt={first.settlementPinExpiresAt}
                t={t}
              />
            ) : (
              /* Issued to the ADMIN — the rider chose to settle with them and
                 the vendor is not a party to the code. Same read as the Batch
                 dialog, same key. */
              <p className="mt-3 text-xs text-muted-foreground">{t("payRiders.codeNotYours")}</p>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function VendorSettlementsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = use(params);
  const t = useTranslations("vendor.settlements");
  const tAdmin = useTranslations("admin.settlements");
  const router = useRouter();
  const [exportSlot, setExportSlot] = useState<HTMLDivElement | null>(null);

  // Branch scope (spec §B). The order-derived tabs narrow with the header
  // switcher; the BATCH tab is left whole on purpose — GET /settlement's
  // querystring is additionalProperties:false and its rows carry no branchId, so
  // there is nothing to filter on without a backend param to add first.
  const { branchId } = useVendorBranchScope();

  const { data, isLoading, isError } = useVendorOrders({ limit: 200, branchId });
  const items = data?.items ?? [];

  // Vendor-direct rows drive the "Pay Riders" tab and its badge count. The
  // classified pending-COD list is fetched once here so the badge stays live
  // even while another tab is open.
  const pendingCods = useVendorPendingCods(branchId);
  const payRiderItems = useMemo(
    () => (pendingCods.data ?? []).filter((i) => i.settlementMode === "vendor_direct"),
    [pendingCods.data]
  );

  // COD settlement claim — owner only (the server's vendorOwnerOnly rule). The
  // "Claim with admin" badge reads the server's `codClaim` overlay on the
  // pending rows; it is never inferred from the candidates strip.
  const actor = useCurrentActor();
  const canClaim = canRaiseCodSettlement(actor);
  const claimedOrderIds = useMemo(
    () => new Set((pendingCods.data ?? []).filter((i) => !!i.codClaim).map((i) => i.id)),
    [pendingCods.data]
  );

  return (
    <div className="space-y-5">
      {/* Page header */}
      <div className="flex items-center gap-2">
        <Wallet className="h-5 w-5 text-primary shrink-0" />
        <h1 className="text-xl font-bold text-foreground">{t("title")}</h1>
      </div>

      <Tabs defaultValue="individual">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <TabsList>
            <TabsTrigger value="individual">
              <Wallet className="h-4 w-4" />
              {t("tabs.individual")}
            </TabsTrigger>
            <TabsTrigger value="batch">
              <Receipt className="h-4 w-4" />
              {t("tabs.batch")}
            </TabsTrigger>
            <TabsTrigger value="pick-and-pay">
              <KeyRound className="h-4 w-4" />
              {t("tabs.pickAndPay")}
            </TabsTrigger>
            {/* Vendor-direct: the vendor owes the RIDER the delivery fee — kept
              separate from cash COD collection because the money flows the
              other way. No initiate action lives on this tab. */}
            <TabsTrigger value="pay-riders">
              <HandCoins className="h-4 w-4" />
              {t("payRiders.tab")}
              {payRiderItems.length > 0 && (
                <Badge className="ms-1 text-[10px] px-1.5 py-0 rounded-full border font-medium bg-primary/10 text-primary border-primary/20">
                  {payRiderItems.length}
                </Badge>
              )}
            </TabsTrigger>
            {/* VB#1 / VB#10 — same history view as admin. GET /settlement is
              role-scoped server-side, so the vendor sees only their own rows. */}
            <TabsTrigger value="history">
              <History className="h-4 w-4" />
              {tAdmin("history.tab")}
            </TabsTrigger>
          </TabsList>
          {/* Mount point for the History tab's Download menu (portalled in by
              SettlementHistory, so it only shows while that tab is open). */}
          <div ref={setExportSlot} className="ms-auto" />
        </div>

        <TabsContent value="individual" className="mt-4">
          {/* Live COD codes first — the tab's own rows cannot carry them. */}
          <CodCodesStrip items={pendingCods.data ?? []} t={t} />
          {canClaim && <CodClaimCandidatesStrip />}
          <PendingCodsTable
            items={items}
            isLoading={isLoading}
            isError={isError}
            claimedOrderIds={claimedOrderIds}
            onRowClick={(order) =>
              router.push(`/${locale}/vendor/orders/${order.id}?from=settlement`)
            }
          />
        </TabsContent>

        <TabsContent value="batch" className="mt-4">
          <BatchTab
            items={pendingCods.data ?? []}
            isLoading={pendingCods.isLoading}
            isError={pendingCods.isError}
            t={t}
          />
        </TabsContent>

        <TabsContent value="pick-and-pay" className="mt-4">
          <PickPayTab />
        </TabsContent>

        <TabsContent value="pay-riders" className="mt-4">
          <PayRidersTab
            items={payRiderItems}
            isLoading={pendingCods.isLoading}
            isError={pendingCods.isError}
          />
        </TabsContent>

        <TabsContent value="history" className="mt-4">
          <SettlementHistory
            exportSlot={exportSlot}
            onRowClick={(pinEventId) => router.push(`/${locale}/admin/settlements/${pinEventId}`)}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
