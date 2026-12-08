// ONE switch, two order boards.
//
// The All Orders page renders the switch; the top navbar (every operator page)
// mirrors its state as a read-only ON/OFF pill. Both read the SAME React Query
// key. This test pins the three properties that make the two drifting
// impossible:
//
//   1. Several consumers share ONE cache entry — mounting the bar and the badge
//      together fires exactly one GET, not one per surface.
//   2. Flipping the switch on one surface updates the other from the mutation
//      response (setQueryData), with no round-trip.
//   3. The in-flight poll is cancelled around the write. Without
//      cancelQueries, a GET already in flight when the PATCH resolves lands
//      AFTER setQueryData and overwrites the fresh value with the PRE-flip one —
//      the switch visibly snaps back for up to a full poll interval.
//
// Unlike auto-assign-toggle.test.tsx this file does NOT mock the hooks: it runs
// the real useAutoAssignSettings/useUpdateAutoAssign against a real QueryClient
// and a stubbed axios instance, because the cache wiring IS the thing under test.

import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AutoAssignToggleBar, AutoAssignNavbarBadge } from "@/components/shared/auto-assign-toggle";
import { AUTO_ASSIGN_QUERY_KEY } from "@/hooks/use-auto-assign";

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
  usePathname: () => "/en/admin",
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
}));

jest.mock("next/link", () => ({
  __esModule: true,
  default: ({
    children,
    href,
    ...rest
  }: { children: React.ReactNode; href: string } & Record<string, unknown>) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

jest.mock("sonner", () => ({
  __esModule: true,
  toast: { success: jest.fn(), error: jest.fn() },
}));

const actor: { isOperator: boolean; role: string } = { isOperator: true, role: "admin" };
jest.mock("@/hooks/use-current-actor", () => ({
  __esModule: true,
  useCurrentActor: () => actor,
}));

// Employee screen permissions, as the login slice holds them.
const login: { user: { permissions: string[] } } = { user: { permissions: [] } };
jest.mock("@/redux/store", () => ({
  __esModule: true,
  useAppSelector: (sel: (s: unknown) => unknown) => sel({ login }),
}));

// The network edge — everything above it is the real implementation.
const get = jest.fn();
const patch = jest.fn();
const post = jest.fn();
jest.mock("@/lib/axios/axios-instance", () => ({
  __esModule: true,
  axiosInstance: {
    get: (...args: unknown[]) => get(...args),
    patch: (...args: unknown[]) => patch(...args),
    post: (...args: unknown[]) => post(...args),
  },
}));

const SETTINGS_PATH = "/api/v1/admin/settings/auto-assign";

function settings(overrides: Record<string, unknown> = {}) {
  return {
    enabled: true,
    waitSeconds: 10,
    batchLimit: 25,
    sweepEveryMs: 5000,
    pendingCount: 4,
    lastRun: null,
    ...overrides,
  };
}

function makeClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, refetchInterval: false, gcTime: Infinity },
      mutations: { retry: false },
    },
  });
}

/** Both operator surfaces at once: the bar (All Orders) and the navbar pill. */
function BothSurfaces({ client }: { client: QueryClient }) {
  return (
    <QueryClientProvider client={client}>
      <AutoAssignToggleBar />
      <AutoAssignNavbarBadge />
    </QueryClientProvider>
  );
}

const navbarState = (state: "on" | "off") =>
  waitFor(() =>
    expect(screen.getByTestId("auto-assign-navbar-badge")).toHaveAttribute("data-state", state)
  );

beforeEach(() => {
  jest.clearAllMocks();
  actor.isOperator = true;
  actor.role = "admin";
  login.user.permissions = [];
});

describe("the two order boards share one auto-assign state", () => {
  it("fetches the settings ONCE no matter how many surfaces read them", async () => {
    get.mockResolvedValue({ data: { success: true, data: settings() } });
    const client = makeClient();

    render(<BothSurfaces client={client} />);
    await navbarState("on");

    const settingsReads = get.mock.calls.filter((c) => c[0] === SETTINGS_PATH);
    expect(settingsReads).toHaveLength(1);
    client.clear();
  });

  it("propagates a flip from the switch to the other surface without a re-read", async () => {
    get.mockResolvedValue({ data: { success: true, data: settings({ enabled: true }) } });
    patch.mockResolvedValue({
      data: { success: true, data: settings({ enabled: false }) },
    });
    const client = makeClient();

    render(<BothSurfaces client={client} />);
    // Both surfaces start ON: the bar's pill and the navbar mirror.
    await navbarState("on");
    expect(screen.getAllByText("On")).toHaveLength(2);

    // OFF is immediate — no dialog stands between the operator and stopping it.
    fireEvent.click(screen.getByRole("switch", { name: "Auto Order Assign" }));

    await waitFor(() => expect(screen.getAllByText("Off")).toHaveLength(2));
    expect(patch).toHaveBeenCalledWith(SETTINGS_PATH, { enabled: false });
    // The mutation response seeded the cache; no second GET was needed.
    expect(get.mock.calls.filter((c) => c[0] === SETTINGS_PATH)).toHaveLength(1);
    client.clear();
  });

  it("does not let an in-flight poll overwrite the freshly written value", async () => {
    // A GET that resolves LATE with the PRE-flip value — exactly the poll that
    // was already on the wire when the operator hit the switch.
    let releaseStalePoll: (() => void) | undefined;
    get
      .mockResolvedValueOnce({ data: { success: true, data: settings({ enabled: true }) } })
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            releaseStalePoll = () =>
              resolve({ data: { success: true, data: settings({ enabled: true }) } });
          })
      );
    patch.mockResolvedValue({ data: { success: true, data: settings({ enabled: false }) } });

    const client = makeClient();
    render(<BothSurfaces client={client} />);
    await navbarState("on");

    // Put a poll on the wire, then flip while it is still pending.
    void client.refetchQueries({ queryKey: AUTO_ASSIGN_QUERY_KEY });
    fireEvent.click(screen.getByRole("switch", { name: "Auto Order Assign" }));
    await waitFor(() => expect(screen.getAllByText("Off")).toHaveLength(2));

    // Now let the stale poll land. It must NOT resurrect the pre-flip value.
    releaseStalePoll?.();
    await new Promise((r) => setTimeout(r, 0));

    expect(screen.getAllByText("Off")).toHaveLength(2);
    expect(screen.getByTestId("auto-assign-navbar-badge")).toHaveAttribute("data-state", "off");
    client.clear();
  });

  it("keeps both surfaces off a vendor's screen", async () => {
    actor.isOperator = false;
    get.mockResolvedValue({ data: { success: true, data: settings() } });
    const client = makeClient();

    const { container } = render(<BothSurfaces client={client} />);
    await new Promise((r) => setTimeout(r, 0));

    expect(container).toBeEmptyDOMElement();
    // …and the forbidden endpoint is never polled. `enabled: isOperator` is what
    // stops this; retry:false alone would NOT — refetchInterval keeps firing
    // after an error, so a vendor would 403 the endpoint every 10s forever.
    expect(get).not.toHaveBeenCalled();
    client.clear();
  });
});

describe("the navbar pill", () => {
  it("links to the Orders board (where the one switch lives) and is not a switch itself", async () => {
    get.mockResolvedValue({ data: { success: true, data: settings({ enabled: false }) } });
    const client = makeClient();
    render(
      <QueryClientProvider client={client}>
        <AutoAssignNavbarBadge />
      </QueryClientProvider>
    );
    await navbarState("off");
    const pill = screen.getByTestId("auto-assign-navbar-badge");
    expect(pill).toHaveAttribute("href", expect.stringMatching(/\/admin\/orders$/));
    expect(pill).toHaveTextContent("Auto Order Assign");
    expect(pill).toHaveTextContent("Off");
    expect(screen.queryByRole("switch")).toBeNull();
    client.clear();
  });
});

describe("who sees the auto-assign pill", () => {
  const renderPill = (client: QueryClient) =>
    render(
      <QueryClientProvider client={client}>
        <AutoAssignNavbarBadge />
      </QueryClientProvider>
    );

  it("⭐ an employee WITHOUT Orders access sees no pill and never polls the setting", async () => {
    actor.role = "employee";
    login.user.permissions = ["settlements", "queries"];
    get.mockResolvedValue({ data: { success: true, data: settings() } });
    const client = makeClient();

    const { container } = renderPill(client);
    await new Promise((r) => setTimeout(r, 0));

    expect(container).toBeEmptyDOMElement();
    expect(get).not.toHaveBeenCalled();
    client.clear();
  });

  it("an employee WITH Orders access sees it", async () => {
    actor.role = "employee";
    login.user.permissions = ["orders"];
    get.mockResolvedValue({ data: { success: true, data: settings() } });
    const client = makeClient();

    renderPill(client);
    await navbarState("on");
    client.clear();
  });
});
