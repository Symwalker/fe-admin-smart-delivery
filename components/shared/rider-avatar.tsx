"use client";

// One rider avatar for every surface that shows a rider (riders list, order
// rider card, assign list, live-map card, vendor order detail). The photo is the
// backend's resolved one (helpers/riderPhoto.js: an admin-uploaded photo, else
// the rider's application selfie, as an absolute URL). Radix shows the initials
// while it loads and whenever it fails, so a dead link never renders a blank circle.

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/tailwindUtils/utils";

/** Up to two initials from a display name ("Ali Raza Khan" → "AR"). */
export function riderInitials(name?: string | null): string {
  return (name ?? "")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
}

interface RiderAvatarProps {
  name?: string | null;
  photoUrl?: string | null;
  className?: string;
  fallbackClassName?: string;
}

export function RiderAvatar({ name, photoUrl, className, fallbackClassName }: RiderAvatarProps) {
  return (
    <Avatar className={cn("size-9 shrink-0", className)}>
      {photoUrl ? <AvatarImage src={photoUrl} alt={name ?? ""} className="object-cover" /> : null}
      <AvatarFallback
        className={cn("bg-primary/10 text-primary text-xs font-semibold", fallbackClassName)}
      >
        {riderInitials(name) || "?"}
      </AvatarFallback>
    </Avatar>
  );
}
