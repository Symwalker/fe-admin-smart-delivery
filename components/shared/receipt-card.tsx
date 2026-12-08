"use client";

// components/shared/receipt-card.tsx
// Vendor-attached receipt/invoice photo (uploaded at order create). Shown so the
// operator can read the original order while deciding who to assign, and so the
// vendor can see the invoice they scanned on their own order detail (WS4b).
//
// MOVED here from app/[locale]/admin/orders/[id]/page.tsx (not forked) so the
// admin and vendor portals render the one component.
//
// ─── Why this no longer self-hides ───────────────────────────────────────────
//
// It used to open with `if (!receiptUrl) return null`. On paper that is tidy;
// in the portal it meant an order with no invoice rendered NOTHING — no
// heading, no placeholder, no explanation. An operator looking for the invoice
// could not tell "this vendor attached none" apart from "the section is broken"
// or "I am looking in the wrong place", and reported it as the image not
// showing. On production 140 of 141 orders have no receipt, so the empty case
// IS the common case and it needs to say something.
//
// The card now always renders and the empty/failed states are labelled.
//
// ─── Thumbnail, not a full-bleed image ───────────────────────────────────────
//
// A 60x60 thumbnail that opens the full image, rather than a large inline
// image: the invoice is reference material during triage, not the subject of
// the page, and a tall image pushed the assignment controls below the fold.
//
// The modal is ImageLightbox — the SAME one KYC scans and proof-of-delivery
// photos use, so zoom, pan, Escape, backdrop-dismiss, the close button and the
// open-original link all come from one implementation. Do not hand-roll a
// second one here.

import { Camera, ImageOff } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ImageLightbox } from "@/components/shared/image-lightbox";
import { resolveMediaUrl } from "@/validations/field-contracts";

export function ReceiptCard({ receiptUrl }: { receiptUrl?: string | null }) {
  const t = useTranslations("admin.orderDetail.proof");
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);

  // resolveMediaUrl is the declared owner of stored-path → loadable-URL
  // (validations/field-contracts.ts). Never concatenate a base URL here.
  const resolved = resolveMediaUrl(receiptUrl);

  // A changed URL deserves a fresh attempt, or re-uploading an invoice leaves
  // the previous failure on screen and looks like the upload was lost.
  useEffect(() => {
    setFailed(false);
  }, [resolved]);

  const unavailable = !resolved || failed;

  return (
    <Card className="gap-0 py-0">
      <CardHeader className="px-5 py-4 border-b border-border">
        <CardTitle className="text-sm font-semibold flex items-center gap-2">
          <Camera className="h-4 w-4 text-primary" />
          {t("receiptTitle")}
        </CardTitle>
      </CardHeader>
      <CardContent className="p-4">
        {unavailable ? (
          <div className="flex items-center gap-2.5 text-muted-foreground">
            <div
              className="flex h-[60px] w-[60px] shrink-0 items-center justify-center rounded-md border border-dashed border-border bg-muted/40"
              aria-hidden="true"
            >
              <ImageOff className="h-5 w-5" />
            </div>
            <span className="text-xs leading-tight">{t("receiptUnavailable")}</span>
          </div>
        ) : (
          // ONE control, not a button per element. A thumbnail button plus a
          // separate text button gave two controls with the same accessible
          // name, which a screen reader reads as a duplicate and which makes
          // the click target smaller than it needs to be.
          <button
            type="button"
            onClick={() => setOpen(true)}
            title={t("receiptOpen")}
            className="group flex cursor-zoom-in items-center gap-2.5 rounded-md text-start focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <span className="h-[60px] w-[60px] shrink-0 overflow-hidden rounded-md border border-border bg-muted transition-shadow group-hover:shadow-md">
              <img
                src={resolved}
                alt={t("receiptTitle")}
                // object-cover keeps the 60x60 square without distorting a
                // portrait phone photo; the modal shows the whole thing.
                className="h-full w-full object-cover"
                // A stored URL can 404 long after the row was written (bucket
                // lifecycle, a bad migration). Fall back rather than render the
                // browser's broken-image glyph.
                onError={() => setFailed(true)}
              />
            </span>
            <span className="text-xs text-primary underline-offset-2 group-hover:underline">
              {t("receiptOpen")}
            </span>
          </button>
        )}
      </CardContent>

      {/* Mounted only with a URL — the lightbox has nothing to show otherwise.
          Escape and backdrop-dismiss come from the underlying Radix Dialog, and
          the full-resolution `resolved` URL is what opens, never the thumbnail. */}
      {!unavailable && (
        <ImageLightbox
          open={open}
          onOpenChange={setOpen}
          src={resolved}
          alt={t("receiptTitle")}
        />
      )}
    </Card>
  );
}
