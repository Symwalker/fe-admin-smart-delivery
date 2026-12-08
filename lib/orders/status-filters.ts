// The lifecycle statuses an order list can be filtered by — the values
// `GET /api/v1/vendor/orders?status=` and `GET /api/v1/chat/order-search?status=`
// accept. One list, shared by the vendor Orders page filter and both Order Chats
// "New chat" pickers, so they can't drift.
// Render labels with useLifecycleStatusLabel (components/shared/order-badges).
export const ORDER_STATUS_FILTERS = [
  "pending_assignment",
  "assigned",
  "on_route_to_pickup",
  "arrived_at_vendor",
  "order_picked_up",
  "on_the_way",
  "arrived_at_customer",
  "delivered",
  "cod_settled",
  "cancelled",
  "returned",
  "failed_delivery",
  "conflicted",
] as const;

export type OrderStatusFilter = (typeof ORDER_STATUS_FILTERS)[number];
