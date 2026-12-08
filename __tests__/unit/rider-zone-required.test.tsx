// Rider zone is COMPULSORY — every admin surface that creates or edits a rider.
//
// WHY: the live map's zone filter (dashboard widget + Live Map tab) can only
// show a rider under a zone the rider is assigned to. Zones were optional on
// Add Rider and on the onboarding Approve dialog and not editable at all, so 34
// of 61 local riders had none and never appeared under any zone. The backend
// owner is riderService.normalizeZoneIds (400 zone_required / invalid_zone);
// these surfaces must stop the operator BEFORE that 400, with the field
// highlighted, and must send exactly the zones the operator picked.
//
// Pinned here:
//   • ZoneMultiSelect — the one checkbox grid: active zones only, an already-
//     selected retired zone stays visible (so it can be unticked), toggling,
//     the empty-tenant text, and the invalid border;
//   • riderZoneIdsSchema — the one Zod rule, shared by Add / Approve / Edit;
//   • Add Rider — no request without a zone, and zoneIds on the wire;
//   • Approve dialog — Approve is disabled until a zone is ticked, zoneIds sent;
//   • Edit Rider — prefills the rider's zones, refuses to save a zone-less
//     rider, and PATCHes zoneIds only when the selection changed.

import React, { Suspense } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

// Radix Checkbox measures its hidden bubble input when it sits inside a <form>
// (react-use-size). jsdom has no ResizeObserver — same stub as
// fleet-live-map-contract.test.tsx.
class RO {
  observe() {}
  unobserve() {}
  disconnect() {}
}
(globalThis as unknown as { ResizeObserver: typeof RO }).ResizeObserver = RO;

// ── next-intl over the REAL en catalog (keys that vanish fail the test) ─────
jest.mock("next-intl", () => {
  const messages = { admin: require("@/i18n/messages/en/admin").default };
  const get = (obj: unknown, path: string): unknown =>
    path
      .split(".")
      .reduce<unknown>((o, k) => (o == null ? undefined : (o as Record<string, unknown>)[k]), obj);
  const useTranslations = (ns?: string) => {
    const base = ns ? get(messages, ns) : messages;
    const t = (key: string, values?: Record<string, unknown>) => {
      const v = get(base, key);
      if (typeof v !== "string") return key;
      return values ? v.replace(/\{(\w+)\}/g, (_m, k) => String(values[k] ?? `{${k}}`)) : v;
    };
    t.has = (key: string) => typeof get(base, key) === "string";
    return t;
  };
  return { __esModule: true, useTranslations };
});

const routerPush = jest.fn();
jest.mock("next/navigation", () => ({
  __esModule: true,
  useRouter: () => ({ back: jest.fn(), push: routerPush, replace: jest.fn() }),
}));

const toastError = jest.fn();
const toastSuccess = jest.fn();
const toastInfo = jest.fn();
jest.mock("sonner", () => ({
  __esModule: true,
  toast: {
    error: (...a: unknown[]) => toastError(...a),
    success: (...a: unknown[]) => toastSuccess(...a),
    info: (...a: unknown[]) => toastInfo(...a),
  },
}));

// Radix Select cannot be driven in jsdom — a native <select> with the same
// value/onValueChange contract keeps the Add Rider form fillable.
jest.mock("@/components/ui/select", () => {
  const R = require("react");
  const Ctx = R.createContext({
    value: "",
    onValueChange: (_v: string) => {},
    items: [] as string[],
  });
  return {
    __esModule: true,
    Select: ({
      value,
      onValueChange,
      children,
    }: {
      value: string;
      onValueChange: (v: string) => void;
      children: React.ReactNode;
    }) => R.createElement(Ctx.Provider, { value: { value, onValueChange } }, children),
    SelectTrigger: () => null,
    SelectValue: () => null,
    SelectContent: ({ children }: { children: React.ReactNode }) => {
      const ctx = R.useContext(Ctx);
      return R.createElement(
        "select",
        {
          "data-testid": "native-select",
          value: ctx.value ?? "",
          onChange: (e: { target: { value: string } }) => ctx.onValueChange(e.target.value),
        },
        R.createElement("option", { value: "" }, ""),
        children
      );
    },
    SelectItem: ({ value, children }: { value: string; children: React.ReactNode }) =>
      R.createElement("option", { value }, children),
  };
});
jest.mock("@/components/shared/image-upload-field", () => ({
  __esModule: true,
  ImageUploadField: () => null,
}));
jest.mock("@/components/shared/rider-password-card", () => ({
  __esModule: true,
  RiderPasswordCard: () => null,
}));

// ── data hooks ──────────────────────────────────────────────────────────────
const CLIFTON = "11111111-1111-4111-8111-111111111111";
const GULSHAN = "22222222-2222-4222-8222-222222222222";
const OLD_TOWN = "33333333-3333-4333-8333-333333333333"; // retired
const ZONES = [
  { id: CLIFTON, name: "Clifton", isActive: true },
  { id: GULSHAN, name: "Gulshan", isActive: true },
  { id: OLD_TOWN, name: "Old Town", isActive: false },
];
let zonesData: { count: number; items: typeof ZONES } | undefined = { count: 3, items: ZONES };

const createRiderMutate = jest.fn();
const updateRiderMutateAsync = jest.fn(async (_vars: Record<string, unknown>) => ({}));
const updateKycMutateAsync = jest.fn(async (_vars: Record<string, unknown>) => ({}));
const useRiderByIdMock = jest.fn();
const approveMutate = jest.fn();

jest.mock("@/hooks/use-foodgo", () => ({
  __esModule: true,
  useZonesList: () => ({ data: zonesData, isLoading: false, isError: false }),
  useCreateRider: () => ({ mutate: createRiderMutate, isPending: false }),
  useRiderById: (id: string) => useRiderByIdMock(id),
  useRiderKyc: () => ({ data: null, isLoading: false, isFetched: true }),
  useUpdateRider: () => ({ mutateAsync: updateRiderMutateAsync, isPending: false }),
  useUpdateRiderKyc: () => ({ mutateAsync: updateKycMutateAsync, isPending: false }),
}));
jest.mock("@/hooks/use-onboarding", () => ({
  __esModule: true,
  useApproveOnboarding: () => ({ mutate: approveMutate, isPending: false }),
}));

import enAdmin from "@/i18n/messages/en/admin";
import { ZoneMultiSelect } from "@/components/shared/zone-multi-select";
import { OnboardingApproveDialog } from "@/components/shared/onboarding-approve-dialog";
import AddRiderPage from "@/app/[locale]/admin/riders/add/page";
import EditRiderPage from "@/app/[locale]/admin/riders/[id]/edit/page";
import {
  addRiderSchema,
  makeEditRiderSchema,
  riderZoneIdsSchema,
} from "@/validations/adminValidation";
import { approveOnboardingSchema } from "@/validations/onboardingValidation";

const ADD = (enAdmin as unknown as { addRider: { zonesEmpty: string; submit: string } }).addRider;
const APPROVE = (
  enAdmin as unknown as { onboarding: { approve: { submit: string; zonesEmpty: string } } }
).onboarding.approve;

/** A pre-fulfilled thenable so React's use() resolves synchronously. */
function fulfilled<T>(value: T): Promise<T> {
  return Object.assign(Promise.resolve(value), { status: "fulfilled", value }) as Promise<T>;
}

const box = (name: string) => screen.getByRole("checkbox", { name });
const isChecked = (name: string) => box(name).getAttribute("aria-checked") === "true";

beforeEach(() => {
  jest.clearAllMocks();
  zonesData = { count: 3, items: ZONES };
});

// ═════════════════════════════════════════════════════════════════════════════
describe("ZoneMultiSelect — the one rider-zone picker", () => {
  function Harness({ initial = [] as string[], invalid = false, onChange = jest.fn() }) {
    const [value, setValue] = React.useState<string[]>(initial);
    return (
      <ZoneMultiSelect
        value={value}
        onChange={(next) => {
          onChange(next);
          setValue(next);
        }}
        emptyText="NO ZONES"
        invalid={invalid}
      />
    );
  }

  it("⭐ offers ACTIVE zones only — a retired zone the rider does not have is not offered", () => {
    render(<Harness />);
    expect(screen.getAllByRole("checkbox").map((b) => b.closest("label")!.textContent)).toEqual([
      "Clifton",
      "Gulshan",
    ]);
    expect(screen.queryByText("Old Town")).toBeNull();
  });

  it("⭐ keeps an already-selected RETIRED zone visible and ticked, so the operator can untick it", () => {
    render(<Harness initial={[OLD_TOWN]} />);
    expect(isChecked("Old Town")).toBe(true);
    fireEvent.click(box("Old Town"));
    // Unticked → no longer selected → no longer offered (it cannot be re-picked).
    expect(screen.queryByText("Old Town")).toBeNull();
  });

  it("toggles: tick adds the id, untick removes it, order of picking is kept", () => {
    const onChange = jest.fn();
    render(<Harness onChange={onChange} />);
    fireEvent.click(box("Gulshan"));
    fireEvent.click(box("Clifton"));
    expect(onChange).toHaveBeenLastCalledWith([GULSHAN, CLIFTON]);
    fireEvent.click(box("Gulshan"));
    expect(onChange).toHaveBeenLastCalledWith([CLIFTON]);
    expect(isChecked("Clifton")).toBe(true);
    expect(isChecked("Gulshan")).toBe(false);
  });

  it("an undefined value renders nothing ticked (legacy rider row without the key)", () => {
    render(<ZoneMultiSelect value={undefined} onChange={jest.fn()} emptyText="x" />);
    expect(
      screen.getAllByRole("checkbox").every((b) => b.getAttribute("aria-checked") === "false")
    ).toBe(true);
  });

  it("⭐ a tenant with no zones shows the empty text instead of an empty grid", () => {
    zonesData = { count: 0, items: [] };
    render(<Harness />);
    expect(screen.getByText("NO ZONES")).toBeTruthy();
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
  });

  it("…and so does a tenant whose zones are ALL retired", () => {
    zonesData = { count: 1, items: [ZONES[2]] };
    render(<Harness />);
    expect(screen.getByText("NO ZONES")).toBeTruthy();
  });

  it("still loading (no data yet) → the empty text, never a crash", () => {
    zonesData = undefined;
    render(<Harness />);
    expect(screen.getByText("NO ZONES")).toBeTruthy();
  });

  it("⭐ invalid → red border + aria-invalid; valid → neither", () => {
    const { rerender } = render(
      <ZoneMultiSelect value={[]} onChange={jest.fn()} emptyText="x" invalid />
    );
    const group = screen.getByRole("group");
    expect(group.className).toMatch(/border-destructive/);
    expect(group.getAttribute("aria-invalid")).toBe("true");

    rerender(<ZoneMultiSelect value={[]} onChange={jest.fn()} emptyText="x" />);
    expect(screen.getByRole("group").className).not.toMatch(/border-destructive/);
    expect(screen.getByRole("group").hasAttribute("aria-invalid")).toBe(false);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
describe("riderZoneIdsSchema — one rule for Add, Approve and Edit", () => {
  it.each([
    ["[]", []],
    ["undefined", undefined],
    ["a non-uuid id", ["z-1"]],
    ["a blank id", [""]],
  ])("rejects %s", (_n, v) => {
    expect(riderZoneIdsSchema.safeParse(v).success).toBe(false);
  });

  it("the empty message tells the operator what to do", () => {
    const r = riderZoneIdsSchema.safeParse([]);
    expect(r.success).toBe(false);
    expect(r.error!.issues[0].message).toBe("Select at least one zone");
  });

  it("accepts one or more uuids", () => {
    expect(riderZoneIdsSchema.safeParse([CLIFTON]).success).toBe(true);
    expect(riderZoneIdsSchema.safeParse([CLIFTON, GULSHAN]).success).toBe(true);
  });

  it("⭐ all three form schemas use it (an empty zone list fails each one on zoneIds)", () => {
    const zoneIssue = (r: { success: boolean; error?: { issues: { path: PropertyKey[] }[] } }) =>
      !r.success && r.error!.issues.some((i) => i.path[0] === "zoneIds");
    expect(zoneIssue(addRiderSchema.safeParse({ zoneIds: [], guarantors: [] }))).toBe(true);
    expect(
      zoneIssue(
        approveOnboardingSchema.safeParse({ password: "secret123", email: "a@b.co", zoneIds: [] })
      )
    ).toBe(true);
    expect(
      zoneIssue(
        makeEditRiderSchema(null).safeParse({
          fullName: "Ali",
          phone: "03001234567",
          cnic: "",
          zoneIds: [],
        })
      )
    ).toBe(true);
    // …and approve with a zone is valid end to end.
    expect(
      approveOnboardingSchema.safeParse({
        password: "secret123",
        email: "a@b.co",
        zoneIds: [CLIFTON],
      }).success
    ).toBe(true);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
describe("Add Rider — a zone is required, and it is sent", () => {
  function renderAdd() {
    const utils = render(
      <Suspense fallback={null}>
        <AddRiderPage params={fulfilled({ locale: "en" })} />
      </Suspense>
    );
    return utils;
  }
  function fillCore(container: HTMLElement) {
    const set = (name: string, value: string) =>
      fireEvent.change(
        container.querySelector(`input[name="${name}"], textarea[name="${name}"]`)!,
        { target: { value } }
      );
    set("fullName", "Ali Khan");
    set("phone", "03001234567");
    set("email", "ali@foodgo.app");
    set("password", "secret123");
    set("address", "House 5, Gulberg");
    set("licensePlate", "LEA-1234");
    const [vehicle] = screen.getAllByTestId("native-select");
    fireEvent.change(vehicle, { target: { value: "motorcycle" } });
  }
  const submit = () => fireEvent.click(screen.getByRole("button", { name: ADD.submit }));

  it("⭐ everything else valid but no zone → NO request, the error toast names the zone, the picker turns red", async () => {
    const { container } = renderAdd();
    fillCore(container);
    submit();

    await waitFor(() => expect(toastError).toHaveBeenCalled());
    expect(createRiderMutate).not.toHaveBeenCalled();
    expect(toastError.mock.calls[0][1].description).toMatch(/Select at least one zone/);
    await waitFor(() =>
      expect(screen.getByRole("group").getAttribute("aria-invalid")).toBe("true")
    );
    expect(screen.getByText("Select at least one zone")).toBeTruthy();
  });

  it("⭐ with zones ticked → createRider gets zoneIds exactly as picked", async () => {
    const { container } = renderAdd();
    fillCore(container);
    fireEvent.click(box("Gulshan"));
    fireEvent.click(box("Clifton"));
    submit();

    await waitFor(() => expect(createRiderMutate).toHaveBeenCalledTimes(1));
    expect(createRiderMutate.mock.calls[0][0]).toMatchObject({
      zoneIds: [GULSHAN, CLIFTON],
      fullName: "Ali Khan",
    });
  });

  it("the picker on Add never offers a retired zone", () => {
    renderAdd();
    expect(screen.queryByText("Old Town")).toBeNull();
    expect(box("Clifton")).toBeTruthy();
  });

  it("with no zones in the tenant the page says so (create zones first)", () => {
    zonesData = { count: 0, items: [] };
    renderAdd();
    expect(screen.getByText(ADD.zonesEmpty)).toBeTruthy();
  });
});

// ═════════════════════════════════════════════════════════════════════════════
describe("Onboarding Approve dialog — a zone is required, and it is sent", () => {
  function renderDialog() {
    return render(
      <OnboardingApproveDialog
        onboardingId="onb-1"
        defaultEmail="ali@foodgo.app"
        open
        onOpenChange={jest.fn()}
      />
    );
  }
  const approveButton = () => screen.getByRole("button", { name: APPROVE.submit });
  const typePassword = () => {
    const pw = document.querySelector('input[name="password"]') as HTMLInputElement;
    fireEvent.change(pw, { target: { value: "secret123" } });
  };

  it("⭐ Approve stays DISABLED with a password + email but no zone; ticking one enables it", async () => {
    renderDialog();
    typePassword();
    await waitFor(() => expect(approveButton()).toBeDisabled());

    fireEvent.click(box("Clifton"));
    await waitFor(() => expect(approveButton()).not.toBeDisabled());

    // …and unticking the only zone disables it again, with the reason shown.
    fireEvent.click(box("Clifton"));
    await waitFor(() => expect(approveButton()).toBeDisabled());
    expect(await screen.findByText("Select at least one zone")).toBeTruthy();
  });

  it("⭐ approve sends zoneIds as picked (never omitted)", async () => {
    renderDialog();
    typePassword();
    fireEvent.click(box("Gulshan"));
    await waitFor(() => expect(approveButton()).not.toBeDisabled());
    await act(async () => {
      fireEvent.click(approveButton());
    });

    await waitFor(() => expect(approveMutate).toHaveBeenCalledTimes(1));
    expect(approveMutate.mock.calls[0][0]).toMatchObject({
      id: "onb-1",
      zoneIds: [GULSHAN],
      email: "ali@foodgo.app",
    });
  });

  it("a tenant with no zones shows the empty text (Approve cannot be enabled)", async () => {
    zonesData = { count: 0, items: [] };
    renderDialog();
    typePassword();
    expect(screen.getByText(APPROVE.zonesEmpty)).toBeTruthy();
    await waitFor(() => expect(approveButton()).toBeDisabled());
  });
});

// ═════════════════════════════════════════════════════════════════════════════
describe("Edit Rider — zones prefill, are required, and are PATCHed only when changed", () => {
  const RIDER_ID = "6b1f0e3a-6d1a-4c0f-9d2e-11aa22bb33cc";
  const baseRider = {
    id: RIDER_ID,
    code: "R-0042",
    fullName: "Ali Raza",
    phone: "03001234567",
    cnic: "",
    availabilityStatus: "available",
    vehicleType: "motorcycle",
    licensePlate: "ABC-123",
    address: "12 Ferozepur Road, Lahore",
    photoUrl: null,
    loginEmail: "ali@foodgo.app",
    userStatus: "active",
    hasLoginAccount: true,
  };
  function renderEdit(rider: Record<string, unknown>) {
    useRiderByIdMock.mockReturnValue({ data: rider, isLoading: false, isError: false });
    return render(
      <Suspense fallback={null}>
        <EditRiderPage params={fulfilled({ locale: "en", id: RIDER_ID })} />
      </Suspense>
    );
  }
  const save = () => {
    const form = document.querySelector("form")!;
    fireEvent.submit(form);
  };

  it("⭐ prefills the rider's zones as ticked", async () => {
    renderEdit({ ...baseRider, zoneIds: [GULSHAN] });
    await waitFor(() => expect(isChecked("Gulshan")).toBe(true));
    expect(isChecked("Clifton")).toBe(false);
  });

  it("⭐ a since-retired zone the rider still has is shown ticked (so it can be removed)", async () => {
    renderEdit({ ...baseRider, zoneIds: [OLD_TOWN] });
    await waitFor(() => expect(isChecked("Old Town")).toBe(true));
  });

  it("⭐ a legacy zone-less rider cannot be saved until a zone is picked — no PATCH, the reason is named", async () => {
    renderEdit({ ...baseRider, zoneIds: [] });
    await screen.findByRole("checkbox", { name: "Clifton" });
    fireEvent.change(document.querySelector('input[name="fullName"]')!, {
      target: { value: "Ali Raza Khan" },
    });
    save();

    await waitFor(() => expect(toastError).toHaveBeenCalled());
    expect(updateRiderMutateAsync).not.toHaveBeenCalled();
    expect(toastError.mock.calls[0][1].description).toMatch(/Select at least one zone/);
  });

  it("…a rider row with NO zoneIds key at all is treated the same (prefill [])", async () => {
    renderEdit({ ...baseRider });
    await screen.findByRole("checkbox", { name: "Clifton" });
    fireEvent.change(document.querySelector('input[name="fullName"]')!, {
      target: { value: "Ali Raza Khan" },
    });
    save();
    await waitFor(() => expect(toastError).toHaveBeenCalled());
    expect(updateRiderMutateAsync).not.toHaveBeenCalled();
  });

  it("⭐ picking a first zone for that legacy rider PATCHes it", async () => {
    renderEdit({ ...baseRider, zoneIds: [] });
    await screen.findByRole("checkbox", { name: "Clifton" });
    fireEvent.click(box("Clifton"));
    save();

    await waitFor(() => expect(updateRiderMutateAsync).toHaveBeenCalledTimes(1));
    expect(updateRiderMutateAsync.mock.calls[0][0]).toEqual({ id: RIDER_ID, zoneIds: [CLIFTON] });
  });

  it("⭐ an edit that does not touch zones does NOT send zoneIds", async () => {
    renderEdit({ ...baseRider, zoneIds: [CLIFTON] });
    await waitFor(() => expect(isChecked("Clifton")).toBe(true));
    fireEvent.change(document.querySelector('input[name="fullName"]')!, {
      target: { value: "Ali Raza Khan" },
    });
    save();

    await waitFor(() => expect(updateRiderMutateAsync).toHaveBeenCalledTimes(1));
    expect(updateRiderMutateAsync.mock.calls[0][0]).toEqual({
      id: RIDER_ID,
      fullName: "Ali Raza Khan",
    });
  });

  it("⭐ adding a zone sends the FULL new selection", async () => {
    renderEdit({ ...baseRider, zoneIds: [CLIFTON] });
    await waitFor(() => expect(isChecked("Clifton")).toBe(true));
    fireEvent.click(box("Gulshan"));
    save();

    await waitFor(() => expect(updateRiderMutateAsync).toHaveBeenCalledTimes(1));
    expect(updateRiderMutateAsync.mock.calls[0][0]).toEqual({
      id: RIDER_ID,
      zoneIds: [CLIFTON, GULSHAN],
    });
  });

  it("⭐ removing one of two zones sends the remaining one", async () => {
    renderEdit({ ...baseRider, zoneIds: [CLIFTON, GULSHAN] });
    await waitFor(() => expect(isChecked("Gulshan")).toBe(true));
    fireEvent.click(box("Gulshan"));
    save();

    await waitFor(() => expect(updateRiderMutateAsync).toHaveBeenCalledTimes(1));
    expect(updateRiderMutateAsync.mock.calls[0][0]).toEqual({ id: RIDER_ID, zoneIds: [CLIFTON] });
  });

  it("unticking the ONLY zone blocks the save (a rider can never be emptied from the portal)", async () => {
    renderEdit({ ...baseRider, zoneIds: [CLIFTON] });
    await waitFor(() => expect(isChecked("Clifton")).toBe(true));
    fireEvent.click(box("Clifton"));
    save();

    await waitFor(() => expect(toastError).toHaveBeenCalled());
    expect(updateRiderMutateAsync).not.toHaveBeenCalled();
    const zonesCard = screen.getByRole("group");
    expect(zonesCard.getAttribute("aria-invalid")).toBe("true");
    expect(
      within(zonesCard.parentElement!.parentElement!).getByText("Select at least one zone")
    ).toBeTruthy();
  });

  it("untick then re-tick the same zone = no change → nothing is sent", async () => {
    renderEdit({ ...baseRider, zoneIds: [CLIFTON] });
    await waitFor(() => expect(isChecked("Clifton")).toBe(true));
    fireEvent.click(box("Clifton"));
    fireEvent.click(box("Clifton"));
    save();

    await waitFor(() => expect(toastInfo).toHaveBeenCalled());
    expect(updateRiderMutateAsync).not.toHaveBeenCalled();
  });
});
