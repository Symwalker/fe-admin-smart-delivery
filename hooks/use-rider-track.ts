// hooks/use-rider-track.ts
// Order-scoped live tracking for ONE rider (the order's assigned rider).
//
// Unlike useFleetSnapshot/useFleetSocket (admin-only, whole fleet), this:
//   - seeds from GET /api/v1/tracking/rider/:riderId  (any authed user)
//   - merges live updates from the socket `rider` watch channel
//     (subscribe { channel:'rider', filters:{ riderId } } → watch:rider:<id>)
// so a vendor can track their own order's rider too.

"use client";

import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { axiosInstance } from "@/lib/axios/axios-instance";
import { getSocketIO } from "@/socket/socket.io";

export type RiderPosition = {
  riderId: string;
  lat: number;
  lng: number;
  heading?: number | null;
  speed?: number | null;
  ts: string | number;
};

export function useRiderTrack(riderId?: string | null): {
  position: RiderPosition | null;
  connected: boolean;
} {
  // ── REST snapshot seed (poll so it moves even if the socket is down) ──────
  const { data: snapshot } = useQuery<RiderPosition | null>({
    queryKey: ["rider-track", riderId ?? "none"],
    enabled: !!riderId,
    queryFn: async () => {
      const r = await axiosInstance.get<{ riderId: string; position: RiderPosition | null }>(
        `/api/v1/tracking/rider/${riderId}`
      );
      return r.data.position;
    },
    staleTime: 2_000,
    refetchInterval: 3_000,
  });

  const [position, setPosition] = useState<RiderPosition | null>(null);
  const [connected, setConnected] = useState(false);
  const latestTs = useRef(0);

  // Apply the snapshot when it is newer than what we already have.
  useEffect(() => {
    if (!snapshot) return;
    const ts = new Date(snapshot.ts).getTime();
    if (ts >= latestTs.current) {
      latestTs.current = ts;
      setPosition(snapshot);
    }
  }, [snapshot]);

  // ── Live socket merge ────────────────────────────────────────────────────
  useEffect(() => {
    if (!riderId) return;
    const socket = getSocketIO();
    if (!socket.connected) socket.connect();

    const subscribe = () => socket.emit("subscribe", { channel: "rider", filters: { riderId } });

    function onConnect() {
      setConnected(true);
      subscribe();
    }
    function onDisconnect() {
      setConnected(false);
    }
    function onUpdate(p: RiderPosition) {
      if (p.riderId !== riderId) return;
      const ts = new Date(p.ts).getTime();
      if (ts < latestTs.current) return;
      latestTs.current = ts;
      setPosition(p);
    }

    if (socket.connected) onConnect();
    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("rider:location:update", onUpdate);

    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off("rider:location:update", onUpdate);
    };
  }, [riderId]);

  return { position, connected };
}
