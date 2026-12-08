"use client";

// components/shared/auto-assign-toggle.tsx
// The Auto Order Assign master control — ONE component, rendered on the operator
// orders board (app/[locale]/admin/orders); the navbar shows a read-only ON/OFF
// pill (AutoAssignNavbarBadge) that links there. There is no
// second copy of this switch anywhere; both surfaces read the same React Query
// key (AUTO_ASSIGN_QUERY_KEY), so flipping it on one page updates the other, and
// the 10s refetchInterval converges a second dispatcher's tab.
//
//   GET   /api/v1/admin/settings/auto-assign       (hooks/use-auto-assign.ts)
//   PATCH /api/v1/admin/settings/auto-assign
//   POST  /api/v1/admin/orders/auto-assign-pending
//
// Copy rules this file exists to enforce:
//   • never say "instantly" and never quote a bare "10 seconds" — the honest
//     window is waitSeconds … waitSeconds + sweepEveryMs, and BOTH numbers come
//     from the server, so the text cannot drift from the backend tunables;
//   • turning automation OFF is never gated behind a confirm dialog;
//   • an order the sweep could not place stays visible in the list it was
//     already in, and the bar says why.
// Layout is logical-property only (ps/pe/ms/me/text-start) and every number is
// pinned dir="ltr" + tabular-nums so RTL locales read correctly.

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { toast } from "sonner";
import { Zap, AlertTriangle, MapPin } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/tailwindUtils/utils";
import { useCurrentActor } from "@/hooks/use-current-actor";
import { useAppSelector } from "@/redux/store";
import { hasScreenAccess } from "@/lib/auth/portal-roles";
import { useCurrentLocale } from "@/hooks/use-current-locale";
import {
  useAutoAssignSettings,
  useUpdateAutoAssign,
  useAutoAssignPending,
  type AutoAssignSettings,
} from "@/hooks/use-auto-assign";
import { waitSecondsSchema, WAIT_SECONDS_MIN, WAIT_SECONDS_MAX } from "@/validations/auto-assign";
import { formatTenantTime } from "@/lib/dates/tenant-time";

/** ms → whole-ish seconds for display (5000 → 5, 1500 → 1.5). */
function toSeconds(ms: number): number {
  return Math.round((ms / 1000) * 10) / 10;
}

/** Locale-independent clock for the last-sweep line; falls back to the raw string. */
function formatRunTime(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : formatTenantTime(d);
}

// ─── ON / OFF pill ───────────────────────────────────────────────────────────
// Badge ships only default | secondary | destructive | outline — an unknown
// variant name silently falls back to `default` (primary), which reads as
// ON-looking in BOTH states. So the ON tone is an explicit className on the
// outline variant, matching how StorageUsageCard tints its driver badge.

function StateBadge({
  enabled,
  onLabel,
  offLabel,
}: {
  enabled: boolean;
  onLabel: string;
  offLabel: string;
}) {
  return (
    <Badge
      variant="outline"
      className={cn(
        "gap-1.5 text-[10px] font-semibold uppercase tracking-wide",
        enabled
          ? "border-success/30 bg-success/10 text-success"
          : "border-border bg-muted/40 text-muted-foreground"
      )}
    >
      {enabled && (
        <span className="relative flex h-1.5 w-1.5 shrink-0">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-75" />
          <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-success" />
        </span>
      )}
      {enabled ? onLabel : offLabel}
    </Badge>
  );
}

/**
 * ON / OFF pill for the top navbar, on every operator page. The navbar is the
 * brand colour, so it carries its own light tones instead of StateBadge's.
 * Read-only by design — the one switch stays on the Orders board (the pill
 * links there), so automation can't be flipped by a stray click in the header.
 */
export function AutoAssignNavbarBadge({ className }: { className?: string }) {
  const t = useTranslations("admin.autoAssign");
  const locale = useCurrentLocale();
  const { isOperator, role } = useCurrentActor();
  const permissions = useAppSelector((s) => s.login.user?.permissions || []);
  const { data } = useAutoAssignSettings();

  // Only for operators who work the orders queue (employees need Orders access).
  if (!isOperator || !hasScreenAccess(role, permissions, "orders") || !data) return null;

  return (
    <Link
      href={`/${locale}/admin/orders`}
      data-testid="auto-assign-navbar-badge"
      data-state={data.enabled ? "on" : "off"}
      title={t("navbarHint")}
      className={cn(
        "inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold transition-colors",
        "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-white/60",
        data.enabled
          ? "border-white/60 bg-white text-success hover:bg-white/90"
          : "border-white/30 bg-white/10 text-white/90 hover:bg-white/20",
        className
      )}
    >
      <Zap className="h-3.5 w-3.5 shrink-0" aria-hidden />
      <span>{t("title")}</span>
      <span className="inline-flex items-center gap-1 uppercase tracking-wide">
        {data.enabled ? (
          <span className="relative flex h-1.5 w-1.5 shrink-0">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-75" />
            <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-success" />
          </span>
        ) : (
          <span className="inline-flex h-1.5 w-1.5 shrink-0 rounded-full bg-white/60" />
        )}
        {data.enabled ? t("on") : t("off")}
      </span>
    </Link>
  );
}

// ─── The bar ─────────────────────────────────────────────────────────────────

type ConfirmMode = "enable" | "runNow" | null;

export function AutoAssignToggleBar({ className }: { className?: string }) {
  const t = useTranslations("admin.autoAssign");
  const locale = useCurrentLocale();
  // Operator-only, exactly like StorageUsageCard on the dashboard: the routes
  // are admin/supervisor-only and PortalRoleGuard does NOT evict a vendor who
  // deep-links to /admin, so this client gate is real (the server's requireRole
  // is the authority; this only keeps a dead control off a vendor's screen).
  const { isOperator } = useCurrentActor();

  const { data, isLoading, isError, refetch } = useAutoAssignSettings();
  const update = useUpdateAutoAssign();
  const runPending = useAutoAssignPending();

  const [confirmMode, setConfirmMode] = useState<ConfirmMode>(null);
  // Draft wins over the server value while the operator is typing, so the 10s
  // poll can't yank the digits out from under them; committing clears it so the
  // field follows the server again.
  const [waitDraft, setWaitDraft] = useState<string | null>(null);

  // Fresh count at the moment of confirmation — the dialog quotes N, and a stale
  // N is exactly the number an operator would hold us to.
  useEffect(() => {
    if (confirmMode) void refetch();
  }, [confirmMode, refetch]);

  if (!isOperator) return null;

  const enabled = data?.enabled ?? false;
  const waitSeconds = data?.waitSeconds ?? 0;
  const maxActivePerRider = data?.maxActivePerRider ?? null;
  const batchLimit = data?.batchLimit ?? 0;
  const tickSeconds = toSeconds(data?.sweepEveryMs ?? 0);
  const pendingCount = data?.pendingCount ?? 0;
  const lastRun = data?.lastRun ?? null;
  // What the dialogs promise: pending MINUS the orders auto-assign leaves for a
  // person (area / price check / no zone). Quoting the raw pendingCount promised
  // orders the sweep will never take. Unknown (null) blocker counts subtract 0.
  const assignableCount = Math.max(
    0,
    pendingCount -
      (data?.pendingNeedsArea ?? 0) -
      (data?.pendingNeedsPriceCheck ?? 0) -
      (data?.pendingNoZone ?? 0)
  );
  const busy = update.isPending || runPending.isPending;
  /** The server has answered at least once — until then we assert nothing. */
  const ready = !!data;

  function handleToggle(next: boolean) {
    // ON dispatches real orders to real riders → confirm. OFF stops automation
    // and must never be gated.
    if (next) {
      setConfirmMode("enable");
      return;
    }
    update.mutate(
      { enabled: false },
      {
        onSuccess: () => toast.success(t("turnedOff")),
        onError: (err) => toast.error(t("updateError"), { description: errorText(err) }),
      }
    );
  }

  function confirmEnable() {
    update.mutate(
      { enabled: true },
      {
        onSuccess: () => {
          setConfirmMode(null);
          toast.success(t("turnedOn"));
        },
        onError: (err) => toast.error(t("updateError"), { description: errorText(err) }),
      }
    );
  }

  function confirmRunNow() {
    runPending.mutate(
      {},
      {
        onSuccess: (result) => {
          setConfirmMode(null);
          toast.success(
            t("runNowResult", { assigned: result.assigned, attempted: result.attempted })
          );
        },
        onError: (err) => toast.error(t("runNowError"), { description: errorText(err) }),
      }
    );
  }

  function commitWait() {
    if (waitDraft === null) return;
    const raw = waitDraft.trim();
    // Blank reverts rather than parsing: z.coerce turns "" into 0, and 0 is a
    // LEGAL value here, so an empty field would silently mean "assign at once".
    if (raw === "") {
      setWaitDraft(null);
      return;
    }
    const parsed = waitSecondsSchema.safeParse(raw);
    if (!parsed.success) {
      toast.error(t("waitInvalid", { min: WAIT_SECONDS_MIN, max: WAIT_SECONDS_MAX }));
      return;
    }
    if (parsed.data === waitSeconds) {
      setWaitDraft(null);
      return;
    }
    update.mutate(
      { waitSeconds: parsed.data },
      {
        onSuccess: (fresh) => {
          setWaitDraft(null);
          toast.success(t("waitSaved", { seconds: fresh.waitSeconds }));
        },
        onError: (err) => toast.error(t("updateError"), { description: errorText(err) }),
      }
    );
  }

  return (
    <div className={cn("w-full", className)}>
      <div className="mx-auto w-full max-w-3xl rounded-[var(--radius)] border border-border bg-card px-4 py-3">
        {/* Control row */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <Switch
            checked={enabled}
            onCheckedChange={handleToggle}
            disabled={busy || isLoading || isError}
            aria-label={t("title")}
          />
          <span className="flex min-w-0 items-center gap-2">
            <Zap className="h-4 w-4 shrink-0 text-muted-foreground" />
            <span className="text-sm font-semibold text-foreground">{t("title")}</span>
            {/* No badge until the server has answered. Defaulting to "Off" during
                the first load would assert automation is stopped when it may be
                running — the one thing this control must never get wrong. */}
            {ready && <StateBadge enabled={enabled} onLabel={t("on")} offLabel={t("off")} />}
          </span>

          <span className="ms-auto flex flex-wrap items-center gap-2">
            {pendingCount > 0 && (
              <span className="text-xs text-muted-foreground" dir="ltr">
                <span className="tabular-nums">{pendingCount}</span> <span>{t("pendingNow")}</span>
              </span>
            )}

            {/* The wait window is meaningless while automation is off. */}
            {enabled && (
              <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <span>{t("waitLabel")}</span>
                <Input
                  type="number"
                  inputMode="numeric"
                  dir="ltr"
                  min={WAIT_SECONDS_MIN}
                  max={WAIT_SECONDS_MAX}
                  aria-label={t("waitLabel")}
                  value={waitDraft ?? String(waitSeconds)}
                  disabled={busy}
                  onChange={(e) => setWaitDraft(e.target.value)}
                  onBlur={commitWait}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      commitWait();
                    }
                  }}
                  className="h-8 w-16 text-center text-xs tabular-nums"
                />
                <span>{t("waitUnit")}</span>
              </label>
            )}

            {/* The manual "do it now" counterpart — deliberately available while
                the toggle is OFF, so turning automation off does not leave an
                operator with no bulk action at all. */}
            <Button
              size="sm"
              variant="outline"
              disabled={busy || pendingCount === 0}
              onClick={() => setConfirmMode("runNow")}
              className="h-8 rounded-[var(--radius-pill)] text-xs"
            >
              {runPending.isPending ? t("runNowRunning") : t("runNow")}
            </Button>
          </span>
        </div>

        {/* Helper / status block */}
        <div className="mt-2 space-y-1">
          {/* The dispatch rules are fixed (no longer a zone-mode setting), so
              they are stated, not offered — on or off, they also govern the
              one-shot "assign pending now". */}
          {ready && maxActivePerRider != null && (
            <p className="text-xs text-muted-foreground">
              {t("rules", { cap: maxActivePerRider })}
            </p>
          )}
          {ready && <LeftForYouLine data={data} t={t} />}
          {isError ? (
            <p className="text-xs text-destructive">{t("statusError")}</p>
          ) : !ready ? null : enabled ? (
            <>
              <p className="text-xs text-muted-foreground">
                {t("waitHelp", {
                  wait: waitSeconds,
                  tick: tickSeconds,
                  min: waitSeconds,
                  max: waitSeconds + tickSeconds,
                })}
              </p>
              <SweepStatusLine lastRun={lastRun} t={t} />
              {lastRun && lastRun.skippedNoRider > 0 && (
                <p className="flex flex-wrap items-center gap-1.5 text-xs text-warning">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    {t("statusNoRider", { count: lastRun.skippedNoRider, tick: tickSeconds })}
                  </span>
                  <Link
                    href={`/${locale}/admin/live-map`}
                    className="inline-flex items-center gap-1 font-medium underline underline-offset-2"
                  >
                    <MapPin className="h-3 w-3 shrink-0" />
                    {t("viewRiders")}
                  </Link>
                </p>
              )}
              {/* WS3b — HARD zone mode strands orders by design; this line is
                  the mitigation that ships with it. Silence here would be a
                  pending backlog nobody can see. */}
              {lastRun && (lastRun.skippedNoZoneRider ?? 0) > 0 && (
                <p className="flex flex-wrap items-center gap-1.5 text-xs text-warning">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    {t("statusNoZoneRider", {
                      count: lastRun.skippedNoZoneRider ?? 0,
                      tick: tickSeconds,
                    })}
                  </span>
                  <Link
                    href={`/${locale}/admin/live-map`}
                    className="inline-flex items-center gap-1 font-medium underline underline-offset-2"
                  >
                    <MapPin className="h-3 w-3 shrink-0" />
                    {t("viewRiders")}
                  </Link>
                </p>
              )}
            </>
          ) : (
            <p className="text-xs text-muted-foreground">{t("offHint")}</p>
          )}
        </div>
      </div>

      {/* Confirm — ON and "assign now" both dispatch real orders to real riders.
          There is no OFF confirmation on purpose. */}
      <Dialog open={confirmMode !== null} onOpenChange={(open) => !open && setConfirmMode(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {confirmMode === "runNow" ? t("runNowTitle") : t("switchOnConfirmTitle")}
            </DialogTitle>
            <DialogDescription>
              {confirmMode === "runNow"
                ? t("runNowBody", { count: assignableCount })
                : t("switchOnConfirmBody", { count: assignableCount })}
            </DialogDescription>
          </DialogHeader>

          {/* Explains why only `batchLimit` orders move on the first tick — the
              question every dispatcher asks after flipping a backlog on. */}
          {confirmMode === "enable" && pendingCount > batchLimit && (
            <p className="rounded-[var(--radius)] border border-border bg-muted/30 p-3 text-xs text-muted-foreground">
              {t("switchOnConfirmBatch", { batchLimit, seconds: tickSeconds })}
            </p>
          )}

          <DialogFooter className="gap-2 sm:gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setConfirmMode(null)}
              className="rounded-[var(--radius-pill)]"
            >
              {t("cancel")}
            </Button>
            <Button
              type="button"
              disabled={busy}
              onClick={confirmMode === "runNow" ? confirmRunNow : confirmEnable}
              className="rounded-[var(--radius-pill)] bg-primary text-primary-foreground hover:bg-primary/90"
            >
              {confirmMode === "runNow" ? t("runNowCta") : t("switchOnConfirmCta")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ─── Orders auto-assign leaves for a person ──────────────────────────────────
// "Area required" and "Check price" (the red rows) and zone-less orders are
// never auto-assigned. Without this line an operator sees automation ON and
// orders still waiting, with no reason. A null count (server couldn't read it)
// is skipped, never shown as 0.

function LeftForYouLine({
  data,
  t,
}: {
  data: AutoAssignSettings | undefined;
  t: ReturnType<typeof useTranslations>;
}) {
  const parts = [
    { count: data?.pendingNeedsArea, key: "leftNeedsArea" },
    { count: data?.pendingNeedsPriceCheck, key: "leftNeedsPrice" },
    { count: data?.pendingNoZone, key: "leftNoZone" },
  ].filter((p): p is { count: number; key: string } => typeof p.count === "number" && p.count > 0);
  if (parts.length === 0) return null;
  return (
    <p
      className="flex flex-wrap items-center gap-1.5 text-xs text-warning"
      data-testid="auto-assign-left-for-you"
    >
      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
      <span>{t("leftForYou")}</span>
      <span dir="auto">{parts.map((p) => t(p.key, { count: p.count })).join(" · ")}</span>
    </p>
  );
}

// ─── Last-sweep line ─────────────────────────────────────────────────────────

function SweepStatusLine({
  lastRun,
  t,
}: {
  lastRun: AutoAssignSettings["lastRun"];
  t: ReturnType<typeof useTranslations>;
}) {
  // Before the first tick of a fresh backend process lastRun is null — say so
  // rather than implying a successful run that never happened.
  if (!lastRun) {
    return <p className="text-xs text-muted-foreground">{t("statusWaiting")}</p>;
  }

  const time = formatRunTime(lastRun.at);

  if (lastRun.attempted === 0) {
    return (
      <p className="text-xs text-muted-foreground" dir="auto">
        {t("statusIdle", { time })}
      </p>
    );
  }

  return (
    <p className="text-xs text-muted-foreground" dir="auto">
      {t("statusAssigned", { count: lastRun.assigned, time })}
    </p>
  );
}

/** Prefer the server's message (axios error body) over a generic client string. */
function errorText(err: unknown): string | undefined {
  const fromBody = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
  if (fromBody) return fromBody;
  return err instanceof Error ? err.message : undefined;
}
