"use client";

import { useCallback } from "react";
import { useTranslations } from "next-intl";
import { formatTenantDate, formatTenantTime, tenantYmd } from "@/lib/dates/tenant-time";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * WhatsApp-style list time: the clock time for today, "Yesterday", otherwise
 * the date. Days are PKT calendar days (tenantYmd), not the browser's — a chat
 * at 11 PM PKT must not read as "Yesterday" on a machine set to another zone.
 */
export function useChatTime(): (iso: string | null | undefined) => string {
  const t = useTranslations("admin.orderChats.time");
  return useCallback(
    (iso) => {
      if (!iso) return "";
      const at = new Date(iso);
      if (Number.isNaN(at.getTime())) return "";
      const day = tenantYmd(at);
      if (day === tenantYmd(new Date())) {
        return formatTenantTime(at, { hour: "2-digit", minute: "2-digit" });
      }
      if (day === tenantYmd(new Date(Date.now() - DAY_MS))) return t("yesterday");
      return formatTenantDate(at, { day: "2-digit", month: "short" });
    },
    [t]
  );
}
