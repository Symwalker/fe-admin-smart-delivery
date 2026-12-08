"use client";

// Single image upload field for KYC capture (Add Rider) and the vendor-portal
// invoice scan (WS4b). Uploads the chosen file to /chat/upload (reusing
// useUploadChatMedia) and hands the returned mediaUrl back via onChange — the
// form stores the URL string. Shows the upload state and a preview once
// uploaded.
//
// The preview renders through ZoomableImage, so it resolves relative
// `/uploads/…` values against the API base and opens full-screen on click. It
// used to be `<img src={value}>` — a relative path resolved against the ADMIN's
// own origin, 404'd, and showed a broken-image icon, which is a large part of
// why "the rider's documents are missing" was reported as data loss.
//
// WS4b: a FAILED upload is now a visible state with a Retry affordance (the
// chosen file is kept, no re-pick needed) instead of a silent onChange(null)
// that looked identical to "never uploaded". Parents that must gate submit on
// the upload (the vendor invoice rule) read the state via onUploadStateChange.

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Upload, Loader2, CheckCircle2, X, AlertCircle, RotateCcw } from "lucide-react";
import { Label } from "@/components/ui/label";
import { ZoomableImage } from "@/components/shared/image-lightbox";
import { useUploadChatMedia } from "@/hooks/use-chat";

export type ImageUploadState = "idle" | "uploading" | "failed" | "done";

export function ImageUploadField({
  label,
  value,
  onChange,
  onUploadStateChange,
}: {
  label: string;
  value: string | null;
  onChange: (url: string | null) => void;
  /** WS4b — lets a parent block submit while an upload is pending or failed. */
  onUploadStateChange?: (state: ImageUploadState) => void;
}) {
  const t = useTranslations("admin.addRider.upload");
  const inputRef = useRef<HTMLInputElement>(null);
  // The last chosen file, kept so Retry re-uploads without a re-pick.
  const lastFileRef = useRef<File | null>(null);
  const [failed, setFailed] = useState(false);
  const upload = useUploadChatMedia();

  function setState(state: ImageUploadState) {
    onUploadStateChange?.(state);
  }

  async function uploadFile(file: File) {
    setFailed(false);
    setState("uploading");
    try {
      const res = await upload.mutateAsync({ file, kind: "image" });
      onChange(res.mediaUrl);
      setState("done");
    } catch {
      // Keep the file for Retry; surface the failure instead of swallowing it.
      onChange(null);
      setFailed(true);
      setState("failed");
    }
  }

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    lastFileRef.current = file;
    // Reset the input BEFORE the async upload so re-picking the same file fires.
    e.target.value = "";
    await uploadFile(file);
  }

  function handleRetry() {
    const file = lastFileRef.current;
    if (!file) {
      inputRef.current?.click();
      return;
    }
    void uploadFile(file);
  }

  function handleClear() {
    lastFileRef.current = null;
    setFailed(false);
    onChange(null);
    setState("idle");
  }

  return (
    <div>
      <Label className="text-xs font-medium text-foreground block mb-1.5">{label}</Label>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="sr-only"
        onChange={handleFile}
      />
      {value ? (
        <div className="relative">
          <ZoomableImage src={value} alt={label} className="h-32 object-cover" />
          {/* Controls sit above the preview; `end`/`start` keep them on the
              correct side in RTL without a rtl: override pair. */}
          <div className="absolute top-1.5 end-1.5 flex gap-1">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="rounded-full bg-background/90 px-2 py-0.5 text-[10px] font-medium border border-border hover:bg-background"
            >
              {t("change")}
            </button>
            <button
              type="button"
              onClick={handleClear}
              aria-label={t("remove")}
              className="rounded-full bg-background/90 p-1 border border-border hover:bg-destructive/10"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
          <span className="absolute bottom-1.5 start-1.5 inline-flex items-center gap-1 rounded-full bg-[#00AA2F]/90 px-2 py-0.5 text-[10px] text-white">
            <CheckCircle2 className="h-3 w-3" /> {t("uploaded")}
          </span>
        </div>
      ) : failed ? (
        // WS4b — the failed state is loud: an error chip, a Retry that reuses
        // the kept file, and an explicit remove as the deliberate no-photo out.
        <div className="w-full h-32 flex flex-col items-center justify-center gap-2 border-2 border-dashed border-destructive/50 bg-destructive/5 rounded-[var(--radius)]">
          <span className="inline-flex items-center gap-1 text-xs font-medium text-destructive">
            <AlertCircle className="h-4 w-4" /> {t("failed")}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleRetry}
              disabled={upload.isPending}
              className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-3 py-1 text-[11px] font-medium hover:bg-muted disabled:opacity-60"
            >
              <RotateCcw className="h-3 w-3" /> {t("retry")}
            </button>
            <button
              type="button"
              onClick={handleClear}
              className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-3 py-1 text-[11px] font-medium text-muted-foreground hover:bg-muted"
            >
              <X className="h-3 w-3" /> {t("remove")}
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={upload.isPending}
          className="w-full h-32 flex flex-col items-center justify-center gap-2 border-2 border-dashed border-border rounded-[var(--radius)] cursor-pointer hover:border-primary/50 hover:bg-primary/5 transition-colors disabled:opacity-60"
        >
          {upload.isPending ? (
            <>
              <Loader2 className="h-5 w-5 text-muted-foreground animate-spin" />
              <span className="text-xs text-muted-foreground">{t("uploading")}</span>
            </>
          ) : (
            <>
              <Upload className="h-5 w-5 text-muted-foreground" />
              <span className="text-xs text-muted-foreground">{t("cta")}</span>
            </>
          )}
        </button>
      )}
    </div>
  );
}
