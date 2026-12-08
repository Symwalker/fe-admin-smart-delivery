"use client";

// components/shared/fleet-rider-marker.tsx
//
// One rider on the admin live maps: the brand helmet pin, plus a RING coloured
// by the stage of every order the rider is carrying — one equal arc per order
// (a full circle for one), in server order (by assignment), so a stage change
// recolours its arc in place instead of reshuffling the ring. A count badge
// shows when there are 2+ orders. An idle rider gets no ring: a plain pin means
// "free".
//
// Direction of travel is a separate chevron outside the ring (MarkerHeadingArrow,
// driven by the enclosing AnimatedMarker). It used to be a `rotate(heading)` on
// the disc with the icon counter-rotated — on a circle that showed nothing. The
// ring itself never rotates: rotating it would move arcs around. It is
// drawn clockwise from 12 o'clock in every locale — it is a graphic on an
// unmirrored map, not text, so RTL must not flip it.
//
// Hover (mouse) opens the rider card; click / tap / Enter / Space toggles it
// (touch has no hover). One card at a time — `open` is owned by the map.

import { Bike } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef } from "react";

import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import type { FleetRider } from "@/hooks/use-fleet-tracking";
import { orderStageMapColor } from "@/lib/orders/order-display";
import { cn } from "@/lib/tailwindUtils/utils";
import { MarkerHeadingArrow } from "./animated-marker";
import { FleetRiderCard } from "./fleet-rider-card";

const DISC = 36; // px, the helmet disc (w-9)
const RING_STROKE = 4;
const RING_GAP = 3; // white gap between disc and ring
const SIZE = DISC + 2 * (RING_GAP + RING_STROKE + 1);
const R = DISC / 2 + RING_GAP + RING_STROKE / 2;
const ARC_GAP_DEG = 6;
const CLOSE_GRACE_MS = 150;

function polar(cx: number, cy: number, r: number, deg: number) {
  const rad = ((deg - 90) * Math.PI) / 180; // 0° = 12 o'clock
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function arcPath(cx: number, cy: number, r: number, startDeg: number, endDeg: number) {
  const s = polar(cx, cy, r, startDeg);
  const e = polar(cx, cy, r, endDeg);
  const large = endDeg - startDeg > 180 ? 1 : 0;
  return `M ${s.x} ${s.y} A ${r} ${r} 0 ${large} 1 ${e.x} ${e.y}`;
}

/** The stage ring. Exported for tests. */
export function StageRing({ colors }: { colors: string[] }) {
  if (colors.length === 0) return null;
  const c = SIZE / 2;
  return (
    <svg
      width={SIZE}
      height={SIZE}
      viewBox={`0 0 ${SIZE} ${SIZE}`}
      className="pointer-events-none absolute inset-0"
      aria-hidden="true"
      data-testid="stage-ring"
    >
      {/* Thin dark outline so sky/amber read on both light and dark basemaps. */}
      <circle
        cx={c}
        cy={c}
        r={R}
        fill="none"
        stroke="rgba(17,24,39,.6)"
        strokeWidth={RING_STROKE + 2}
      />
      {colors.length === 1 ? (
        <circle
          cx={c}
          cy={c}
          r={R}
          fill="none"
          stroke={colors[0]}
          strokeWidth={RING_STROKE}
          data-arc
        />
      ) : (
        colors.map((color, i) => {
          const span = 360 / colors.length;
          const start = i * span + ARC_GAP_DEG / 2;
          const end = (i + 1) * span - ARC_GAP_DEG / 2;
          return (
            <path
              key={i}
              d={arcPath(c, c, R, start, end)}
              fill="none"
              stroke={color}
              strokeWidth={RING_STROKE}
              strokeLinecap="butt"
              data-arc
            />
          );
        })
      )}
    </svg>
  );
}

export function FleetRiderMarker({
  rider,
  isFocused,
  stale,
  open,
  onOpenChange,
}: {
  rider: FleetRider;
  isFocused: boolean;
  stale: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("admin.map.rider");
  const orders = rider.activeOrders ?? [];
  const colors = orders.map((o) => orderStageMapColor(o.displayStatus));
  const name = rider.fullName ?? rider.code ?? rider.riderId;
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const anchorRef = useRef<HTMLDivElement>(null);

  const cancelClose = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = null;
  };
  const scheduleClose = () => {
    cancelClose();
    closeTimer.current = setTimeout(() => onOpenChange(false), CLOSE_GRACE_MS);
  };

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <div className="flex flex-col items-center gap-0.5">
        <PopoverAnchor asChild>
          <div
            ref={anchorRef}
            role="button"
            tabIndex={0}
            aria-label={t("markerAria", { name, count: orders.length })}
            aria-expanded={open}
            className={cn(
              "relative flex items-center justify-center transition-opacity duration-500",
              stale && "opacity-50"
            )}
            style={{ width: SIZE, height: SIZE }}
            onPointerEnter={(e) => {
              if (e.pointerType !== "mouse") return;
              cancelClose();
              onOpenChange(true);
            }}
            onPointerLeave={(e) => {
              if (e.pointerType === "mouse") scheduleClose();
            }}
            onClick={(e) => {
              e.stopPropagation();
              cancelClose();
              onOpenChange(!open);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onOpenChange(!open);
              }
            }}
          >
            <StageRing colors={stale ? [] : colors} />
            {/* Direction of travel, outside the ring. The bearing comes from the
                enclosing AnimatedMarker as CSS vars, so it turns smoothly without
                re-rendering this tree. Hidden once stale: a frozen arrow would
                claim a direction the rider may no longer be going. */}
            <MarkerHeadingArrow offset={0} hidden={stale} className="text-[#F15922]" />
            <div
              className={cn(
                "relative flex h-9 w-9 items-center justify-center rounded-full border-2 transition-all duration-300",
                isFocused
                  ? "border-[#F15922] bg-[#F15922] shadow-lg scale-125"
                  : stale
                    ? "border-muted-foreground/40 bg-muted/60"
                    : "border-white bg-[#F15922] shadow-md hover:scale-110"
              )}
            >
              <Bike className={cn("h-4 w-4", stale ? "text-muted-foreground" : "text-white")} />
            </div>
            {orders.length >= 2 && !stale && (
              <span
                dir="ltr"
                data-testid="order-count-badge"
                className="absolute -top-0.5 end-0 z-10 flex h-4 min-w-4 items-center justify-center rounded-full border border-white bg-foreground px-1 text-[9px] font-bold leading-none text-background"
              >
                {orders.length}
              </span>
            )}
            {isFocused && (
              <span className="absolute bottom-1 end-1 flex h-3 w-3">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#F15922] opacity-75" />
                <span className="relative inline-flex h-3 w-3 rounded-full bg-[#F15922]" />
              </span>
            )}
          </div>
        </PopoverAnchor>
        {rider.fullName && (
          <span
            className={cn(
              "max-w-[80px] truncate rounded px-1 py-0 text-[9px] font-semibold leading-tight shadow-sm",
              isFocused
                ? "bg-[#F15922] text-white"
                : stale
                  ? "bg-muted text-muted-foreground"
                  : "bg-background/90 text-foreground border border-border"
            )}
          >
            {rider.fullName.split(" ")[0]}
          </span>
        )}
      </div>
      <PopoverContent
        side="top"
        sideOffset={8}
        className="w-72 p-3"
        // The pin glides (AnimatedMarker moves it by transform every frame), and
        // Radix only re-positions on scroll/resize by default — the open card
        // would be left hanging where the rider used to be. Re-measure per frame
        // while open (the content is only mounted while open).
        updatePositionStrategy="always"
        onPointerEnter={cancelClose}
        onPointerLeave={(e) => {
          if (e.pointerType === "mouse") scheduleClose();
        }}
        onOpenAutoFocus={(e) => e.preventDefault()}
        // The pin is an Anchor, not a Trigger, so Radix treats a press on it as
        // an OUTSIDE press and closes — and the pin's own onClick then re-opened
        // the card, so clicking the pin could never close it. The pin's click
        // owns the toggle; Radix only handles presses elsewhere.
        onPointerDownOutside={(e) => {
          if (anchorRef.current?.contains(e.target as Node)) e.preventDefault();
        }}
      >
        {open && <FleetRiderCard rider={rider} />}
      </PopoverContent>
    </Popover>
  );
}
