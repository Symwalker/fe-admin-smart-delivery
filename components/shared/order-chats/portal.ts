// Which portal an Order Chats surface is rendered in. Decides the order links
// and whether the thread offers Close / Reopen (admin only — the backend 403s
// anyone else on PATCH /chat/conversations/:id/status).
export type OrderChatsPortal = "admin" | "vendor";

export function orderHref(portal: OrderChatsPortal, locale: string, orderId: string): string {
  return portal === "vendor"
    ? `/${locale}/vendor/orders/${orderId}`
    : `/${locale}/admin/orders/${orderId}`;
}
