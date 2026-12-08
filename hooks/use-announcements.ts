// hooks/use-announcements.ts
// React Query hooks for the /api/v1/announcement admin module.
// All requests go through axiosInstance (auth + subdomain auto-attached).
//
// Fixed cross-stack contract:
//   GET  /api/v1/announcement?page&limit&audience&status (admin)
//        → { success, count, items: [<announcement>] }
//   POST /api/v1/announcement (admin)
//        body { title, body, imageUrl?, category, audience, targetUserIds? }
//        → { success, data: <announcement> }

"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { axiosInstance } from "@/lib/axios/axios-instance";
import type {
  AnnouncementAudience,
  AnnouncementCategory,
  AnnouncementFormValues,
} from "@/validations/announcementValidation";

// ─── Types (camelCase — matches the shared contract) ───────────────────────────

export type AnnouncementStatus = "draft" | "scheduled" | "sent";

export type Announcement = {
  id: string;
  title: string;
  body: string;
  imageUrl: string | null;
  category: AnnouncementCategory;
  audience: AnnouncementAudience;
  /** USER ids of the targeted recipients (only set when audience === "specific"). */
  targetUserIds: string[] | null;
  status: AnnouncementStatus;
  scheduledAt: string | null;
  createdByUserId: string;
  sentAt: string | null;
};

export type AnnouncementListParams = {
  page?: number;
  limit?: number;
  audience?: AnnouncementAudience;
  status?: AnnouncementStatus;
};

type AnnouncementsResponse = {
  success: boolean;
  count: number;
  items: Announcement[];
};

type CreateAnnouncementResponse = {
  success: boolean;
  data: Announcement;
};

// ─── Query key ─────────────────────────────────────────────────────────────────

const ANNOUNCEMENTS_KEY = "announcements" as const;

// ─── Queries ───────────────────────────────────────────────────────────────────

/**
 * Lists announcements (history). Empty / undefined params are dropped so the
 * backend's strict schema never receives blank query values.
 */
export function useAnnouncements(params: AnnouncementListParams = {}) {
  const cleaned: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue;
    if (typeof value === "string" && value.trim() === "") continue;
    cleaned[key] = value;
  }

  return useQuery<AnnouncementsResponse>({
    queryKey: [ANNOUNCEMENTS_KEY, cleaned],
    queryFn: async () => {
      const r = await axiosInstance.get<AnnouncementsResponse>("/api/v1/announcement", {
        params: cleaned,
      });
      return r.data;
    },
    // Backend module ships in a parallel workstream. If it isn't live yet, fail
    // quietly so the composer screen still renders (empty history) instead of
    // hammering the endpoint.
    retry: (failureCount, error: unknown) => {
      const status = (error as { response?: { status?: number } })?.response?.status;
      if (status === 404 || status === 401 || status === 403) return false;
      return failureCount < 2;
    },
  });
}

// ─── Mutations ───────────────────────────────────────────────────────────────

/**
 * Creates (and immediately sends) an announcement. Invalidates the history list
 * on success and surfaces success/error feedback via sonner.
 */
export function useCreateAnnouncement() {
  const queryClient = useQueryClient();
  const t = useTranslations("admin.announcements");

  return useMutation({
    mutationFn: async (payload: AnnouncementFormValues) => {
      // Only send fields the contract defines. targetUserIds is omitted unless
      // the audience is "specific".
      const body: {
        title: string;
        body: string;
        category: AnnouncementCategory;
        audience: AnnouncementAudience;
        imageUrl?: string;
        targetUserIds?: string[];
      } = {
        title: payload.title,
        body: payload.body,
        category: payload.category,
        audience: payload.audience,
      };
      if (payload.imageUrl) body.imageUrl = payload.imageUrl;
      if (payload.audience === "specific") body.targetUserIds = payload.targetUserIds ?? [];

      const r = await axiosInstance.post<CreateAnnouncementResponse>("/api/v1/announcement", body);
      return r.data.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [ANNOUNCEMENTS_KEY] });
      toast.success(t("toast.success"));
    },
    onError: (error: unknown) => {
      const message =
        (error as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        (error instanceof Error ? error.message : undefined);
      toast.error(t("toast.error"), { description: message });
    },
  });
}
