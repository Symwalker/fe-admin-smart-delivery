const tracking = {
  defaultBrand: "FoodGo",
  headerSub: "Live order tracking",
  support: "Need help? Call:",

  pin: {
    title: "Your Delivery PIN",
    instruction:
      "When the rider arrives at your door, read this 5-digit code to them to confirm the handover.",
    expiresIn: "Expires in {minutes} min",
    copied: "PIN copied",
    copyAriaLabel: "Copy delivery PIN",
  },

  order: {
    label: "Order",
    pickup: "Pickup",
    dropoff: "Delivery",
    rider: "Your Rider",
  },

  status: {
    pending_assignment: "Preparing your order",
    assigned: "Rider assigned",
    on_route_to_pickup: "Rider heading to restaurant",
    arrived_at_vendor: "Rider at restaurant",
    order_picked_up: "Order picked up",
    on_the_way: "On the way to you",
    arrived_at_customer: "Rider arrived",
    delivered: "Delivered",
    cod_settled: "Completed",
    failed_delivery: "Delivery attempt failed",
    conflicted: "Issue reported",
    returned: "Order returned",
    resolved: "Issue resolved",
  },

  expired: {
    title: "Tracking link expired",
    message: "This tracking link is no longer valid. Your order may have already been delivered.",
  },

  notFound: {
    title: "Tracking link not found",
    message: "We could not find an order for this link. Please check the link and try again.",
  },

  error: {
    title: "Unable to load tracking",
    message: "Something went wrong loading your order. Please refresh the page.",
  },
} as const;

export default tracking;
export type TrackingMessages = typeof tracking;
