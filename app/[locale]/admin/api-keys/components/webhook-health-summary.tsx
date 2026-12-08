"use client";

import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import type { ApiKeyWebhookHealth } from "@/hooks/use-foodgo";
import { formatTenantDateTime } from "@/lib/dates/tenant-time";
import type { WebhookState } from "@/validations/api-key-webhook";

/**
 * Badge tone per state. Semantic tokens only — hex here would survive a tenant
 * re-brand and read as the wrong colour on their palette.
 */
const STATE_CLASS: Record<WebhookState, string> = {
  off: "bg-muted text-muted-foreground border-transparent",
  active: "bg-success/15 text-success border-transparent",
  failing: "bg-destructive/15 text-destructive border-transparent",
  paused: "bg-warning/15 text-warning border-transparent",
  suspended: "bg-muted text-muted-foreground border-transparent line-through",
};

export function WebhookStateBadge({ state }: { state: WebhookState }) {
  const t = useTranslations("admin.apiKeys.webhook.state");
  return (
    <Badge variant="outline" className={STATE_CLASS[state]}>
      {t(state)}
    </Badge>
  );
}

/** The health strip at the top of the settings sheet: state, last success/failure, backlog. */
export function WebhookHealthSummary({ health }: { health: ApiKeyWebhookHealth }) {
  const t = useTranslations("admin.apiKeys.webhook");
  const when = (v: string | null) => (v ? formatTenantDateTime(v) : t("never"));

  return (
    <div className="rounded-[var(--radius)] border border-border bg-muted/30 p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <WebhookStateBadge state={health.state} />
        {health.pending > 0 ? (
          <span className="text-muted-foreground tabular-nums">
            {t("backlog", { count: health.pending })}
          </span>
        ) : null}
        {health.dead24h > 0 ? (
          <span className="text-destructive tabular-nums">
            {t("deadToday", { count: health.dead24h })}
          </span>
        ) : null}
      </div>
      <dl className="mt-2 grid grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-2">
        <div className="flex justify-between gap-2">
          <dt className="text-muted-foreground">{t("lastSuccess")}</dt>
          <dd className="tabular-nums" dir="ltr">
            {when(health.lastSuccessAt)}
          </dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-muted-foreground">{t("lastFailure")}</dt>
          <dd className="tabular-nums" dir="ltr">
            {when(health.lastFailureAt)}
          </dd>
        </div>
      </dl>
      {health.lastError ? (
        <p
          className="mt-2 truncate font-mono text-xs text-destructive"
          dir="ltr"
          title={health.lastError}
        >
          {health.lastStatusCode ? `${health.lastStatusCode} · ` : ""}
          {health.lastError}
        </p>
      ) : null}
    </div>
  );
}
