// The vendor invoice on Order Details — every state an operator can land on.
//
// WHAT THIS PINS, and why each one is a real bug class:
//   1. The card ALWAYS renders. It used to `return null` with no URL, so an
//      order with no invoice showed nothing at all — no heading, no
//      placeholder — and "vendor attached none" was indistinguishable from
//      "this section is broken". On production 140 of 141 orders have no
//      receipt, so the empty case is the common one.
//   2. No URL, and a URL that fails to load, both land on a LABELLED fallback.
//      Never the browser's broken-image glyph.
//   3. The thumbnail is 60x60 and opens the FULL resolved URL — not a
//      downscaled copy. Admins read these invoices to settle disputes.
//   4. Keys resolve against the REAL en catalogue, so renaming or deleting
//      receiptUnavailable / receiptOpen fails here rather than shipping a raw
//      key string to an operator.

import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { ReceiptCard } from "@/components/shared/receipt-card";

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
      return values
        ? v.replace(/\{(\w+)\}/g, (m, name) => (name in values ? String(values[name]) : m))
        : v;
    };
    t.has = (key: string) => typeof get(base, key) === "string";
    return t;
  };
  return { __esModule: true, useTranslations };
});

const URL_OK = "https://api.foodgo.com.pk/uploads/abc/invoice.jpg";
const heading = /Vendor Receipt \/ Invoice/i;
const missing = /Invoice image not available/i;

describe("ReceiptCard — with an invoice", () => {
  it("renders a thumbnail and no fallback text", () => {
    render(<ReceiptCard receiptUrl={URL_OK} />);
    expect(screen.getByText(heading)).toBeInTheDocument();
    expect(screen.queryByText(missing)).not.toBeInTheDocument();
    expect(screen.getByRole("img")).toHaveAttribute("src", URL_OK);
  });

  it("⭐ the thumbnail is 60x60 and cover-fitted, so the layout cannot be pushed around", () => {
    render(<ReceiptCard receiptUrl={URL_OK} />);
    const img = screen.getByRole("img");
    expect(img.className).toMatch(/object-cover/);
    // The 60x60 box is the frame around the img, inside the single button.
    const frame = img.parentElement;
    expect(frame?.className).toMatch(/h-\[60px\]/);
    expect(frame?.className).toMatch(/w-\[60px\]/);
  });

  it("advertises itself as clickable", () => {
    render(<ReceiptCard receiptUrl={URL_OK} />);
    const button = screen.getByRole("button", { name: /View full invoice/i });
    expect(button.className).toMatch(/cursor-zoom-in/);
    // Exactly one control — a duplicate accessible name reads as two.
    expect(screen.getAllByRole("button", { name: /View full invoice/i })).toHaveLength(1);
  });

  it("⭐ opens the FULL-resolution image, never the thumbnail", () => {
    render(<ReceiptCard receiptUrl={URL_OK} />);
    fireEvent.click(screen.getByRole("button", { name: /View full invoice/i }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    // Query the tags directly: the lightbox image is not exposed with an
    // accessible role until it decodes, but it is mounted and carries the URL.
    const srcs = Array.from(document.body.querySelectorAll("img")).map((i) => i.getAttribute("src"));
    expect(srcs.filter((s) => s === URL_OK).length).toBeGreaterThanOrEqual(2);
  });

  it("falls back — not a broken image — when the URL 404s at load time", () => {
    render(<ReceiptCard receiptUrl={URL_OK} />);
    fireEvent.error(screen.getByRole("img"));
    expect(screen.getByText(missing)).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });
});

describe("ReceiptCard — without an invoice", () => {
  it.each([
    ["null", null],
    ["undefined", undefined],
    ["empty string", ""],
    ["whitespace", "   "],
  ])("⭐ %s still renders the card, with the labelled fallback", (_label, value) => {
    render(<ReceiptCard receiptUrl={value as string | null | undefined} />);
    // The heading proves the section did not silently vanish.
    expect(screen.getByText(heading)).toBeInTheDocument();
    expect(screen.getByText(missing)).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("has nothing to click, so there is no dead control", () => {
    render(<ReceiptCard receiptUrl={null} />);
    expect(screen.queryByRole("button", { name: /View full invoice/i })).not.toBeInTheDocument();
  });
});
