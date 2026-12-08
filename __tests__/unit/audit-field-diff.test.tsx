// Field-level audit rendering — components/shared/audit-field-diff.tsx.
//
// This component is the only thing that turns "an admin updated rider #4f2a1c"
// into "phone: 03001234567 → 03009998888". Three properties have to hold or it
// is worse than the sentence it replaces:
//
//   1. It must survive BOTH generations of stored payloads. Historical rows hold
//      a FULL entity snapshot on each side (the generic PATCH handler wrote
//      row.toJSON() twice); newer rows hold only the changed keys. A snapshot
//      pair must not render forty rows into the feed.
//   2. It must never print a credential. The backend excludes them before
//      persisting; this masks them again on render, because the table is now
//      shown verbatim to operators AND exported to CSV.
//   3. Masking must not eat the useful non-secrets that merely LOOK secret —
//      `passwordChangedAt` is the entire payload of a password-reset row.
//
// next-intl ships ESM the project's jest transform doesn't un-ignore, so
// useTranslations is mocked against the REAL en admin messages — which also
// asserts the i18n keys this component reads actually exist.

import React from "react";
import { render, screen } from "@testing-library/react";

jest.mock("next-intl", () => {
  const messages = { admin: require("@/i18n/messages/en/admin").default };
  const get = (obj: unknown, path: string): unknown =>
    path
      .split(".")
      .reduce<unknown>((o, k) => (o == null ? undefined : (o as Record<string, unknown>)[k]), obj);
  const interpolate = (str: string, values?: Record<string, unknown>) =>
    values
      ? str.replace(/\{(\w+)\}/g, (_m, k) => (values[k] != null ? String(values[k]) : `{${k}}`))
      : str;
  const useTranslations = (ns?: string) => {
    const base = ns ? get(messages, ns) : messages;
    const t = (key: string, values?: Record<string, unknown>) => {
      const v = get(base, key);
      return typeof v === "string" ? interpolate(v, values) : key;
    };
    t.has = (key: string) => typeof get(base, key) === "string";
    return t;
  };
  return { __esModule: true, useTranslations };
});

import {
  AuditFieldDiff,
  diffAuditPayload,
  isMaskedAuditKey,
} from "@/components/shared/audit-field-diff";

describe("diffAuditPayload", () => {
  it("returns only the keys that actually moved", () => {
    const changes = diffAuditPayload(
      { phone: "03001234567", fullName: "Ali", isActive: true },
      { phone: "03009998888", fullName: "Ali", isActive: true }
    );
    expect(changes.map((c) => c.key)).toEqual(["phone"]);
    expect(changes[0]).toMatchObject({ before: "03001234567", after: "03009998888" });
  });

  it("collapses a historical FULL-ROW snapshot pair to the real change", () => {
    // Both sides are complete entities; only one column differs.
    const before = Object.fromEntries(
      Array.from({ length: 40 }, (_, i) => [`col${i}`, `v${i}`])
    ) as Record<string, unknown>;
    const after = { ...before, col7: "changed" };
    const changes = diffAuditPayload(before, after);
    expect(changes).toHaveLength(1);
    expect(changes[0].key).toBe("col7");
  });

  it("treats a missing side as an addition rather than exploding", () => {
    const changes = diffAuditPayload(null, { userId: "u1" });
    expect(changes.map((c) => c.key)).toEqual(["userId"]);
    expect(changes[0].before).toBeUndefined();
  });

  it("compares structurally, so an unchanged nested object is not a change", () => {
    const changes = diffAuditPayload({ meta: { a: 1 } }, { meta: { a: 1 } });
    expect(changes).toHaveLength(0);
  });
});

describe("isMaskedAuditKey", () => {
  it.each(["password", "passwordHash", "refreshToken", "otpSecret", "apiKey", "pin"])(
    "masks %s",
    (key) => {
      expect(isMaskedAuditKey(key)).toBe(true);
    }
  );

  it("does NOT mask timestamps that merely contain a secret-ish word", () => {
    // `rider.password_reset` records { userId, passwordChangedAt } and nothing
    // else. Masking it renders the whole row as four bullets, which reads as
    // "the reset recorded nothing".
    expect(isMaskedAuditKey("passwordChangedAt")).toBe(false);
    expect(isMaskedAuditKey("token_expires_at")).toBe(false);
  });

  it("leaves ordinary fields alone", () => {
    expect(isMaskedAuditKey("phone")).toBe(false);
    expect(isMaskedAuditKey("licensePlate")).toBe(false);
  });
});

describe("<AuditFieldDiff />", () => {
  it("renders the old and the new value for a changed field", () => {
    render(<AuditFieldDiff before={{ phone: "03001234567" }} after={{ phone: "03009998888" }} />);
    expect(screen.getByText("phone")).toBeInTheDocument();
    expect(screen.getByText("03001234567")).toBeInTheDocument();
    expect(screen.getByText("03009998888")).toBeInTheDocument();
  });

  it("NEVER prints a credential, even when one reaches the payload", () => {
    render(
      <AuditFieldDiff
        before={{ password: "hunter2" }}
        after={{ password: "$2b$10$abcdefghijklmnop" }}
      />
    );
    expect(screen.queryByText("hunter2")).not.toBeInTheDocument();
    expect(screen.queryByText("$2b$10$abcdefghijklmnop")).not.toBeInTheDocument();
    expect(screen.getByText("•••• (hidden)")).toBeInTheDocument();
  });

  it("says so when a row carries no field-level detail", () => {
    render(<AuditFieldDiff before={{ a: 1 }} after={{ a: 1 }} />);
    expect(screen.getByText("No field-level detail recorded")).toBeInTheDocument();
  });

  it("collapses a wide diff behind a toggle instead of dumping every row", () => {
    const before = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`c${i}`, i]));
    const after = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`c${i}`, i + 1]));
    render(<AuditFieldDiff before={before} after={after} />);
    expect(screen.getByText("Show all 12 fields")).toBeInTheDocument();
    // Six rendered, six behind the toggle. Keys are listed in stable alphabetical
    // order, so with c0…c11 the tail is c4…c9.
    expect(screen.getByText("c0")).toBeInTheDocument();
    expect(screen.queryByText("c9")).not.toBeInTheDocument();
  });

  it("flips the direction arrow in RTL — an un-rotated arrow points the wrong way", () => {
    const { container } = render(
      <AuditFieldDiff before={{ phone: "0300" }} after={{ phone: "0301" }} />
    );
    expect(container.querySelector(".rtl\\:rotate-180")).not.toBeNull();
  });
});
