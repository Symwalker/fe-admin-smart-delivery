"use client";

// components/shared/chat-message-bubble.tsx
// Shared message bubble for all three chat surfaces
// (OrderChatPanel, SupportContent, QueriesPage).
//
// Branch on message.type: text | system | image | audio | video | file.
// Uses plain <img>/<video>/<audio> — NOT next/image — so arbitrary upload
// hosts need no allow-listing in next.config.
// RTL: uses Tailwind logical props (gap-x, flex-row, ps-*, me-*).

import { File as FileIcon, Download } from "lucide-react";
import { useTranslations } from "next-intl";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { cn } from "@/lib/tailwindUtils/utils";
import { resolveMediaUrl } from "@/validations/field-contracts";
import { ZoomableImage } from "@/components/shared/image-lightbox";
import { senderLabel, isEmailish } from "@/lib/chat/chat-display";
import type { Message } from "@/hooks/use-chat";
import { formatTenantTime } from "@/lib/dates/tenant-time";

// ─── Helpers ──────────────────────────────────────────────────────────────────

function getInitials(name: string): string {
  return name
    .split(" ")
    .slice(0, 2)
    .map((n) => n[0] ?? "")
    .join("")
    .toUpperCase();
}

function formatDuration(ms: number): string {
  const total = Math.round(ms / 1000);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// ─── Media sub-renderers ──────────────────────────────────────────────────────
// WS2d — every stored media URL resolves through resolveMediaUrl (the declared
// owner in validations/field-contracts.ts) before it hits an href/src. A raw
// stored value can be relative or point at an unreachable host; hand-passing it
// is exactly the class of bug the owner file exists to end.

function ImageMedia({ message }: { message: Message }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="min-w-[180px] max-w-[240px]">
        {/* The shared zoomable viewer replaces the old <a target=_blank><img>:
            same resolver, plus a labelled placeholder on failure and full-screen
            zoom/pan — chat images are evidence, same as receipts and CNIC scans. */}
        <ZoomableImage
          src={message.mediaUrl}
          alt={message.mediaName ?? "image"}
          className="max-h-[200px] object-cover"
          fallbackClassName="h-24"
        />
      </div>
      {message.body ? <p className="text-sm leading-snug">{message.body}</p> : null}
    </div>
  );
}

function VideoMedia({ message }: { message: Message }) {
  return (
    <div className="flex flex-col gap-1">
      <video
        controls
        preload="metadata"
        src={resolveMediaUrl(message.mediaUrl) ?? undefined}
        poster={resolveMediaUrl(message.thumbnailUrl) ?? undefined}
        className="rounded-xl min-w-[180px] max-w-[280px] max-h-[200px] object-contain bg-black"
      />
      {message.body ? <p className="text-sm leading-snug">{message.body}</p> : null}
    </div>
  );
}

function AudioMedia({ message }: { message: Message }) {
  const url = resolveMediaUrl(message.mediaUrl) ?? undefined;
  return (
    <div className="flex flex-col gap-1.5">
      <audio key={url} controls preload="metadata" className="w-[240px] max-w-[100%] h-11">
        <source src={url} type={message.mediaMime ?? undefined} />
        Your browser does not support the audio element.
      </audio>
      <div className="flex items-center gap-2">
        {message.mediaDurationMs != null && message.mediaDurationMs > 0 ? (
          <span className="text-[10px] text-muted-foreground">
            {formatDuration(message.mediaDurationMs)}
          </span>
        ) : null}
        {/* Download fallback — if inline playback fails (codec/host), the user
            can still grab the voice file and play it locally. */}
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          download={message.mediaName ?? "audio"}
          className="text-[10px] text-primary hover:underline inline-flex items-center gap-1"
          title="Download"
        >
          <Download className="h-3 w-3" />
        </a>
        {message.body ? <p className="text-sm leading-snug">{message.body}</p> : null}
      </div>
    </div>
  );
}

function FileMedia({ message }: { message: Message }) {
  return (
    <a
      href={resolveMediaUrl(message.mediaUrl) ?? undefined}
      target="_blank"
      rel="noopener noreferrer"
      className="flex items-center gap-2 rounded-xl border border-border bg-muted/40 px-3 py-2.5 max-w-[260px] hover:bg-muted/60 transition-colors group"
    >
      <FileIcon className="h-8 w-8 shrink-0 text-muted-foreground group-hover:text-foreground transition-colors" />
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium truncate">{message.mediaName ?? "file"}</p>
        {message.mediaSize != null ? (
          <p className="text-[10px] text-muted-foreground">{formatBytes(message.mediaSize)}</p>
        ) : null}
        {message.body ? (
          <p className="text-xs text-muted-foreground truncate mt-0.5">{message.body}</p>
        ) : null}
      </div>
      <Download className="h-4 w-4 shrink-0 text-muted-foreground group-hover:text-foreground transition-colors" />
    </a>
  );
}

// ─── Props ────────────────────────────────────────────────────────────────────

type ChatMessageBubbleProps = {
  message: Message;
  isOwn: boolean;
  youLabel: string;
};

// ─── Exported component ───────────────────────────────────────────────────────

export function ChatMessageBubble({ message, isOwn, youLabel }: ChatMessageBubbleProps) {
  // Role words for the identity composer — real i18n, not the old hardcoded
  // English map. The vendor-portal support surface renders this bubble too, and
  // admin.chat.role.* is loaded globally, so one namespace serves both portals.
  const tChat = useTranslations("admin.chat");
  const roleLabel = (role: string) => (tChat.has(`role.${role}`) ? tChat(`role.${role}`) : role);
  const isSystem = message.type === "system";

  // ── System message ──
  if (isSystem) {
    return (
      <div className="flex justify-center">
        <span className="text-[10px] text-muted-foreground bg-muted/50 rounded-full px-3 py-1">
          {message.body}
        </span>
      </div>
    );
  }

  const time = formatTenantTime(message.createdAt, {
    hour: "2-digit",
    minute: "2-digit",
  });
  // WS2b — "[Brand] - [Name]" / "Rider - [Name]" / "Admin - [Name]", with the
  // email mask for legacy rows whose senderName is an address. The composer is
  // the shared lib/chat/chat-display.ts — never inline this format.
  const label = isOwn ? youLabel : senderLabel(message, roleLabel);

  // Detect media kind from type, falling back to the MIME whenever a mediaUrl is
  // present — so a message that carries media (e.g. a rider voice note that
  // arrives with an unexpected type) always renders its player/preview instead
  // of an empty "..." text bubble.
  const mime = message.mediaMime ?? "";
  const kind: "image" | "video" | "audio" | "file" | "text" =
    message.type === "image" || (!!message.mediaUrl && mime.startsWith("image/"))
      ? "image"
      : message.type === "video" || (!!message.mediaUrl && mime.startsWith("video/"))
        ? "video"
        : message.type === "audio" || (!!message.mediaUrl && mime.startsWith("audio/"))
          ? "audio"
          : message.type === "file" || !!message.mediaUrl
            ? "file"
            : "text";
  const isMedia = kind !== "text";

  // ── Media or text bubble ──
  return (
    <div className={cn("flex items-start gap-2", isOwn ? "flex-row-reverse" : "flex-row")}>
      {/* Avatar only on incoming messages */}
      {!isOwn && (
        <Avatar className="h-8 w-8 shrink-0">
          <AvatarFallback className="text-[10px] font-semibold bg-primary/10 text-primary">
            {/* Initials never come from an email — masked names use the label. */}
            {getInitials(
              message.senderName && !isEmailish(message.senderName) ? message.senderName : label
            )}
          </AvatarFallback>
        </Avatar>
      )}

      <div className={cn("flex flex-col max-w-[78%]", isOwn ? "items-end" : "items-start")}>
        {/* Sender label */}
        <span className="text-[11px] text-muted-foreground mb-1 px-1">{label}</span>

        {/* Bubble */}
        <div
          className={cn(
            "px-3.5 py-2.5 text-sm leading-snug rounded-2xl",
            isOwn
              ? "bg-muted text-foreground rounded-se-sm"
              : "bg-card border border-border text-foreground rounded-ss-sm",
            // For media with no bubble chrome, reduce padding
            isMedia && "px-2 py-2"
          )}
        >
          {kind === "image" ? (
            <ImageMedia message={message} />
          ) : kind === "video" ? (
            <VideoMedia message={message} />
          ) : kind === "audio" ? (
            <AudioMedia message={message} />
          ) : kind === "file" ? (
            <FileMedia message={message} />
          ) : (
            // text
            <p>{message.body}</p>
          )}
        </div>

        {/* Timestamp */}
        <span className="text-[10px] text-muted-foreground mt-1 px-1">{time}</span>
      </div>
    </div>
  );
}
