// lib/socket/socket.io.ts
import { io, type Socket } from "socket.io-client";
import { socketConfig } from "./config";
import { getToken, onAuthReset } from "@/lib/cookie/cookie";
import { logger } from "@/logger/logger";

// Tenant subdomain for socket scoping (matches the axios interceptor).
function socketSubdomain(): string {
  if (typeof window !== "undefined") {
    return window.localStorage.getItem("foodgo.selectedTenantId") || "foodgo";
  }
  return "foodgo";
}

let socket: Socket | null = null;

if (typeof window !== "undefined") {
  onAuthReset(() => {
    closeSocketIO();
  });
}

export function getSocketIO(): Socket {
  if (!socket) {
    socket = io(socketConfig.socketIOUrl, {
      autoConnect: socketConfig.autoConnect,
      withCredentials: true,
      reconnection: socketConfig.reconnection,
      reconnectionAttempts: socketConfig.reconnectionAttempts,
      reconnectionDelay: socketConfig.reconnectionDelay,
      reconnectionDelayMax: socketConfig.reconnectionDelayMax,
      randomizationFactor: socketConfig.randomizationFactor,
      timeout: socketConfig.timeout,
      // pingTimeout and pingInterval are server-side configurations
      // pingTimeout: socketConfig.pingTimeout,
      // pingInterval: socketConfig.pingInterval,
      transports: socketConfig.transports,
      upgrade: socketConfig.upgrade,
      // Function form (not a static object): Socket.IO re-evaluates this on
      // every (re)connection attempt, so the socket picks up the admin's JWT
      // the moment they log in. A static object would freeze whatever token
      // existed at creation time (usually "anonymous" pre-login) and every
      // reconnect would keep failing with connect_error.
      auth: (cb: (data: Record<string, unknown>) => void) => {
        cb({
          // Send the logged-in admin's JWT so the backend resolves role + tenant
          // (needed for the admin-only `fleet` room subscription).
          token: getToken() || process.env.NEXT_PUBLIC_SOCKET_TOKEN || "anonymous",
          subdomain: socketSubdomain(),
        });
      },
      extraHeaders: {
        "X-Client-Version": "1.0.0",
        "X-Environment": process.env.NODE_ENV || "development",
        subdomain: socketSubdomain(),
      },
      forceNew: false,
      rememberUpgrade: true,
      closeOnBeforeunload: true,
      autoUnref: false,
      // perMessageDeflate is for WebSocket, not Socket.IO
      // perMessageDeflate: socketConfig.perMessageDeflate,
    });

    // Event listeners with proper logging
    socket.on("connect", () => {
      logger.info({ id: socket?.id }, "[Socket.IO] Connected");
    });

    socket.on("connecting", () => {
      logger.info("[Socket.IO] Connecting...");
    });

    socket.on("connect_error", (err) => {
      logger.error({ error: err?.message }, "[Socket.IO] Connection Error");
    });

    socket.on("disconnect", (reason) => {
      logger.warn({ reason }, "[Socket.IO] Disconnected");
    });

    socket.io.on("reconnect_attempt", (attempt) => {
      logger.info({ attempt }, "[Socket.IO] Reconnect Attempt");
    });

    socket.io.on("reconnect_error", (err) => {
      logger.error({ error: err?.message }, "[Socket.IO] Reconnection Error");
    });

    socket.io.on("reconnect_failed", () => {
      logger.error("[Socket.IO] Reconnection Failed - giving up");
    });

    socket.io.on("reconnect", (attempt) => {
      logger.info({ attempt }, "[Socket.IO] Successfully Reconnected");
    });

    socket.io.on("ping", () => {
      logger.debug("[Socket.IO] Ping sent to server");
    });

    // Note: pong event is not available in socket.io client
    // socket.io.on("pong", () => {
    //   logger.debug("[Socket.IO] Pong received");
    // });

    socket.onAny((event, ...args) => {
      logger.debug({ event, args }, `[Socket.IO] Event received: ${event}`);
    });
  }

  return socket;
}

export function closeSocketIO() {
  if (socket) {
    socket.disconnect();
    logger.info("[Socket.IO] Connection closed manually");
    socket = null;
  }
}
