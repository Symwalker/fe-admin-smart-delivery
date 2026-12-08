// An admin-initiated password reset that did NOT end the existing sessions.
//
// THE BUG THIS PINS. `PATCH /admin/riders/:id/password` and its vendor twin
// have always returned `sessionsRevoked` + `sessionsRevocationComplete` (the
// 200 schemas declare them at foodgo-backend admin.routes.js:826-844 / 868-886,
// and credentialReset.js sets `complete: false` when the session store is
// unreachable). The admin threw them away: `PasswordSetResult` was typed
// `{ riderId?, vendorId?, userId }`, so structural typing meant no call site
// could even SEE the fields, and both call sites fired an unconditional
// "Password updated." The operator was told the person was locked out of the
// app while they were still signed in on their phone — the worst possible
// direction for that error to point, because the plaintext is shown once and
// the operator's only other lever (suspend the account) is never suggested.
//
// The toast is not enough on its own, hence the SECOND assertion here: the
// password cannot be shown again, so a warning that lives only in a toast is
// lost the moment it is dismissed. The card holds the outcome inline.

import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { RiderPasswordCard } from "@/components/shared/rider-password-card";
import enAdmin from "@/i18n/messages/en/admin";
import urAdmin from "@/i18n/messages/ur/admin";
import arAdmin from "@/i18n/messages/ar/admin";

// ── next-intl: resolve against the REAL en messages, so a renamed or missing
//    key fails here instead of shipping as a raw key on the operator's screen.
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

const toastSuccess = jest.fn();
const toastWarning = jest.fn();
const toastError = jest.fn();
jest.mock("sonner", () => ({
  __esModule: true,
  toast: {
    success: (...a: unknown[]) => toastSuccess(...a),
    warning: (...a: unknown[]) => toastWarning(...a),
    error: (...a: unknown[]) => toastError(...a),
  },
}));

// The one knob these tests turn: what the endpoint reports back.
type Result = {
  userId: string;
  riderId?: string;
  sessionsRevoked?: number;
  sessionsRevocationComplete?: boolean;
};
let result: Result = { userId: "u1", riderId: "r1" };
const mutateAsync = jest.fn(async () => result);

jest.mock("@/hooks/use-foodgo", () => ({
  __esModule: true,
  useSetRiderPassword: () => ({ mutateAsync, isPending: false }),
}));

const t = enAdmin.riderEdit.password;

async function submitAPassword() {
  render(<RiderPasswordCard riderId="r1" />);
  fireEvent.change(screen.getByPlaceholderText(t.placeholderNew), {
    target: { value: "hunter2!" },
  });
  fireEvent.change(screen.getByPlaceholderText(t.placeholderConfirm), {
    target: { value: "hunter2!" },
  });
  fireEvent.click(screen.getByRole("button", { name: t.submit }));
  await waitFor(() => expect(mutateAsync).toHaveBeenCalled());
}

describe("rider password reset — session-revocation outcome", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    result = { userId: "u1", riderId: "r1" };
  });

  it("warns instead of claiming success when revocation did not complete", async () => {
    result = { userId: "u1", riderId: "r1", sessionsRevoked: 0, sessionsRevocationComplete: false };
    await submitAPassword();

    await waitFor(() => expect(toastWarning).toHaveBeenCalled());
    expect(toastWarning.mock.calls[0][0]).toBe(t.successRevokeIncomplete);
    expect((toastWarning.mock.calls[0][1] as { description: string }).description).toBe(
      t.revokeIncompleteHelp.replace("{revoked}", "0")
    );

    // The plain "Password updated." must NOT also fire — two toasts, one of
    // them wrong, is how the operator ends up believing the reassuring one.
    expect(toastSuccess).not.toHaveBeenCalled();
    expect(screen.queryByText(t.success)).not.toBeInTheDocument();
  });

  it("keeps the warning on screen after the toast is gone", async () => {
    // The plaintext is unrecoverable by design, so the one fact that decides
    // whether the admin must also suspend the account cannot live only in a
    // transient toast.
    result = { userId: "u1", riderId: "r1", sessionsRevoked: 2, sessionsRevocationComplete: false };
    await submitAPassword();

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(t.successRevokeIncomplete);
    expect(alert).toHaveTextContent(t.revokeIncompleteHelp.replace("{revoked}", "2"));
  });

  it("is unchanged on the success path", async () => {
    result = { userId: "u1", riderId: "r1", sessionsRevoked: 3, sessionsRevocationComplete: true };
    await submitAPassword();

    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith(t.success, expect.anything()));
    expect(toastWarning).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("treats an older backend that reports nothing as plain success", async () => {
    // The four fields are optional on PasswordSetResult precisely so an admin
    // build pointed at a backend that predates them degrades rather than
    // warning about a revocation it knows nothing about.
    result = { userId: "u1", riderId: "r1" };
    await submitAPassword();

    await waitFor(() => expect(toastSuccess).toHaveBeenCalled());
    expect(toastWarning).not.toHaveBeenCalled();
  });
});

// ── Locale parity ────────────────────────────────────────────────────────────
//
// rider-admin-i18n-parity.test.ts already enforces en/ur/ar for the `riderEdit`
// namespace, so the two rider keys are covered there automatically. The VENDOR
// keys are not: that test's NAMESPACES list is [riderEdit, riderDetail,
// activity], and the vendor edit page reads `admin.addVendor` (there is no
// `vendorEdit` namespace in this repo — a key added under one would resolve to
// nothing and surface as a next-intl MISSING_MESSAGE). These assertions are the
// only guard for them.

describe("revocation-warning keys exist in every locale", () => {
  const LOCALES: [string, typeof enAdmin][] = [
    ["en", enAdmin],
    ["ur", urAdmin as unknown as typeof enAdmin],
    ["ar", arAdmin as unknown as typeof enAdmin],
  ];

  it.each(LOCALES)("%s carries the rider keys", (_locale, messages) => {
    expect(typeof messages.riderEdit.password.successRevokeIncomplete).toBe("string");
    expect(typeof messages.riderEdit.password.revokeIncompleteHelp).toBe("string");
  });

  it.each(LOCALES)("%s carries the vendor keys under addVendor", (_locale, messages) => {
    expect(typeof messages.addVendor.passwordRevokeIncomplete).toBe("string");
    expect(typeof messages.addVendor.passwordRevokeIncompleteHelp).toBe("string");
  });

  it.each(LOCALES)("%s interpolates {revoked} in both help strings", (_locale, messages) => {
    expect(messages.riderEdit.password.revokeIncompleteHelp).toContain("{revoked}");
    expect(messages.addVendor.passwordRevokeIncompleteHelp).toContain("{revoked}");
  });
});
