"use client";

// Live withdrawal freshness — `wallet:withdrawal_updated` (backend
// realtimeService.emitWithdrawalUpdated) fires when any withdrawal request is
// created, marked done or rejected: from this portal, the FoodGo app, or admin.
//
// WHY. Each surface used to refresh only after its OWN mutation, so the same
// vendor saw different balances / reserved amounts on the app and the portal
// until someone reloaded (the app kept "Reserved PKR 30" for an hour after
// admin paid it out). The event lands in vendor:<id> (joined automatically on
// connect for a vendor socket) and tenant:<id>:fleet (admin — subscribed here).

import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { getSocketIO } from "@/socket/socket.io";
import { invalidateRiderMoney, invalidateVendorMoney } from "@/hooks/use-foodgo";

type WithdrawalUpdatedPayload = {
  request?: { ownerType?: "rider" | "vendor"; ownerId?: string | null };
};

/**
 * Refetch every withdrawal / wallet read when a withdrawal request changes.
 *
 * @param options.admin - Subscribe to the admin fleet room (admin pages only).
 * @param options.enabled - Gate the wiring on auth-readiness (defaults to true).
 */
export function useWithdrawalsLive(options: { admin?: boolean; enabled?: boolean } = {}): void {
  const { admin = false, enabled = true } = options;
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!enabled) return;

    const socket = getSocketIO();
    if (!socket.connected) socket.connect();

    function subscribe() {
      if (admin) socket.emit("subscribe", { channel: "fleet" });
    }

    function onUpdated(payload: WithdrawalUpdatedPayload) {
      void queryClient.invalidateQueries({ queryKey: ["withdrawal-requests"] });
      const { ownerType, ownerId } = payload?.request ?? {};
      if (ownerType === "rider") invalidateRiderMoney(queryClient, ownerId);
      else invalidateVendorMoney(queryClient, ownerId);
    }

    if (socket.connected) subscribe();
    socket.on("connect", subscribe);
    socket.on("wallet:withdrawal_updated", onUpdated);

    return () => {
      socket.off("connect", subscribe);
      socket.off("wallet:withdrawal_updated", onUpdated);
    };
  }, [admin, enabled, queryClient]);
}
