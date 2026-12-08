// Storage-usage hook (admin-only).
// All requests go through axiosInstance (JWT + x-subdomain auto-attached).
// Contract (backend being added in parallel):
//   GET /api/v1/admin/storage/usage  →  { success, data: StorageUsage }
// Files are on local disk for now (driver 'local'); moving to S3 later.
// Fails quietly if the endpoint 404s before the backend ships — no retry storm.

import { useQuery } from "@tanstack/react-query";
import { axiosInstance } from "@/lib/axios/axios-instance";

export type StorageDriver = "local" | "s3";

/** Upload bucket categories the backend splits usage by. */
export type StorageCategory = "image" | "video" | "audio" | "file";

export type StorageCategoryUsage = {
  bytes: number;
  count: number;
};

export type StorageUsage = {
  driver: StorageDriver;
  /** Raw total in bytes — render pinned dir="ltr". */
  totalBytes: number;
  /** Pre-formatted human size from the backend, e.g. "1.2 GB". */
  totalHuman: string;
  fileCount: number;
  byCategory: Record<StorageCategory, StorageCategoryUsage>;
  uploadPath: string;
  baseUrl: string;
};

/** Stable category order for the breakdown UI (locale-independent). */
export const STORAGE_CATEGORIES: readonly StorageCategory[] = [
  "image",
  "video",
  "audio",
  "file",
] as const;

export function useStorageUsage() {
  return useQuery({
    queryKey: ["admin-storage-usage"],
    queryFn: async () => {
      const res = await axiosInstance.get<{ success: boolean; data: StorageUsage }>(
        "/api/v1/admin/storage/usage"
      );
      return res.data.data;
    },
    staleTime: 60_000,
    refetchInterval: 60_000,
    // Endpoint may not exist yet (backend in parallel) and a vendor reaching it
    // would be forbidden — don't spam retries on 404/403.
    retry: false,
  });
}
