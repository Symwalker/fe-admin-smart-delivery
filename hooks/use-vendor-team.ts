// Vendor team management hooks — sub-users (zone+shift) and shift config.
// All requests go through axiosInstance (JWT + x-subdomain auto-attached).
// The backend resolves the owner's vendorId from the JWT — never passed in body/query.
// Shared cross-stack contract (Phase-6 #6):
//   GET/POST   /api/v1/vendor/sub-users
//   PATCH/DELETE /api/v1/vendor/sub-users/:id
//   GET/POST   /api/v1/vendor/shifts
//   PATCH/DELETE /api/v1/vendor/shifts/:id

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { axiosInstance } from "@/lib/axios/axios-instance";
import type {
  VendorSubUserValues,
  VendorSubUserRole,
  VendorShiftValues,
} from "@/validations/vendorTeam";

// ─── Sub-user types ────────────────────────────────────────────────────────────

export type VendorSubUserStatus = "active" | "suspended";

/** One sub-user row returned by GET /api/v1/vendor/sub-users. */
export type VendorSubUser = {
  id: string;
  userId: string;
  fullName: string;
  phone: string | null;
  email: string;
  /**
   * Team role (spec §A). Optional on the wire so a client that renders a row
   * written before the column existed still works — those rows are `staff`,
   * which is the column default.
   */
  role?: VendorSubUserRole | null;
  /**
   * Assigned branches — the scope axis. Empty means "fall back to zones", which
   * is exactly how every pre-existing sub-user keeps working unchanged.
   */
  branchIds?: string[];
  branchNames?: string[];
  zoneIds: string[];
  zoneNames: string[];
  shiftIds: string[];
  shiftNames: string[];
  status: VendorSubUserStatus;
  createdAt: string;
};

export type VendorSubUsersResponse = {
  count: number;
  items: VendorSubUser[];
};

// ─── Shift types ───────────────────────────────────────────────────────────────

/** One shift row returned by GET /api/v1/vendor/shifts. */
export type VendorShift = {
  id: string;
  name: string;
  /** Minutes from midnight (0–1439). */
  startMinute: number;
  /** Minutes from midnight (0–1439). When <= startMinute the shift is overnight. */
  endMinute: number;
  isActive: boolean;
  sortOrder: number;
  createdAt: string;
};

export type VendorShiftsResponse = {
  count: number;
  items: VendorShift[];
};

// ─── Sub-user queries ───────────────────────────────────────────────────────────

export function useVendorSubUsers() {
  return useQuery({
    queryKey: ["vendor-sub-users"],
    queryFn: async () => {
      const r = await axiosInstance.get<VendorSubUsersResponse>("/api/v1/vendor/sub-users");
      return r.data;
    },
    staleTime: 15_000,
    retry: (failureCount, error: unknown) => {
      const status = (error as { response?: { status?: number } })?.response?.status;
      // Don't hammer the endpoint while it's still being deployed (404) or when
      // a sub-user lands here and gets forbidden (403).
      if (status === 404 || status === 403) return false;
      return failureCount < 2;
    },
  });
}

// ─── Shift queries ──────────────────────────────────────────────────────────────

export function useVendorShifts() {
  return useQuery({
    queryKey: ["vendor-shifts"],
    queryFn: async () => {
      const r = await axiosInstance.get<VendorShiftsResponse>("/api/v1/vendor/shifts");
      return r.data;
    },
    staleTime: 30_000,
    retry: (failureCount, error: unknown) => {
      const status = (error as { response?: { status?: number } })?.response?.status;
      if (status === 404 || status === 403) return false;
      return failureCount < 2;
    },
  });
}

// ─── Sub-user mutations ─────────────────────────────────────────────────────────

export function useCreateVendorSubUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: VendorSubUserValues) => {
      const r = await axiosInstance.post<{ success: boolean; data: VendorSubUser }>(
        "/api/v1/vendor/sub-users",
        payload
      );
      return r.data.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["vendor-sub-users"] });
    },
  });
}

/**
 * Update a sub-user. Password is optional on edit — omit it (don't send an empty
 * string) to keep the current credential.
 */
export function useUpdateVendorSubUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      ...payload
    }: Partial<VendorSubUserValues> & { id: string; status?: VendorSubUserStatus }) => {
      const r = await axiosInstance.patch<{ success: boolean; data: VendorSubUser }>(
        `/api/v1/vendor/sub-users/${id}`,
        payload
      );
      return r.data.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["vendor-sub-users"] });
    },
  });
}

export function useDeleteVendorSubUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const r = await axiosInstance.delete<{ success: boolean }>(`/api/v1/vendor/sub-users/${id}`);
      return r.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["vendor-sub-users"] });
    },
  });
}

// ─── Shift mutations ────────────────────────────────────────────────────────────

export function useCreateVendorShift() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: VendorShiftValues) => {
      const r = await axiosInstance.post<{ success: boolean; data: VendorShift }>(
        "/api/v1/vendor/shifts",
        payload
      );
      return r.data.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["vendor-shifts"] });
    },
  });
}

export function useUpdateVendorShift() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...payload }: Partial<VendorShiftValues> & { id: string }) => {
      const r = await axiosInstance.patch<{ success: boolean; data: VendorShift }>(
        `/api/v1/vendor/shifts/${id}`,
        payload
      );
      return r.data.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["vendor-shifts"] });
      // Sub-user rows embed shiftNames — refresh them so renames propagate.
      void queryClient.invalidateQueries({ queryKey: ["vendor-sub-users"] });
    },
  });
}

export function useDeleteVendorShift() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const r = await axiosInstance.delete<{ success: boolean }>(`/api/v1/vendor/shifts/${id}`);
      return r.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["vendor-shifts"] });
      void queryClient.invalidateQueries({ queryKey: ["vendor-sub-users"] });
    },
  });
}
