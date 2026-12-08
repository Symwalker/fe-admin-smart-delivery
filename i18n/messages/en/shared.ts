const shared = {
  // Error boundary component
  errorBoundary: {
    title: "Something went wrong",
    subtitle: "An error occurred while loading this page",
    retryButton: "Try again",
    homeButton: "Go to home",
    reportButton: "Report issue",
  },

  // Loading states
  loading: {
    default: "Loading...",
    saving: "Saving...",
    deleting: "Deleting...",
    uploading: "Uploading...",
    processing: "Processing...",
    searching: "Searching...",
    validating: "Validating...",
    submitting: "Submitting...",
  },

  // Modal components
  modal: {
    close: "Close",
    cancel: "Cancel",
    confirm: "Confirm",
    save: "Save",
    delete: "Delete",
    yes: "Yes",
    no: "No",
    ok: "OK",
  },

  // Alert modal
  alertModal: {
    warning: "Warning",
    error: "Error",
    success: "Success",
    info: "Information",
    deleteTitle: "Delete Item",
    deleteMessage: "Are you sure you want to delete this item? This action cannot be undone.",
    unsavedChanges: "You have unsaved changes. Are you sure you want to leave?",
  },

  // Data table component
  dataTable: {
    noResults: "No results found",
    noData: "No data available",
    loading: "Loading data...",
    error: "Failed to load data",
    retry: "Retry",
    search: "Search...",
    filter: "Filter",
    sort: "Sort",
    export: "Export",
    rowsPerPage: "Rows per page",
    showing: "Showing",
    of: "of",
    results: "results",
    selectAll: "Select all",
    selected: "selected",
    actions: "Actions",
    edit: "Edit",
    view: "View",
    delete: "Delete",
  },

  // Pagination component
  // "Load more" footer for paged lists (components/shared/load-more.tsx).
  loadMore: {
    button: "Load more",
    loading: "Loading…",
    progress: "Showing {shown} of {total}",
  },

  pagination: {
    previous: "Previous",
    next: "Next",
    first: "First",
    last: "Last",
    page: "Page",
    of: "of",
    goToPage: "Go to page",
    itemsPerPage: "Items per page",
  },

  // File upload component
  fileUpload: {
    dropzone: "Drop files here or click to browse",
    dragActive: "Drop files here",
    browse: "Browse files",
    maxSize: "Maximum file size",
    allowedTypes: "Allowed file types",
    uploading: "Uploading...",
    uploadSuccess: "Upload successful",
    uploadError: "Upload failed",
    removeFile: "Remove file",
    previewFile: "Preview file",
  },

  // Search component
  search: {
    placeholder: "Search...",
    clear: "Clear search",
    noResults: "No results found",
    searching: "Searching...",
    suggestions: "Suggestions",
    recentSearches: "Recent searches",
    clearHistory: "Clear history",
  },

  // Filter component
  filter: {
    apply: "Apply filters",
    clear: "Clear filters",
    reset: "Reset",
    showMore: "Show more",
    showLess: "Show less",
    selectAll: "Select all",
    deselectAll: "Deselect all",
    activeFilters: "Active filters",
    noFilters: "No filters applied",
  },

  // Actions (for buttons and dropdowns)
  actions: {
    edit: "Edit",
    delete: "Delete",
    view: "View",
    create: "Create",
    update: "Update",
    save: "Save",
    cancel: "Cancel",
    confirm: "Confirm",
    close: "Close",
  },

  // Breadcrumbs component
  breadcrumbs: {
    home: "Home",
    dashboard: "Dashboard",
    separator: "/",
    current: "Current page",
  },

  // Network error component
  networkError: {
    title: "Connection Error",
    subtitle: "Please check your internet connection and try again",
    retryButton: "Retry",
    offlineMessage: "You are currently offline",
    reconnecting: "Reconnecting...",
    connected: "Connection restored",
  },

  // Form validation messages
  validation: {
    required: "This field is required",
    email: "Please enter a valid email address",
    minLength: "Minimum length is {min} characters",
    maxLength: "Maximum length is {max} characters",
    pattern: "Please enter a valid format",
    numeric: "Please enter a valid number",
    phoneNumber: "Please enter a valid phone number",
    url: "Please enter a valid URL",
    date: "Please enter a valid date",
    time: "Please enter a valid time",
    file: "Please select a valid file",
    fileSize: "File size must be less than {size}",
    fileType: "Please select a valid file type",
  },

  // ─── Order display contract (VB#4 / VB#7) ───────────────────────────────────
  // The ONE label table for an order's status / payment / settlement chips,
  // consumed by components/shared/order-badges.tsx from BOTH portals. Keys match
  // the backend's `displayStatus` / `paymentLabel` / `settlementSource` values —
  // never the raw lifecycle status, which cannot distinguish Delivered from
  // Completed. Per-page copies of these labels are a bug; import the badges.
  order: {
    status: {
      pending: "Pending",
      assigned: "Assigned",
      // Two arrival labels, never one "Arrived": the dispatcher's escalation is
      // different (chase the vendor vs chase the customer). Wording matches
      // admin.orderDetail.tripEvents.eventType verbatim so the chip and the
      // timeline row read identically.
      arrived_at_vendor: "Arrived at Vendor",
      on_the_way: "On the Way",
      arrived_at_customer: "Arrived at Customer",
      delivered: "Delivered",
      completed: "Completed",
      // RETIRED order-status value (backend never emits it any more) — cached
      // snapshots that still carry it must read "Completed", never "Settled".
      settled: "Completed",
      cancelled: "Cancelled",
      returned: "Returned",
      failed: "Failed",
      conflicted: "Disputed",
      resolved: "Resolved",
    },
    payment: {
      online: "Online",
      cod: "Cash on Delivery",
    },
    settlementSource: {
      vendor: "Settle with Vendor",
      admin: "Settle with Admin",
      pickup: "Paid at Pickup",
    },
  },

  // ─── COD sub-flow vocabulary (Axis B) ────────────────────────────────────────
  // The ONE label table for the A/B/C sub-flow letters, consumed by
  // useSubflowLabels() / PaymentSubflowBadge in components/shared/order-badges.tsx
  // (vendor form dropdowns, order tables). Keys are the wire values stored in
  // vendors.default_subflow / orders.payment_subflow. Meanings are authoritative
  // from understanding.md §4.3 / §6.2 (PRD §9.2) — do not re-word per page.
  subflow: {
    A: {
      label: "A — Pay After Delivery",
      description:
        "Rider collects cash from the customer and settles with the vendor or admin after delivery.",
    },
    B: {
      label: "B — Pick & Pay",
      description:
        "Rider pays the vendor upfront in cash at pickup; the customer then pays the rider on delivery.",
    },
    C: {
      label: "C — Day-End Settlement",
      description:
        "Rider collects cash from customers all day and settles each vendor once at the end of the shift.",
    },
  },

  // ─── Vendor wallet type vocabulary (Axis D) ─────────────────────────────────
  // Same single-vocabulary shape as `subflow` above: the ONE label table for the
  // `vendors.walletType` wire values, consumed by two readers in
  // components/shared/order-badges.tsx:
  //   useWalletTypeLabels()   → the vendor ADD and EDIT form dropdowns
  //   VendorWalletTypeBadge   → the admin vendor DETAIL header and the vendor's
  //                             OWN wallet page
  // (This list said "vendor add/edit forms, vendor detail header" for the BADGE
  // while the badge was in fact mounted nowhere and the forms were using the
  // labels hook. Corrected when the badge was actually wired up on 2026-10-09 —
  // a comment naming a call site is worth no more than the site existing.)
  // Keys under `types` are the wire values and are pinned to WALLET_TYPES
  // (validations/adminValidation.ts) by
  // __tests__/unit/wallet-type-contract.test.ts.
  //
  // `hint` is the operator-facing consequence of the per-order snapshot: an
  // admin who flips this and then watches yesterday's orders keep their old
  // settlement options would otherwise file it as a bug.
  vendorWallet: {
    label: "Wallet Type",
    notAvailable: "Not available yet",
    types: {
      cash_wallet: {
        label: "Cash Wallet",
        description:
          "Default. The rider may settle with the vendor or with admin, and keeps the delivery fee as cash.",
      },
      wallet_billing: {
        label: "Wallet Billing",
        description:
          "Settles with admin only. The rider hands over the full order total; the delivery fee is added to the vendor's monthly invoice.",
      },
      normal_wallet: {
        label: "Normal Wallet",
        description:
          "Settles with admin only. The rider hands over the full order total; the delivery fee is withheld from the vendor's wallet credit. On an online order the rider's fare is paid from the vendor's balance automatically, and new orders are blocked once that balance passes its limit.",
      },
      normal_wallet_cash: {
        label: "Normal Wallet + Cash",
        description:
          "The rider may settle with the vendor or with admin. The delivery fee comes out of the branch wallet when it is funded, otherwise it is netted in cash.",
      },
    },
  },

  // ─── Branch coordinate picker (components/shared/coordinate-picker-map.tsx) ──
  coordinatePicker: {
    hint: "Click the map to drop the branch pin",
    hintSet: "Drag the pin or click the map to adjust the location",
  },
} as const;

export default shared;
export type SharedMessages = typeof shared;
