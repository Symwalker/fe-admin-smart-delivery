"use client";

// components/shared/chat-attach-button.tsx
// Paperclip button that opens a popover with attachment options:
//   Photo, Video, Document, Voice.
//
// Voice recording uses WhatsApp-style inline UI:
//   - Start: click Mic in popover
//   - Recording bar replaces the composer content: [Trash/Cancel] [●REC timer ~~~] [Send]
//   - Cancel: trashes the recording, returns to normal
//   - Send: stops recorder, uploads, sends
//
// Client-side size pre-check before upload:
//   image → 10 MB, file/doc → 25 MB, audio → 16 MB, video → 50 MB

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  Paperclip,
  Image as ImageIcon,
  Video,
  FileText,
  Mic,
  Loader2,
  Trash2,
  Send,
} from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/tailwindUtils/utils";
import { useUploadChatMedia } from "@/hooks/use-chat";
import type { MessageType } from "@/hooks/use-chat";
import type { useTranslations } from "next-intl";

// ─── Size limits ───────────────────────────────────────────────────────────────

const SIZE_LIMITS: Record<string, number> = {
  image: 10 * 1024 * 1024, // 10 MB
  video: 50 * 1024 * 1024, // 50 MB
  audio: 16 * 1024 * 1024, // 16 MB
  file: 25 * 1024 * 1024, // 25 MB
};

// ─── Types ────────────────────────────────────────────────────────────────────

type MediaSendArgs = {
  type: MessageType;
  mediaUrl: string;
  mediaMime: string;
  mediaSize: number;
  mediaName: string;
  mediaDurationMs?: number;
  thumbnailUrl?: string;
};

type ChatAttachButtonProps = {
  /** Panel's send function — receives body + media options */
  onSend: (
    body: string,
    media: {
      type: MessageType;
      mediaUrl: string;
      mediaMime: string;
      mediaSize: number;
      mediaName: string;
      mediaDurationMs?: number;
      thumbnailUrl?: string;
    }
  ) => void;
  t: ReturnType<typeof useTranslations>;
  disabled?: boolean;
  /** Called when recording state changes so parent can hide text input */
  onRecordingChange?: (isRecording: boolean) => void;
};

// ─── Timer helper ─────────────────────────────────────────────────────────────

function useRecordingTimer(active: boolean) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!active) {
      setSeconds(0);
      return;
    }
    const id = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [active]);
  const mm = String(Math.floor(seconds / 60)).padStart(2, "0");
  const ss = String(seconds % 60).padStart(2, "0");
  return `${mm}:${ss}`;
}

// ─── Waveform bars (static visual, same as WhatsApp idle bars) ────────────────

function WaveformBars({ active }: { active: boolean }) {
  const BARS = [3, 5, 8, 5, 10, 7, 4, 9, 6, 3, 8, 5, 10, 4, 7];
  return (
    <div className="flex items-center gap-[2px] flex-1 mx-2">
      {BARS.map((h, i) => (
        <span
          key={i}
          style={{ height: `${h}px` }}
          className={cn(
            "w-[3px] rounded-full transition-all",
            active ? "bg-destructive/70 animate-pulse" : "bg-muted-foreground/40"
          )}
        />
      ))}
    </div>
  );
}

// ─── Component ────────────────────────────────────────────────────────────────

export function ChatAttachButton({
  onSend,
  t,
  disabled,
  onRecordingChange,
}: ChatAttachButtonProps) {
  const [open, setOpen] = useState(false);
  const [recording, setRecording] = useState(false);

  // Sync recording state to parent whenever it changes
  const setRecordingState = useCallback(
    (val: boolean) => {
      setRecording(val);
      onRecordingChange?.(val);
    },
    [onRecordingChange]
  );

  const uploadMutation = useUploadChatMedia();
  const isUploading = uploadMutation.isPending;

  const imageInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const docInputRef = useRef<HTMLInputElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  // track whether cancel was requested so onstop skips upload
  const cancelledRef = useRef(false);
  // keep the stream so we can stop tracks on cancel too
  const streamRef = useRef<MediaStream | null>(null);

  const timer = useRecordingTimer(recording);

  // ── Upload + send helper ──
  const uploadAndSend = useCallback(
    async (file: File, kind: "image" | "video" | "audio" | "file") => {
      const limit = SIZE_LIMITS[kind] ?? SIZE_LIMITS.file;
      if (file.size > limit) {
        toast.error(t("chat.uploadFailed"), {
          description: `${file.name} exceeds the ${Math.round(limit / (1024 * 1024))} MB limit.`,
        });
        return;
      }
      try {
        const descriptor = await uploadMutation.mutateAsync({ file, kind });
        const args: MediaSendArgs = {
          type: descriptor.mediaType as MessageType,
          mediaUrl: descriptor.mediaUrl,
          mediaMime: descriptor.mediaMime,
          mediaSize: descriptor.mediaSize,
          mediaName: descriptor.mediaName,
          mediaDurationMs: descriptor.mediaDurationMs ?? undefined,
          thumbnailUrl: descriptor.thumbnailUrl === null ? undefined : descriptor.thumbnailUrl,
        };
        onSend("", args);
      } catch {
        toast.error(t("uploadFailed"));
      }
    },
    [uploadMutation, onSend, t]
  );

  // ── File input change handler ──
  const handleFileChange = useCallback(
    (kind: "image" | "video" | "file") => async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      e.target.value = "";
      setOpen(false);
      await uploadAndSend(file, kind);
    },
    [uploadAndSend]
  );

  // ── Start voice recording ──
  const startRecording = useCallback(async () => {
    if (typeof window !== "undefined" && (!window.isSecureContext || !navigator.mediaDevices)) {
      toast.error(t("micDenied"), {
        description: "Microphone access requires a secure connection (HTTPS) or localhost.",
      });
      return;
    }

    // WS2d — audio/mp4 (AAC) FIRST: it is the one container both the admin
    // browsers and iOS/Android playback agree on. webm/opus recordings never
    // play on iOS, which is how admin voice notes went silent on rider phones.
    // isTypeSupported keeps webm as the working fallback (e.g. Firefox has no
    // mp4 recorder); only NEW recordings benefit — old webm rows stay webm.
    const MIME_CANDIDATES = ["audio/mp4", "audio/webm;codecs=opus", "audio/webm", ""];
    const resolvedMime =
      MIME_CANDIDATES.find((m) => (m === "" ? true : MediaRecorder.isTypeSupported(m))) ?? "";
    const ext = resolvedMime.startsWith("audio/mp4") ? "mp4" : "webm";

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const recorderOptions = resolvedMime ? { mimeType: resolvedMime } : undefined;
      const recorder = new MediaRecorder(stream, recorderOptions);
      audioChunksRef.current = [];
      cancelledRef.current = false;

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };

      recorder.onstop = async () => {
        // Stop mic indicator
        stream.getTracks().forEach((t) => t.stop());

        if (cancelledRef.current) {
          // User cancelled — discard
          audioChunksRef.current = [];
          setRecordingState(false);
          return;
        }

        setRecordingState(false);
        const mimeForBlob = resolvedMime || recorder.mimeType || "audio/webm";
        const blob = new Blob(audioChunksRef.current, { type: mimeForBlob });
        const file = new File([blob], `voice-${Date.now()}.${ext}`, { type: mimeForBlob });
        await uploadAndSend(file, "audio");
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecordingState(true);
    } catch (err) {
      const isDenied =
        err instanceof DOMException &&
        (err.name === "NotAllowedError" || err.name === "PermissionDeniedError");
      if (isDenied) {
        toast.error(t("micDenied"), { description: t("micDeniedDescription") });
      } else {
        toast.error(t("uploadFailed"));
      }
    }
  }, [uploadAndSend, t]);

  // ── Send recording ──
  const sendRecording = useCallback(() => {
    cancelledRef.current = false;
    mediaRecorderRef.current?.stop();
  }, []);

  // ── Cancel recording ──
  const cancelRecording = useCallback(() => {
    cancelledRef.current = true;
    mediaRecorderRef.current?.stop();
    // also stop tracks immediately so mic indicator goes away
    streamRef.current?.getTracks().forEach((t) => t.stop());
  }, []);

  // ── Recording Bar (WhatsApp-style) ──
  // Rendered as a fragment so the parent composer can swap its inner content
  const recordingBar = (
    <div className="flex items-center gap-2 flex-1 min-w-0">
      {/* Cancel / Trash */}
      <button
        type="button"
        onClick={cancelRecording}
        className="shrink-0 h-8 w-8 flex items-center justify-center rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors"
        title="Cancel"
      >
        <Trash2 className="h-4 w-4" />
      </button>

      {/* Animated dot */}
      <span className="shrink-0 h-2 w-2 rounded-full bg-destructive animate-pulse" />

      {/* Timer */}
      <span className="text-sm font-mono text-destructive shrink-0 tabular-nums">{timer}</span>

      {/* Waveform */}
      <WaveformBars active={recording} />

      {/* Send */}
      <button
        type="button"
        onClick={sendRecording}
        disabled={isUploading}
        className="shrink-0 h-8 w-8 flex items-center justify-center rounded-full bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50 transition-colors"
        title="Send voice note"
      >
        {isUploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
      </button>
    </div>
  );

  return (
    <>
      {/* Hidden file inputs */}
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleFileChange("image")}
        aria-hidden
      />
      <input
        ref={videoInputRef}
        type="file"
        accept="video/*"
        className="hidden"
        onChange={handleFileChange("video")}
        aria-hidden
      />
      <input
        ref={docInputRef}
        type="file"
        accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv"
        className="hidden"
        onChange={handleFileChange("file")}
        aria-hidden
      />

      {recording ? (
        // ── WhatsApp recording bar replaces normal UI ──
        recordingBar
      ) : (
        // ── Normal paperclip popover ──
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <button
              type="button"
              disabled={disabled || isUploading}
              aria-label={t("attach")}
              className={cn(
                "shrink-0 text-muted-foreground transition-colors",
                "hover:text-foreground disabled:text-muted-foreground/40 disabled:cursor-not-allowed"
              )}
            >
              {isUploading ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-label={t("uploading")} />
              ) : (
                <Paperclip className="h-4 w-4" />
              )}
            </button>
          </PopoverTrigger>

          <PopoverContent align="start" side="top" sideOffset={8} className="w-44 p-1.5">
            <div className="flex flex-col gap-0.5">
              {/* Photo */}
              <button
                type="button"
                onClick={() => imageInputRef.current?.click()}
                className="flex items-center gap-2.5 w-full px-3 py-2 text-sm rounded-[var(--radius-sm)] hover:bg-muted/50 text-start transition-colors"
              >
                <ImageIcon className="h-4 w-4 text-muted-foreground" />
                {t("attachPhoto")}
              </button>

              {/* Video */}
              <button
                type="button"
                onClick={() => videoInputRef.current?.click()}
                className="flex items-center gap-2.5 w-full px-3 py-2 text-sm rounded-[var(--radius-sm)] hover:bg-muted/50 text-start transition-colors"
              >
                <Video className="h-4 w-4 text-muted-foreground" />
                {t("attachVideo")}
              </button>

              {/* Document */}
              <button
                type="button"
                onClick={() => docInputRef.current?.click()}
                className="flex items-center gap-2.5 w-full px-3 py-2 text-sm rounded-[var(--radius-sm)] hover:bg-muted/50 text-start transition-colors"
              >
                <FileText className="h-4 w-4 text-muted-foreground" />
                {t("attachDocument")}
              </button>

              {/* Voice */}
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  void startRecording();
                }}
                className="flex items-center gap-2.5 w-full px-3 py-2 text-sm rounded-[var(--radius-sm)] hover:bg-muted/50 text-start transition-colors"
              >
                <Mic className="h-4 w-4 text-muted-foreground" />
                {t("attachVoice")}
              </button>
            </div>
          </PopoverContent>
        </Popover>
      )}
    </>
  );
}
