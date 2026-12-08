// lib/chat/chat-display.ts
// THE single composer for chat identity strings on the admin (WS2b).
// Every surface that renders a sender or a thread title — chat-message-bubble,
// the Queries list + header, the conflict thread, the order chat panel, the
// support inbox — goes through these two functions. The Flutter peer is
// lib/features/chat/data/chat_display.dart; both implement the same format:
//
//   vendor  →  "[Brand] - [Name]"        (brand = Vendor.name via senderBrand)
//   rider   →  "Rider - [Name]"
//   admin   →  "Admin - [Name]"
//   system  →  role label alone
//
// EMAIL MASK: legacy chat_messages rows persisted the sender's EMAIL in
// senderName (the old edge actor builders fell back to it). No email may ever
// render in chat UI, so any '@'-carrying name degrades to the brand (vendor) or
// the bare role label. There is deliberately no DB backfill — this mask is the
// contract for old rows.

/** Role → localized word. Callers build this from `admin.chat.role.*`. */
export type ChatRoleLabel = (role: string) => string;

/**
 * The identity subset a thread title needs. Structural on purpose: the chat
 * Conversation satisfies it as-is, and surfaces that hold the same names on a
 * different shape (e.g. a conflict ticket) can compose without inventing a
 * fake Conversation.
 */
export type ThreadIdentity = {
  id: string;
  subject?: string | null;
  vendorName?: string | null;
  vendorOwnerName?: string | null;
  riderName?: string | null;
  orderNumber?: string | null;
};

/** True when a stored senderName is really an email address (legacy rows). */
export function isEmailish(name: string | null | undefined): boolean {
  return !!name && name.includes("@");
}

/** The displayable half of a Message — keeps the helper usable from any surface. */
export type SenderIdentity = {
  senderRole: string;
  senderName: string;
  senderBrand?: string | null;
};

/**
 * Compose the sender label for one message bubble.
 * Never returns an email — the mask falls back to brand/role.
 */
export function senderLabel(message: SenderIdentity, roleLabel: ChatRoleLabel): string {
  const role = message.senderRole;
  const brand = message.senderBrand?.trim() || null;
  const name = isEmailish(message.senderName) ? null : message.senderName?.trim() || null;

  if (role === "system") return roleLabel("system");

  if (role === "vendor") {
    if (brand && name) return `${brand} - ${name}`;
    if (brand) return brand;
    if (name) return `${roleLabel("vendor")} - ${name}`;
    return roleLabel("vendor");
  }

  // rider / admin (and any future role) share the "Role - Name" shape.
  const label = roleLabel(role);
  return name ? `${label} - ${name}` : label;
}

/**
 * Compose the thread title: "[Brand] - [Owner] · Rider - [Name]".
 * Subject wins (support/conflict threads); order threads compose from the
 * denormalized names; the order number and id slice remain the last resorts.
 * zoneName is deliberately NOT part of the title — surfaces render it as a
 * secondary chip instead.
 */
export function conversationTitle(
  conv: ThreadIdentity,
  roleLabel: ChatRoleLabel,
  options: { includeBrand?: boolean; noTruncate?: boolean } = {}
): string {
  let title = conv.id.slice(0, 8);

  if (conv.subject?.trim()) {
    title = conv.subject;
  } else {
    const brand = conv.vendorName && !isEmailish(conv.vendorName) ? conv.vendorName.trim() : null;

    if (conv.orderNumber) {
      if (options.includeBrand && brand) {
        title = `${brand} - #${conv.orderNumber}`;
      } else {
        title = `#${conv.orderNumber}`;
      }
    } else if (brand) {
      title = brand;
    }
  }

  // Explicit Javascript string truncation to ensure it never overflows the layout
  if (!options.noTruncate && title.length > 25) {
    return title.slice(0, 25) + "...";
  }
  return title;
}
