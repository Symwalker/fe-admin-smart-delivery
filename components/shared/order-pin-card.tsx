"use client";

// components/shared/order-pin-card.tsx
// Generic PIN display card used for settlement, pickup and delivery PINs.
// Callers supply the pin data, accent colour, icon, translated strings and an
// optional action slot (e.g. "Open Chat" link for the settlement PIN).
// All layout is RTL-safe via logical Tailwind properties (ps/pe/ms/me).

import { useState, useEffect } from "react";
import { Copy } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button/button";
import type { ActiveSettlementPin } from "@/hooks/use-foodgo";

// ─── Props ────────────────────────────────────────────────────────────────────

export type OrderPinCardStrings = {
  /** Card heading, e.g. "Settlement PIN — Relay to Rider" */
  title: string;
  /** Small label above the PIN digits, e.g. "5-Digit PIN" */
  label: string;
  /** Orders meta-cell label */
  orders: string;
  /** Total meta-cell label */
  total: string;
  /** Expires meta-cell label */
  expires: string;
  /** Toast text shown after copy */
  copied: string;
  /** aria-label for the copy button */
  copyAriaLabel: string;
  /** Prompt paragraph in the coloured box */
  prompt: string;
};

export type OrderPinCardProps = {
  /** The pin object. The `pin` field must be non-null for this card to render. */
  pin: ActiveSettlementPin & { pin: string };
  /** CSS colour value used for the accent (border, icon, header text, prompt box). */
  accent: string;
  /** The currency string from the order, e.g. "PKR". */
  currency: string;
  /** Lucide icon component rendered in the card header. */
  icon: React.ElementType;
  strings: OrderPinCardStrings;
  /** Optional extra element rendered inside the prompt box (e.g. "Open Chat" link). */
  actionSlot?: React.ReactNode;
};

// ─── Component ───────────────────────────────────────────────────────────────

export function OrderPinCard({
  pin,
  accent,
  currency,
  icon: Icon,
  strings,
  actionSlot,
}: OrderPinCardProps) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const interval = setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  const expiresAt = new Date(pin.expiresAt);
  const remainingMs = expiresAt.getTime() - now;

  if (remainingMs <= 0) return null;

  const remainingSecs = Math.floor(remainingMs / 1000);
  const m = Math.floor(remainingSecs / 60)
    .toString()
    .padStart(2, "0");
  const s = (remainingSecs % 60).toString().padStart(2, "0");

  function handleCopy() {
    void navigator.clipboard.writeText(pin.pin);
    toast.success(strings.copied);
  }

  // Inline style objects let us drive colours from the caller's `accent` prop
  // without safelisting arbitrary Tailwind classes. All layout uses logical
  // properties so RTL mirrors correctly.
  const borderStyle = { borderColor: `color-mix(in srgb, ${accent} 30%, transparent)` };
  const bgStyle = { backgroundColor: `color-mix(in srgb, ${accent} 5%, transparent)` };
  const headerBorderStyle = { borderColor: `color-mix(in srgb, ${accent} 20%, transparent)` };
  const promptBgStyle = { backgroundColor: `color-mix(in srgb, ${accent} 10%, transparent)` };
  const promptBorderStyle = { borderColor: `color-mix(in srgb, ${accent} 20%, transparent)` };
  const copyBorderStyle = { borderColor: `color-mix(in srgb, ${accent} 30%, transparent)` };
  const copyHoverBgStyle = {
    "--hover-bg": `color-mix(in srgb, ${accent} 10%, transparent)`,
  } as React.CSSProperties;

  return (
    <Card className="gap-0 py-0 border-2" style={{ ...borderStyle, ...bgStyle }}>
      <CardHeader className="px-5 py-4 border-b" style={headerBorderStyle}>
        <CardTitle
          className="text-sm font-semibold flex items-center gap-2"
          style={{ color: accent }}
        >
          <Icon className="h-4 w-4 shrink-0" />
          {strings.title}
        </CardTitle>
      </CardHeader>

      <CardContent className="p-5 space-y-4">
        {/* PIN display + copy */}
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-[10px] uppercase tracking-wide text-muted-foreground font-medium mb-1">
              {strings.label}
            </p>
            <p className="text-4xl font-mono font-bold tracking-[0.3em] text-foreground ltr:text-left rtl:text-right">
              {pin.pin}
            </p>
          </div>
          <Button
            variant="outline"
            size="icon"
            onClick={handleCopy}
            className="h-10 w-10 rounded-full shrink-0"
            style={{ ...copyBorderStyle, ...copyHoverBgStyle }}
            aria-label={strings.copyAriaLabel}
          >
            <Copy className="h-4 w-4" style={{ color: accent }} />
          </Button>
        </div>

        {/* Meta grid: orders / total / expires */}
        <div className="grid grid-cols-3 gap-3 text-center">
          <div className="bg-background rounded-[var(--radius)] border border-border p-2">
            <p className="text-[10px] uppercase tracking-wide text-muted-foreground font-medium">
              {strings.orders}
            </p>
            <p className="text-sm font-bold text-foreground mt-0.5">{pin.orderCount}</p>
          </div>
          <div className="bg-background rounded-[var(--radius)] border border-border p-2">
            <p className="text-[10px] uppercase tracking-wide text-muted-foreground font-medium">
              {strings.total}
            </p>
            <p className="text-sm font-bold text-foreground mt-0.5 tabular-nums">
              {currency} {Number(pin.total).toLocaleString()}
            </p>
          </div>
          <div className="bg-background rounded-[var(--radius)] border border-border p-2">
            <p className="text-[10px] uppercase tracking-wide text-muted-foreground font-medium">
              {strings.expires}
            </p>
            <p className="text-sm font-bold text-warning mt-0.5 font-mono">
              {m}:{s}
            </p>
          </div>
        </div>

        {/* Prompt box */}
        <div
          className="flex items-start gap-2 p-3 rounded-[var(--radius)]"
          style={{ ...promptBgStyle, ...promptBorderStyle, borderWidth: 1 }}
        >
          <p className="text-xs leading-relaxed flex-1" style={{ color: accent }}>
            {strings.prompt}
          </p>
          {actionSlot}
        </div>
      </CardContent>
    </Card>
  );
}
