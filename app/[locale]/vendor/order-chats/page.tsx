"use client";

import { OrderChatsInbox } from "@/components/shared/order-chats/order-chats-inbox";

// The vendor's own order threads — same inbox as the admin's; the backend scopes
// every list/search to the caller's vendor.
export default function VendorOrderChatsPage() {
  return <OrderChatsInbox portal="vendor" />;
}
