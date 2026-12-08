// Mock socket.io-client so this suite never opens a real connection and we avoid
// pulling the transport's runtime into the test. The variable is `mock`-prefixed
// so the hoisted jest.mock factory is allowed to reference it.
const mockSocket = {
  id: "test-socket-id",
  connected: false,
  on: jest.fn(),
  onAny: jest.fn(),
  disconnect: jest.fn(),
  io: { on: jest.fn() },
};

jest.mock("socket.io-client", () => ({
  io: jest.fn(() => mockSocket),
}));

import { io } from "socket.io-client";
import { socketConfig } from "@/socket/config";
import { getSocketIO, closeSocketIO } from "@/socket/socket.io";

describe("Socket integration", () => {
  afterAll(() => {
    closeSocketIO();
  });

  describe("configuration", () => {
    it("exposes sane Socket.IO defaults", () => {
      expect(socketConfig.mode).toBe("socketio");
      expect(socketConfig.socketIOUrl).toMatch(/^https?:\/\//);
      expect(socketConfig.transports).toEqual(expect.arrayContaining(["websocket"]));
      expect(socketConfig.reconnection).toBe(true);
      expect(socketConfig.reconnectionAttempts).toBeGreaterThan(0);
    });
  });

  describe("getSocketIO", () => {
    it("connects to the configured URL and reuses a single instance", () => {
      const first = getSocketIO();
      const second = getSocketIO();

      expect(io).toHaveBeenCalledTimes(1);
      expect(io).toHaveBeenCalledWith(socketConfig.socketIOUrl, expect.any(Object));
      expect(first).toBe(second);
    });

    it("registers connection lifecycle listeners", () => {
      getSocketIO();
      const registered = mockSocket.on.mock.calls.map(([event]) => event);
      expect(registered).toEqual(
        expect.arrayContaining(["connect", "connect_error", "disconnect"])
      );
    });
  });
});
