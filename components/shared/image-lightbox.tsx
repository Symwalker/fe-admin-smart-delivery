"use client";

// components/shared/image-lightbox.tsx
// The single way this admin renders a stored media URL.
//
// Every image the admin shows is EVIDENCE — a vendor receipt an operator reads
// before assigning a rider, a CNIC scan a reviewer approves or rejects, a
// go-online selfie. Before this component each of those was a bare <img
// src={value}> that:
//   • concatenated (or didn't concatenate) its own base URL, so the same file
//     loaded on one screen and 404'd on another;
//   • showed a broken-image icon, or a placeholder blaming the uploader, when
//     the URL was simply pointed at an unreachable host;
//   • could not be enlarged, so a 128px-tall thumbnail was the only view an
//     operator ever got of a 13-digit CNIC number.
//
// So: URLs resolve through resolveMediaUrl() (the declared owner in
// validations/field-contracts.ts), load failures degrade to a labelled
// placeholder, and every image opens full-screen with zoom + pan.
//
// Plain <img> throughout: next/image is not configured for the upload hosts.

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { ImageOff, Loader2, Maximize2, Minus, Plus, RotateCcw, ExternalLink, X } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { resolveMediaUrl } from "@/validations/field-contracts";
import { cn } from "@/lib/tailwindUtils/utils";

const MIN_SCALE = 1;
const MAX_SCALE = 6;
const SCALE_STEP = 0.5;

type Offset = { x: number; y: number };

const ORIGIN: Offset = { x: 0, y: 0 };

/**
 * Full-screen zoomable viewer. Controlled — the thumbnail owns `open` so the
 * dialog is only mounted while it is actually being looked at (each instance
 * keeps zoom/pan state, and a stale zoom on reopen reads as a rendering bug).
 */
export function ImageLightbox({
  open,
  onOpenChange,
  src,
  alt,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  src: string | null;
  alt: string;
}) {
  const t = useTranslations("admin.media");
  const [scale, setScale] = useState(MIN_SCALE);
  const [offset, setOffset] = useState<Offset>(ORIGIN);
  const dragFrom = useRef<{ pointer: Offset; offset: Offset } | null>(null);
  // A KYC scan off a phone camera is routinely 4896x6528 / ~750KB, so there is a
  // real gap between opening the viewer and the first pixel. With no state for
  // it, an <img> that hasn't decoded yet is a zero-size box — indistinguishable
  // from a broken one, and it reads as "the enlarge button shows blank".
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  // Reset every time the viewer opens: reopening at someone else's zoom level
  // looks like the image itself changed.
  useEffect(() => {
    if (open) {
      setScale(MIN_SCALE);
      setOffset(ORIGIN);
      setStatus("loading");
    }
  }, [open, src]);

  const zoomBy = useCallback((delta: number) => {
    setScale((prev) => {
      const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, Math.round((prev + delta) * 10) / 10));
      if (next === MIN_SCALE) setOffset(ORIGIN); // panning is meaningless at 1×
      return next;
    });
  }, []);

  function handleWheel(e: React.WheelEvent<HTMLDivElement>) {
    zoomBy(e.deltaY < 0 ? SCALE_STEP : -SCALE_STEP);
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (scale <= MIN_SCALE) return;
    dragFrom.current = { pointer: { x: e.clientX, y: e.clientY }, offset };
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const from = dragFrom.current;
    if (!from) return;
    setOffset({
      x: from.offset.x + (e.clientX - from.pointer.x),
      y: from.offset.y + (e.clientY - from.pointer.y),
    });
  }

  function endDrag(e: React.PointerEvent<HTMLDivElement>) {
    if (!dragFrom.current) return;
    dragFrom.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  }

  if (!src) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="max-w-[min(96vw,1100px)] sm:max-w-[min(96vw,1100px)] p-0 gap-0 overflow-hidden bg-background"
      >
        {/* Required for Radix a11y; the visible label is the toolbar caption. */}
        <DialogTitle className="sr-only">{alt}</DialogTitle>

        <div className="flex items-center gap-2 border-b border-border px-4 py-2.5">
          <p className="truncate text-xs font-medium text-foreground">{alt}</p>
          <div className="ms-auto flex shrink-0 items-center gap-1">
            <ToolbarButton onClick={() => zoomBy(-SCALE_STEP)} label={t("zoomOut")}>
              <Minus className="h-3.5 w-3.5" />
            </ToolbarButton>
            <span className="min-w-11 text-center text-[11px] tabular-nums text-muted-foreground">
              {Math.round(scale * 100)}%
            </span>
            <ToolbarButton onClick={() => zoomBy(SCALE_STEP)} label={t("zoomIn")}>
              <Plus className="h-3.5 w-3.5" />
            </ToolbarButton>
            <ToolbarButton
              onClick={() => {
                setScale(MIN_SCALE);
                setOffset(ORIGIN);
              }}
              label={t("reset")}
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </ToolbarButton>
            <a
              href={src}
              target="_blank"
              rel="noreferrer"
              aria-label={t("openOriginal")}
              title={t("openOriginal")}
              className="inline-flex h-7 w-7 items-center justify-center rounded-[var(--radius)] border border-border text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
            <ToolbarButton onClick={() => onOpenChange(false)} label={t("close")}>
              <X className="h-3.5 w-3.5" />
            </ToolbarButton>
          </div>
        </div>

        <div
          onWheel={handleWheel}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          className={cn(
            "flex h-[70vh] items-center justify-center overflow-hidden bg-muted/30 touch-none",
            scale > MIN_SCALE
              ? dragFrom.current
                ? "cursor-grabbing"
                : "cursor-grab"
              : "cursor-zoom-in"
          )}
          onDoubleClick={() => zoomBy(scale >= MAX_SCALE ? MIN_SCALE - MAX_SCALE : SCALE_STEP * 2)}
        >
          {status === "loading" && (
            <div className="absolute flex flex-col items-center gap-2 text-muted-foreground">
              <Loader2 className="h-6 w-6 animate-spin" />
              <span className="text-xs">{t("loading")}</span>
            </div>
          )}
          {status === "error" && (
            <div className="absolute flex flex-col items-center gap-2 px-6 text-center text-muted-foreground">
              <ImageOff className="h-6 w-6" />
              <span className="text-xs">{t("unavailable")}</span>
              {/* The URL is the single most useful thing when a scan won't load —
                  without it "blank" is unreportable. Opens in a new tab so the
                  reviewer can confirm whether it is the file or the viewer. */}
              <a
                href={src ?? "#"}
                target="_blank"
                rel="noopener noreferrer"
                className="max-w-full truncate text-[11px] underline underline-offset-2"
              >
                {src}
              </a>
            </div>
          )}
          <img
            src={src ?? undefined}
            alt={alt}
            draggable={false}
            onLoad={() => setStatus("ready")}
            onError={() => setStatus("error")}
            style={{
              transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`,
              transition: dragFrom.current ? "none" : "transform 120ms ease-out",
            }}
            className={cn(
              "max-h-full max-w-full select-none object-contain",
              status === "ready" ? "opacity-100" : "opacity-0"
            )}
          />
        </div>

        <p className="border-t border-border px-4 py-2 text-[11px] text-muted-foreground">
          {t("zoomHint")}
        </p>
      </DialogContent>
    </Dialog>
  );
}

function ToolbarButton({
  onClick,
  label,
  children,
}: {
  onClick: () => void;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="inline-flex h-7 w-7 items-center justify-center rounded-[var(--radius)] border border-border text-muted-foreground hover:bg-muted hover:text-foreground"
    >
      {children}
    </button>
  );
}

/**
 * A stored media URL rendered as a thumbnail that opens the zoomable viewer.
 *
 * `src` is the RAW stored value — pass it straight through; resolution is this
 * component's job, not the caller's. That is the whole point: `resolveMediaUrl`
 * existed for months with zero call sites while six screens each concatenated
 * their own URL, and item 4 is what that cost.
 */
export function ZoomableImage({
  src,
  alt,
  className,
  fallbackClassName,
  unavailableLabel,
}: {
  /** Raw stored value (relative `/uploads/…`, absolute, data: or blob:). */
  src: string | null | undefined;
  alt: string;
  className?: string;
  fallbackClassName?: string;
  /** Shown when there is no URL, or when the image fails to load. */
  unavailableLabel?: string;
}) {
  const t = useTranslations("admin.media");
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const resolved = resolveMediaUrl(src);

  // A changed URL deserves a fresh attempt — otherwise re-uploading a document
  // leaves the old failure state on screen and looks like the upload was lost.
  useEffect(() => {
    setFailed(false);
  }, [resolved]);

  if (!resolved || failed) {
    return (
      <div
        className={cn(
          "flex flex-col items-center justify-center gap-1.5 rounded-[var(--radius)] border border-dashed border-border bg-muted/40 text-muted-foreground",
          className,
          fallbackClassName
        )}
      >
        <ImageOff className="h-5 w-5 shrink-0" />
        <span className="px-2 text-center text-[10px] leading-tight">
          {unavailableLabel ?? (failed ? t("loadFailed") : t("none"))}
        </span>
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t("openLabel", { label: alt })}
        className="group relative block w-full cursor-zoom-in overflow-hidden rounded-[var(--radius)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        <img
          src={resolved}
          alt={alt}
          onError={() => setFailed(true)}
          className={cn("w-full rounded-[var(--radius)] border border-border bg-muted", className)}
        />
        <span className="pointer-events-none absolute end-1.5 top-1.5 inline-flex items-center rounded-full bg-background/85 p-1 text-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
          <Maximize2 className="h-3 w-3" />
        </span>
      </button>
      <ImageLightbox open={open} onOpenChange={setOpen} src={resolved} alt={alt} />
    </>
  );
}
