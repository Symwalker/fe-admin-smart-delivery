// FoodGo operations dashboard — live data from foodgo-backend.
const foodgo = {
  title: "FoodGo Operations",
  description: "Live orders, riders, and wallet for {tenant}",

  counters: {
    pending: "Pending",
    assigned: "Assigned",
    onRoute: "On the way",
    deliveredToday: "Delivered today",
    failed: "Failed",
    conflicted: "Disputed",
  },

  revenue: {
    title: "Platform revenue",
    description: "Net revenue and penalty income — refreshed every 30s",
    revenue: "Revenue",
    penalty: "Penalty income",
    currency: "Currency",
  },

  fleet: {
    title: "Fleet",
    vendorsActive: "Active vendors",
    ridersOnline: "Riders online",
    vendorsCount: "{count, plural, =0 {No vendors} one {# vendor} other {# vendors}}",
    ridersCount: "{count, plural, =0 {No riders} one {# rider} other {# riders}}",
  },

  orders: {
    title: "Recent orders",
    description: "Polled every 10s — Phase 1.5 swaps to live socket events",
    columns: {
      number: "Order #",
      status: "Status",
      subflow: "Sub-flow",
      payment: "Payment",
      total: "Total",
      customer: "Customer",
      placed: "Placed",
    },
    empty: "No orders yet — they will appear here in real time as the backend receives them.",
    allStatuses: "All Statuses",
    searchPlaceholder: "Search orders…",
    noMatch: "No orders match this filter.",
    addNew: "Add Order",
    heading: "Orders",
  },

  audit: {
    title: "Audit feed",
    description: "Every state change in the platform — partitioned, immutable.",
    columns: {
      when: "When",
      actor: "Actor",
      action: "Action",
      target: "Target",
    },
    empty: "No audit events yet.",
  },

  status: {
    pending_assignment: "Pending",
    assigned: "Assigned",
    on_route_to_pickup: "To pickup",
    arrived_at_vendor: "At vendor",
    payment_confirmed_at_pickup: "Paid (B)",
    order_picked_up: "Picked",
    on_the_way: "On the way",
    arrived_at_customer: "At customer",
    delivered: "Delivered",
    // Filter-option label: `delivered` and `cod_settled` are SEPARATE selectable
    // raw statuses here, so this one must stay distinguishable from both
    // "Delivered" and the plain "Completed" chip. Chips on rows read "Completed".
    cod_settled: "Completed (settled)",
    failed_delivery: "Failed",
    cancelled: "Cancelled",
    returned: "Returned",
    conflicted: "Disputed",
    resolved: "Resolved",
  },

  errors: {
    loadFailed: "Failed to load — check that foodgo-backend is reachable.",
  },
} as const;

export default foodgo;
export type FoodgoMessages = typeof foodgo;
