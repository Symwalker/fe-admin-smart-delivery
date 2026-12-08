// The Auto Order Assign master bar — gating and the confirm journey.
//
// WHAT THIS PINS, and why each one is a real bug class:
//   1. A vendor deep-linking to /admin must not see the bar at all. The admin
//      layout only calls requireAuth() and PortalRoleGuard does NOT evict
//      vendors, so this client gate is the only thing keeping a forbidden
//      control off their screen.
//   2. Turning automation ON confirms first, and the dialog quotes the SERVER's
//      pendingCount — never a count derived from the page-capped, status-filtered
//      50-row orders list, which would under-report.
//   3. Turning automation OFF is immediate. Stopping automation must never be
//      gated behind a dialog.
//   4. Orders the sweep could not place surface a reason. Without this the
//      "nothing is happening, no rider is online" case is completely invisible.
//   5. The helper text quotes waitSeconds … waitSeconds + sweepEveryMs computed
//      from SERVER values. A hardcoded "10 seconds" would start lying the moment
//      anyone retunes the backend.
//   6. The dispatch rules are FIXED (product rule 2026-10-26: same zone only,
//      fewest live orders first, at most {cap} per rider). They are stated, not
//      offered — the old zone-mode Select is gone — and the orders automation
//      deliberately leaves for a person (needs area / needs price check / no
//      zone) are named, so "automation is ON and orders still wait" has a reason.

import React from "react";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { AutoAssignToggleBar } from "@/components/shared/auto-assign-toggle";
import type { AutoAssignSettings } from "@/hooks/use-auto-assign";
import * as autoAssignValidations from "@/validations/auto-assign";

// ── next-intl: resolve keys against the REAL en messages (so a renamed/deleted
//    key fails this test) and interpolate {placeholders} the way ICU would. ────
jest.mock("next-intl", () => {
  const messages = {
    admin: require("@/i18n/messages/en/admin").default,
  };
  const get = (obj: unknown, path: string): unknown =>
    path
      .split(".")
      .reduce<unknown>((o, k) => (o == null ? undefined : (o as Record<string, unknown>)[k]), obj);
  const useTranslations = (ns?: string) => {
    const base = ns ? get(messages, ns) : messages;
    const t = (key: string, values?: Record<string, unknown>) => {
      const v = get(base, key);
      if (typeof v !== "string") return key;
      return values
        ? v.replace(/\{(\w+)\}/g, (m, name) => (name in values ? String(values[name]) : m))
        : v;
    };
    t.has = (key: string) => typeof get(base, key) === "string";
    return t;
  };
  return { __esModule: true, useTranslations };
});

jest.mock("next/navigation", () => ({
  __esModule: true,
  usePathname: () => "/en/admin/orders",
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
}));

jest.mock("next/link", () => ({
  __esModule: true,
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

jest.mock("sonner", () => ({
  __esModule: true,
  toast: { success: jest.fn(), error: jest.fn() },
}));

// ── The role gate ────────────────────────────────────────────────────────────
const actor = { isOperator: true };
jest.mock("@/hooks/use-current-actor", () => ({
  __esModule: true,
  useCurrentActor: () => actor,
}));

// ── The data + mutation hooks — the knobs these tests turn ───────────────────
const updateMutate = jest.fn();
const runPendingMutate = jest.fn();
const refetch = jest.fn();
let settings: AutoAssignSettings | undefined;

jest.mock("@/hooks/use-auto-assign", () => ({
  __esModule: true,
  AUTO_ASSIGN_QUERY_KEY: ["auto-assign-settings"],
  useAutoAssignSettings: () => ({
    data: settings,
    isLoading: false,
    isError: false,
    refetch,
  }),
  useUpdateAutoAssign: () => ({ mutate: updateMutate, isPending: false }),
  useAutoAssignPending: () => ({ mutate: runPendingMutate, isPending: false }),
}));

const BASE: AutoAssignSettings = {
  enabled: false,
  waitSeconds: 10,
  batchLimit: 25,
  sweepEveryMs: 5000,
  pendingCount: 4,
  lastRun: null,
};

function setSettings(patch: Partial<AutoAssignSettings> = {}) {
  settings = { ...BASE, ...patch };
}

beforeEach(() => {
  jest.clearAllMocks();
  actor.isOperator = true;
  setSettings();
});

// ─── 1. Role gate ────────────────────────────────────────────────────────────

describe("who can see the bar", () => {
  it("renders nothing for a vendor actor", () => {
    actor.isOperator = false;
    const { container } = render(<AutoAssignToggleBar />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders for an operator", () => {
    render(<AutoAssignToggleBar />);
    expect(screen.getByRole("switch", { name: "Auto Order Assign" })).toBeInTheDocument();
  });
});

// ─── 2 & 3. The confirm journey ──────────────────────────────────────────────

describe("turning auto-assign on", () => {
  it("confirms first, quoting the SERVER's pending count", () => {
    setSettings({ enabled: false, pendingCount: 7 });
    render(<AutoAssignToggleBar />);

    fireEvent.click(screen.getByRole("switch", { name: "Auto Order Assign" }));

    // Nothing dispatched yet — the dialog is a gate, not a notification.
    expect(updateMutate).not.toHaveBeenCalled();

    const dialog = screen.getByRole("dialog");
    expect(
      within(dialog).getByText(/including the 7 ready orders pending now/i)
    ).toBeInTheDocument();
  });

  it("⭐ quotes only orders auto-assign will take — area / price / no-zone blockers are subtracted", () => {
    setSettings({
      enabled: false,
      pendingCount: 7,
      pendingNeedsArea: 2,
      pendingNeedsPriceCheck: 2,
      pendingNoZone: 1,
    });
    render(<AutoAssignToggleBar />);
    fireEvent.click(screen.getByRole("switch", { name: "Auto Order Assign" }));
    const dialog = screen.getByRole("dialog");
    expect(
      within(dialog).getByText(/including the 2 ready orders pending now/i)
    ).toBeInTheDocument();
    expect(within(dialog).getByText(/left for you/i)).toBeInTheDocument();
  });

  it("an unknown (null) blocker count subtracts nothing", () => {
    setSettings({
      enabled: false,
      pendingCount: 7,
      pendingNeedsArea: null,
      pendingNeedsPriceCheck: 3,
    });
    render(<AutoAssignToggleBar />);
    fireEvent.click(screen.getByRole("switch", { name: "Auto Order Assign" }));
    expect(
      within(screen.getByRole("dialog")).getByText(/including the 4 ready orders pending now/i)
    ).toBeInTheDocument();
  });

  it("refetches when the dialog opens so the quoted count is fresh at confirm time", () => {
    render(<AutoAssignToggleBar />);
    fireEvent.click(screen.getByRole("switch", { name: "Auto Order Assign" }));
    expect(refetch).toHaveBeenCalled();
  });

  it("explains batch pacing only when the backlog exceeds one batch", () => {
    setSettings({ pendingCount: 200, batchLimit: 25, sweepEveryMs: 5000 });
    const { rerender } = render(<AutoAssignToggleBar />);
    fireEvent.click(screen.getByRole("switch", { name: "Auto Order Assign" }));
    expect(screen.getByText(/batches of 25, about every 5 seconds/i)).toBeInTheDocument();

    // A backlog that fits in one batch gets no pacing line to explain away.
    setSettings({ pendingCount: 3, batchLimit: 25 });
    rerender(<AutoAssignToggleBar />);
    expect(screen.queryByText(/batches of/i)).not.toBeInTheDocument();
  });

  it("PATCHes { enabled: true } once confirmed", () => {
    render(<AutoAssignToggleBar />);
    fireEvent.click(screen.getByRole("switch", { name: "Auto Order Assign" }));
    fireEvent.click(screen.getByRole("button", { name: "Turn on" }));

    expect(updateMutate).toHaveBeenCalledTimes(1);
    expect(updateMutate.mock.calls[0][0]).toEqual({ enabled: true });
  });
});

describe("turning auto-assign off", () => {
  it("PATCHes { enabled: false } immediately, with no dialog", () => {
    setSettings({ enabled: true });
    render(<AutoAssignToggleBar />);

    fireEvent.click(screen.getByRole("switch", { name: "Auto Order Assign" }));

    expect(updateMutate).toHaveBeenCalledTimes(1);
    expect(updateMutate.mock.calls[0][0]).toEqual({ enabled: false });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

// ─── 4. The "nothing is happening" case ──────────────────────────────────────

describe("sweep status", () => {
  it("says it is waiting before the first tick instead of implying success", () => {
    setSettings({ enabled: true, lastRun: null });
    render(<AutoAssignToggleBar />);
    expect(screen.getByText(/waiting for the first check/i)).toBeInTheDocument();
  });

  it("reports orders that could not be placed because no rider was online", () => {
    setSettings({
      enabled: true,
      sweepEveryMs: 5000,
      lastRun: {
        at: "2026-08-09T14:32:05.000Z",
        assigned: 0,
        skipped: 3,
        skippedNoRider: 3,
        attempted: 3,
        waitSeconds: 10,
      },
    });
    render(<AutoAssignToggleBar />);

    expect(
      // No "near the pickup": automatic dispatch has no distance radius, only
      // zones — the old copy described a rule that no longer exists.
      screen.getByText(/3 orders couldn't be assigned — no rider online\. They stay/i)
    ).toBeInTheDocument();
    // …and a way to go check the fleet.
    expect(screen.getByRole("link", { name: /live map/i })).toHaveAttribute(
      "href",
      "/en/admin/live-map"
    );
  });

  it("keeps the last-sweep line out of the OFF state, where it would contradict the switch", () => {
    setSettings({
      enabled: false,
      lastRun: {
        at: "2026-08-09T14:32:05.000Z",
        assigned: 9,
        skipped: 0,
        skippedNoRider: 0,
        attempted: 9,
        waitSeconds: 10,
        trigger: "manual",
      },
    });
    render(<AutoAssignToggleBar />);

    expect(screen.queryByText(/Assigned 9 orders/i)).not.toBeInTheDocument();
    expect(screen.getByText(/assigned manually from the order page/i)).toBeInTheDocument();
  });
});

// ─── 5. The honest window ────────────────────────────────────────────────────

describe("the wait-window helper text", () => {
  it("renders wait … wait+tick from SERVER values, never a hardcoded number", () => {
    setSettings({ enabled: true, waitSeconds: 10, sweepEveryMs: 5000 });
    const { rerender } = render(<AutoAssignToggleBar />);
    expect(
      screen.getByText(/longer than 10s .* Checked every 5s, so expect 10–15s/i)
    ).toBeInTheDocument();

    // Retune the backend — the copy must follow it, with no code change.
    setSettings({ enabled: true, waitSeconds: 45, sweepEveryMs: 30000 });
    rerender(<AutoAssignToggleBar />);
    expect(
      screen.getByText(/longer than 45s .* Checked every 30s, so expect 45–75s/i)
    ).toBeInTheDocument();
  });

  it("hides the wait window while off, where it means nothing", () => {
    setSettings({ enabled: false });
    render(<AutoAssignToggleBar />);
    expect(screen.queryByLabelText("Wait window")).not.toBeInTheDocument();
  });
});

// ─── The manual counterpart ──────────────────────────────────────────────────

describe("the bulk 'assign pending now' action", () => {
  it("stays available while the toggle is OFF, so turning automation off does not remove the capability", () => {
    setSettings({ enabled: false, pendingCount: 4 });
    render(<AutoAssignToggleBar />);

    const button = screen.getByRole("button", { name: "Assign pending now" });
    expect(button).toBeEnabled();

    fireEvent.click(button);
    fireEvent.click(screen.getByRole("button", { name: "Assign now" }));
    expect(runPendingMutate).toHaveBeenCalledTimes(1);
  });

  it("is disabled when nothing is pending", () => {
    setSettings({ pendingCount: 0 });
    render(<AutoAssignToggleBar />);
    expect(screen.getByRole("button", { name: "Assign pending now" })).toBeDisabled();
  });
});

// ─── 6. Fixed rules + what automation leaves for a person ───────────────────

describe("the fixed dispatch rules line", () => {
  it("states same-zone / fewest-first / the SERVER's cap", () => {
    setSettings({ maxActivePerRider: 5 });
    const { rerender } = render(<AutoAssignToggleBar />);
    expect(
      screen.getByText("Same zone only · fewest orders first · max 5 live orders per rider")
    ).toBeInTheDocument();

    // The cap is the server's number, never a hardcoded 5.
    setSettings({ maxActivePerRider: 8 });
    rerender(<AutoAssignToggleBar />);
    expect(screen.getByText(/max 8 live orders per rider/i)).toBeInTheDocument();
  });

  it("is shown while OFF too — the rules also govern the one-shot 'assign pending now'", () => {
    setSettings({ enabled: false, maxActivePerRider: 5 });
    render(<AutoAssignToggleBar />);
    expect(screen.getByText(/Same zone only/)).toBeInTheDocument();
  });

  it("is hidden when an older backend does not report the cap (never a made-up number)", () => {
    setSettings({ maxActivePerRider: undefined });
    render(<AutoAssignToggleBar />);
    expect(screen.queryByText(/Same zone only/)).not.toBeInTheDocument();
  });

  it("offers no zone-mode control any more — not a select, not its label", () => {
    setSettings({ enabled: true, maxActivePerRider: 5, zoneDispatchMode: "hard" });
    render(<AutoAssignToggleBar />);
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    expect(screen.queryByText(/zone mode/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/then nearest/i)).not.toBeInTheDocument();
  });
});

describe("the 'left for you' line", () => {
  const line = () => screen.queryByTestId("auto-assign-left-for-you");

  it("lists every non-zero blocker count, in a fixed order", () => {
    setSettings({ pendingNeedsArea: 9, pendingNeedsPriceCheck: 3, pendingNoZone: 2 });
    render(<AutoAssignToggleBar />);
    expect(line()).toHaveTextContent(
      "Left for you:9 need an area · 3 need a price check · 2 have no zone"
    );
  });

  it("drops the zero parts — only what needs a person is named", () => {
    setSettings({ pendingNeedsArea: 0, pendingNeedsPriceCheck: 4, pendingNoZone: 0 });
    render(<AutoAssignToggleBar />);
    expect(line()).toHaveTextContent("4 need a price check");
    expect(line()).not.toHaveTextContent(/need an area/);
    expect(line()).not.toHaveTextContent(/no zone/);
  });

  it("skips a null (unknown) count instead of rendering it as 0 or 'null'", () => {
    setSettings({ pendingNeedsArea: null, pendingNeedsPriceCheck: null, pendingNoZone: 1 });
    render(<AutoAssignToggleBar />);
    expect(line()).toHaveTextContent("1 have no zone");
    expect(line()).not.toHaveTextContent(/null/);
    expect(line()).not.toHaveTextContent(/need an area|price check/);
  });

  it("is absent when nothing is blocked, when every count is unknown, and against an older backend", () => {
    setSettings({ pendingNeedsArea: 0, pendingNeedsPriceCheck: 0, pendingNoZone: 0 });
    const { rerender } = render(<AutoAssignToggleBar />);
    expect(line()).not.toBeInTheDocument();

    setSettings({ pendingNeedsArea: null, pendingNeedsPriceCheck: null, pendingNoZone: null });
    rerender(<AutoAssignToggleBar />);
    expect(line()).not.toBeInTheDocument();

    setSettings({}); // fields absent
    rerender(<AutoAssignToggleBar />);
    expect(line()).not.toBeInTheDocument();
  });

  it("shows while OFF as well — the one-shot skips the same orders", () => {
    setSettings({ enabled: false, pendingNeedsArea: 2 });
    render(<AutoAssignToggleBar />);
    expect(line()).toHaveTextContent("2 need an area");
  });
});

describe("the PATCH shape (validations/auto-assign)", () => {
  it("no longer exports a zone-mode schema", () => {
    expect(
      (autoAssignValidations as Record<string, unknown>).zoneDispatchModeSchema
    ).toBeUndefined();
  });

  it("strips zoneDispatchMode from a PATCH body — it is not a setting any more", () => {
    const parsed = autoAssignValidations.autoAssignSettingsSchema.parse({
      enabled: true,
      zoneDispatchMode: "soft",
    });
    expect(parsed).toEqual({ enabled: true });
  });

  it("still accepts the three real knobs and rejects an out-of-range wait", () => {
    expect(
      autoAssignValidations.autoAssignSettingsSchema.safeParse({
        enabled: false,
        waitSeconds: 30,
        batchLimit: 10,
      }).success
    ).toBe(true);
    expect(
      autoAssignValidations.autoAssignSettingsSchema.safeParse({ waitSeconds: -1 }).success
    ).toBe(false);
  });
});
