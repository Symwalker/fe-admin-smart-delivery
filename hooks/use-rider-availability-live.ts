// hooks/use-rider-availability-live.ts
//
// Live "rider went offline" alerts for operators.
//
// Server-side contract (services/realtime.service.js → emitRiderAvailability):
//   emit  → 'subscribe' { channel: 'fleet' }            (admin-only room)
//   on    ← 'rider:availability' { available, rider: { id, code, name,
//             availabilityStatus, previousStatus, changedAt }, ts }
//   on    ← 'rider:connection'   { online, reason, rider: { id, code, name,
//             availabilityStatus }, ts }   — an ON-duty rider's app went dark
//             (server waits a 30 s grace window first) or came back.
//   on    ← 'rider:wallet_lock'  { riderId, locked, balance, shortfall, reason,
//             forcedOffline, pendingOffDuty, … } — the wallet went below 0 (admin
//             cleared the rider's COD to a vendor) or a top-up brought it back.
//             Emitted to the fleet room by emitRiderWalletLock.
//
// Reuses the socket singleton — never opens a second connection. Joining the
// fleet room a second time (the fleet map also subscribes) is a no-op server
// side, so this can mount in the shell without coordinating with that screen.

"use client";

import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { getSocketIO } from "@/socket/socket.io";
import { playAlertSound } from "@/lib/sound/play-alert";

export type RiderAvailabilityPayload = {
  event: "rider:availability";
  tenantId: string;
  available: boolean;
  rider: {
    id: string;
    code: string;
    name: string;
    availabilityStatus: string;
    previousStatus: string | null;
    changedAt?: string | null;
  };
  ts: number;
};

export type RiderWalletLockPayload = {
  event: "rider:wallet_lock";
  tenantId: string;
  riderId: string;
  locked: boolean;
  balance: string | number;
  shortfall: string | number;
  currency: string;
  reason: "cod_settlement_cleared" | "topup_approved" | "other";
  conflictId: string | null;
  vendorName: string | null;
  amount: string | number | null;
  orderCount: number | null;
  forcedOffline: boolean;
  pendingOffDuty: boolean;
  ts: number;
};

export type RiderConnectionPayload = {
  event: "rider:connection";
  tenantId: string;
  online: boolean;
  reason: string | null;
  rider: { id: string; code: string; name: string; availabilityStatus: string };
  ts: number;
};

/**
 * Server → admin when a rider's app starts / stops reporting a MOCK (spoofed)
 * GPS location. Edges only (backend riderService.reportMockLocation). `via` is
 * the path that caught it.
 */
export type RiderLocationIntegrityPayload = {
  event: "rider:location_integrity";
  tenantId: string;
  mocked: boolean;
  via: "socket" | "transition" | "selfie" | "availability" | null;
  rider: { id: string; code: string; name: string; availabilityStatus: string };
  ts: number;
};

/**
 * Toast when a rider goes OFF duty, and refresh every rider-status view either way.
 *
 * Only the offline edge is surfaced: an operator asked to be told the moment
 * a rider drops off the roster, and a toast per go-online would drown that
 * signal during the morning rush. Both edges invalidate the rider queries so
 * the status chips on the riders list / detail catch up without a reload.
 */
export function useRiderAvailabilityLive(options: { enabled?: boolean } = {}): void {
  const { enabled = true } = options;
  const queryClient = useQueryClient();
  const t = useTranslations("admin.liveAlerts");

  useEffect(() => {
    if (!enabled) return;

    const socket = getSocketIO();
    if (!socket.connected) socket.connect();

    function subscribe() {
      socket.emit("subscribe", { channel: "fleet" });
    }

    // Every screen that shows rider status or presence refetches on the event
    // itself, not on its own poll — the dashboard's Active Riders card polls
    // every 30 s and the fleet snapshot every 3 s, so an off-duty rider kept
    // reading as active long after the offline toast had already fired.
    function refreshRiderPresence(riderId: string | undefined) {
      void queryClient.invalidateQueries({ queryKey: ["admin-riders"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
      void queryClient.invalidateQueries({ queryKey: ["fleet-snapshot"] });
      void queryClient.invalidateQueries({ queryKey: ["nearby-riders"] });
      if (riderId) void queryClient.invalidateQueries({ queryKey: ["rider", riderId] });
    }

    function onAvailability(payload: RiderAvailabilityPayload) {
      refreshRiderPresence(payload?.rider?.id);
      // A repeated "offline" (same status as before) is a no-op heartbeat, not news.
      if (payload?.available || payload?.rider?.previousStatus === "not_available") return;
      const name = payload?.rider?.name?.trim() || payload?.rider?.code || "";
      playAlertSound();
      toast.warning(t("riderOffline", { name, code: payload?.rider?.code ?? "" }), {
        id: `rider-offline-${payload.rider.id}`,
        duration: 8000,
      });
    }

    function onConnection(payload: RiderConnectionPayload) {
      refreshRiderPresence(payload?.rider?.id);
      const name = payload?.rider?.name?.trim() || payload?.rider?.code || "";
      const args = { name, code: payload?.rider?.code ?? "" };
      // One toast id per rider: the "back online" notice REPLACES the "lost
      // connection" one instead of stacking under it.
      const id = `rider-connection-${payload?.rider?.id}`;
      if (payload?.online) {
        // Good news is silent — the chime is reserved for alerts that need a glance.
        toast.success(t("riderReconnected", args), { id, duration: 5000 });
      } else {
        playAlertSound();
        toast.warning(t("riderLostConnection", args), { id, duration: 8000 });
      }
    }

    // Silent on purpose: the lock is a consequence of an admin action (the
    // approver already saw "Rider will be locked") or of a top-up approval.
    // What matters is that the "Wallet locked" badge, the wallet card and every
    // nearby-riders panel stop showing the old state — a locked rider left in
    // the assign list is a button that 422s.
    function onWalletLock(payload: RiderWalletLockPayload) {
      refreshRiderPresence(payload?.riderId);
      if (payload?.riderId) {
        void queryClient.invalidateQueries({ queryKey: ["admin-rider-wallet", payload.riderId] });
      }
    }

    // Mock location: a warning with the chime when it starts (the rider is now
    // off the map and out of assignment), replaced by a quiet success when it
    // stops — one toast id per rider so they never stack.
    function onLocationIntegrity(payload: RiderLocationIntegrityPayload) {
      refreshRiderPresence(payload?.rider?.id);
      const name = payload?.rider?.name?.trim() || payload?.rider?.code || "";
      const args = { name, code: payload?.rider?.code ?? "" };
      const id = `rider-mock-${payload?.rider?.id}`;
      if (payload?.mocked) {
        playAlertSound();
        toast.warning(t("riderMockLocation", args), { id, duration: 10000 });
      } else {
        toast.success(t("riderMockLocationCleared", args), { id, duration: 5000 });
      }
    }

    if (socket.connected) subscribe();
    socket.on("connect", subscribe);
    socket.on("rider:availability", onAvailability);
    socket.on("rider:connection", onConnection);
    socket.on("rider:wallet_lock", onWalletLock);
    socket.on("rider:location_integrity", onLocationIntegrity);

    return () => {
      socket.off("connect", subscribe);
      socket.off("rider:availability", onAvailability);
      socket.off("rider:connection", onConnection);
      socket.off("rider:wallet_lock", onWalletLock);
      socket.off("rider:location_integrity", onLocationIntegrity);
    };
  }, [enabled, queryClient, t]);
}
