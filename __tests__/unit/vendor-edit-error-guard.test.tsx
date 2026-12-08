// Edit forms must never render EMPTY over a live record when the load fails.
//
// THE INCIDENT THIS PINS: an expired session surfaces as a 500 "Authentication
// error" (not a 401, so the axios interceptor's login redirect never fires).
// useVendorById then settles with isError and no data — and the edit page fell
// straight through to the form with its EMPTY defaultValues. An admin who
// didn't notice was one Save away from writing blanks over a real vendor. The
// only safe rendering for a failed load is an error state with no form.
//
// The same guard now exists on riders/[id]/edit (same code shape); the
// onboarding detail already had one.

import React, { Suspense } from "react";
import { render, screen, waitFor } from "@testing-library/react";

// ── next-intl: resolve keys against the REAL en messages so the assertion
//    fails if the keys this page renders ever disappear. ──────────────────────
jest.mock("next-intl", () => {
  const messages = {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    admin: require("@/i18n/messages/en/admin").default,
  };
  const get = (obj: unknown, path: string): unknown =>
    path
      .split(".")
      .reduce<unknown>((o, k) => (o == null ? undefined : (o as Record<string, unknown>)[k]), obj);
  const useTranslations = (ns?: string) => {
    const base = ns ? get(messages, ns) : messages;
    const t = (key: string) => {
      const v = get(base, key);
      return typeof v === "string" ? v : key;
    };
    t.has = (key: string) => typeof get(base, key) === "string";
    return t;
  };
  return { __esModule: true, useTranslations };
});

const routerBack = jest.fn();
jest.mock("next/navigation", () => ({
  __esModule: true,
  useRouter: () => ({ back: routerBack, push: jest.fn(), replace: jest.fn() }),
}));

// Heavy children that talk to the network / form context — irrelevant here.
jest.mock("@/components/shared/vendor-pricing-section", () => ({
  __esModule: true,
  VendorPricingSection: () => null,
}));
jest.mock("@/components/shared/image-upload-field", () => ({
  __esModule: true,
  ImageUploadField: () => null,
}));

// The data hooks — the knob this test turns.
const useVendorByIdMock = jest.fn();
jest.mock("@/hooks/use-foodgo", () => ({
  __esModule: true,
  useVendorById: (id: string) => useVendorByIdMock(id),
  useUpdateVendor: () => ({ mutate: jest.fn(), isPending: false }),
  useSetVendorPassword: () => ({ mutateAsync: jest.fn(), isPending: false }),
  // Area-rate-card hooks used by VendorAreaRatesSection (rendered on this page).
  useVendorAreaRatesAdmin: () => ({ data: [], isLoading: false, isError: false }),
  useImportVendorAreaRates: () => ({ mutate: jest.fn(), isPending: false }),
  useAreaRateTemplateDownload: () => ({ mutate: jest.fn(), isPending: false }),
  // Stage 2b — the upload surface picks a branch target and matches CSV zone
  // names against the real zone list.
  useVendorBranchesAdmin: () => ({ data: [], isLoading: false, isError: false }),
  useZonesList: () => ({ data: { count: 0, items: [] }, isLoading: false, isError: false }),
  // Indolj merchant-id field, used by VendorIndoljSection on this page.
  // Unmapped is the ordinary vendor's state, so that is what the stub returns.
  useVendorIndoljMerchant: () => ({
    data: { vendorId: "v-1", indoljMerchantId: null },
    isLoading: false,
  }),
  useSetVendorIndoljMerchant: () => ({ mutate: jest.fn(), isPending: false }),
}));

import EditVendorPage from "@/app/[locale]/admin/vendors/[id]/edit/page";

// A pre-fulfilled thenable: React's use() reads `.status === "fulfilled"`
// synchronously, so the page renders without a suspense round-trip — which
// keeps the FIRST render of the first test deterministic under jest.
const value = { locale: "en", id: "v-1" };
const params = Object.assign(Promise.resolve(value), {
  status: "fulfilled",
  value,
}) as Promise<{ locale: string; id: string }>;

function renderPage() {
  return render(
    <Suspense fallback={null}>
      <EditVendorPage params={params} />
    </Suspense>
  );
}

describe("vendor edit — failed load must not render an editable empty form", () => {
  beforeEach(() => jest.clearAllMocks());

  it("REPRO GUARD: isError renders the error state and NO form", async () => {
    useVendorByIdMock.mockReturnValue({ data: undefined, isLoading: false, isError: true });
    renderPage();

    // The error copy from the real en messages…
    expect(await screen.findByText("Failed to load data.")).toBeTruthy();
    // …and crucially: no form and no editable fields anywhere.
    await waitFor(() => {
      expect(document.querySelector("form")).toBeNull();
      expect(document.querySelectorAll("input").length).toBe(0);
    });
  });

  it("a settled load WITHOUT data (empty 200) is treated the same as an error", async () => {
    useVendorByIdMock.mockReturnValue({ data: undefined, isLoading: false, isError: false });
    renderPage();
    expect(await screen.findByText("Failed to load data.")).toBeTruthy();
    await waitFor(() => expect(document.querySelector("form")).toBeNull());
  });

  it("a successful load still renders the form, prefilled", async () => {
    useVendorByIdMock.mockReturnValue({
      data: {
        id: "v-1",
        name: "Karachi Biryani House",
        ownerName: "Owner",
        phone: "+923001234567",
        email: "kbh@example.com",
        address: "Some street 5",
        cnic: "35202-1234567-1",
      },
      isLoading: false,
      isError: false,
    });
    renderPage();

    await waitFor(() => expect(document.querySelector("form")).not.toBeNull());
    // Prefill went through: the name is in an input, and the +92 phone was
    // normalised to the typeable local format (field contract).
    expect(screen.getByDisplayValue("Karachi Biryani House")).toBeTruthy();
    expect(screen.getByDisplayValue("03001234567")).toBeTruthy();
  });
});
