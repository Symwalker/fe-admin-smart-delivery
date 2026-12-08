// ConflictStatusControl on a COD settlement claim — rendered, not just the
// pure rule. A CLEARED claim moved money; the server refuses to reopen it
// (409 cod_settlement_already_cleared), so the control must offer no action at
// all. A pending claim labels `closed` as "Reject claim", and only for an
// approver (admin / super_admin / employee with `settlements`).

import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Conflict } from "@/hooks/use-conflicts";

jest.mock("next-intl", () => ({
  __esModule: true,
  // Echo the full key so assertions can tell "cod.reject" from "closeTicket".
  useTranslations: (ns?: string) => {
    const t = (key: string) => (ns ? `${ns}.${key}` : key);
    t.has = () => true;
    return t;
  },
}));

const viewer = { role: "admin", permissions: [] as string[] };
jest.mock("@/hooks/use-current-user", () => ({
  __esModule: true,
  useCurrentUser: () => ({
    userId: "admin-1",
    role: viewer.role,
    isAdmin: ["admin", "super_admin", "employee"].includes(viewer.role),
    isVendor: false,
    name: "Admin",
    isOwn: () => false,
  }),
}));
jest.mock("@/redux/store", () => ({
  __esModule: true,
  useAppSelector: (sel: (s: unknown) => unknown) =>
    sel({ login: { user: { permissions: viewer.permissions } } }),
}));
jest.mock("@/lib/axios/axios-instance", () => ({
  __esModule: true,
  axiosInstance: { get: jest.fn(), post: jest.fn(), patch: jest.fn() },
}));

import { ConflictStatusControl } from "@/components/shared/conflict-status-control";

function claim(outcome: "pending" | "cleared" | "rejected", status: Conflict["status"]): Conflict {
  return {
    id: "c-1",
    orderId: null,
    orderNumber: null,
    vendorName: "Burger Hub",
    riderName: "Ali",
    vendorId: "v-1",
    riderId: "r-1",
    raisedByUserId: "vendor-user",
    raisedByRole: "vendor",
    category: "cod_settlement",
    description: "Rider has not settled",
    status,
    conversationId: "conv-1",
    resolutionNote: null,
    assignedAdminId: null,
    resolvedAt: null,
    createdAt: "2026-10-20T10:00:00.000Z",
    codSettlement: {
      outcome,
      claimAmount: "4500.00",
      orderCount: 3,
      snapshotAt: "2026-10-20T10:00:00.000Z",
      orderIds: ["o-1", "o-2", "o-3"],
      clearedAmount: outcome === "cleared" ? "4500.00" : null,
      clearedOrderCount: outcome === "cleared" ? 3 : null,
      clearedAt: outcome === "cleared" ? "2026-10-21T10:00:00.000Z" : null,
      clearedBy: outcome === "cleared" ? "admin-1" : null,
    },
  };
}

function renderControl(conflict: Conflict) {
  const client = new QueryClient();
  return render(
    <QueryClientProvider client={client}>
      <ConflictStatusControl conflict={conflict} />
    </QueryClientProvider>
  );
}

const ACTION_TRIGGER = "admin.conflicts.statusControl.confirmTitle";

beforeEach(() => {
  viewer.role = "admin";
  viewer.permissions = [];
});

describe("ConflictStatusControl — COD settlement claim", () => {
  it("offers NO action on a cleared claim (reopen is hidden)", () => {
    renderControl(claim("cleared", "closed"));
    expect(screen.queryByText(ACTION_TRIGGER)).toBeNull();
    expect(screen.queryByText("admin.conflicts.statusControl.reopen")).toBeNull();
  });

  it("still offers the action menu on a rejected claim (reopen allowed)", () => {
    renderControl(claim("rejected", "closed"));
    expect(screen.getByText(ACTION_TRIGGER)).toBeTruthy();
  });

  it("labels closing a pending claim 'Reject claim' for an approver", () => {
    renderControl(claim("pending", "open"));
    const trigger = screen.getByText(ACTION_TRIGGER);
    // Radix opens the menu on pointerdown/keyboard, not a bare click.
    fireEvent.keyDown(trigger, { key: "Enter" });
    expect(screen.getByText("admin.conflicts.cod.reject")).toBeTruthy();
    expect(screen.queryByText("admin.conflicts.statusControl.closeTicket")).toBeNull();
  });

  it("withholds Reject from an employee without the settlements screen", () => {
    viewer.role = "employee";
    viewer.permissions = ["orders"];
    renderControl(claim("pending", "open"));
    fireEvent.keyDown(screen.getByText(ACTION_TRIGGER), { key: "Enter" });
    expect(screen.queryByText("admin.conflicts.cod.reject")).toBeNull();
    expect(screen.getByText("admin.conflicts.statusControl.moveToPending")).toBeTruthy();
  });
});
