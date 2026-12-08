// Rider onboarding / verification hooks (Phase-5 #9 + #12).
// React Query over the shared axiosInstance (auth + x-subdomain attached).
// Endpoints are the fixed cross-stack contract — do NOT rename shared names.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { axiosInstance } from "@/lib/axios/axios-instance";

// ─── Types matching the #9 onboarding contract ────────────────────────────────

/**
 * Lifecycle of a rider onboarding application.
 *
 * `changes_requested` is a ROUND-TRIP state, not a rejection: the applicant
 * still has a live application, a fresh PIN, and a way back in. `rejected` is
 * terminal. Anything that treats the two the same strands the applicant, which
 * is why they are separate values rather than a flag on `rejected`.
 */
export type OnboardingStatus =
  | "pin_issued"
  | "pin_verified"
  | "submitted"
  | "changes_requested"
  | "approved"
  | "rejected";

/**
 * One reviewable document slot. The vocabulary is shared with the backend
 * (`src/helpers/onboardingDocuments.js`) and Flutter — see field-contracts.md.
 * Adding a type here means adding it in all three.
 */
export type OnboardingDocType =
  | "bill"
  | "selfie"
  | "cnicFront"
  | "cnicBack"
  | "guarantor1CnicFront"
  | "guarantor1CnicBack"
  | "guarantor2CnicFront"
  | "guarantor2CnicBack";

/** Display order for the review grid — mirrors ONBOARDING_DOC_TYPES. */
export const ONBOARDING_DOC_TYPES: OnboardingDocType[] = [
  "bill",
  "selfie",
  "cnicFront",
  "cnicBack",
  "guarantor1CnicFront",
  "guarantor1CnicBack",
  "guarantor2CnicFront",
  "guarantor2CnicBack",
];

export type OnboardingDocStatus = "pending" | "approved" | "rejected";

/**
 * Per-document review state, as returned inside `GET /admin/onboarding/:id`.
 *
 * `url` is the LIVE value read from its owner column, never a copy held in the
 * review table — a duplicated live URL is the shared-field violation
 * field-contracts.md exists to prevent. `attempt` increments on each re-upload,
 * so `attempt > 1` is how the UI knows a document changed since the last review.
 */
export type OnboardingDocument = {
  docType: OnboardingDocType;
  status: OnboardingDocStatus;
  rejectionReason: string | null;
  attempt: number;
  url: string | null;
  reviewedAt: string | null;
};

/** One row in the onboarding review queue (GET /admin/onboarding). */
export type OnboardingListItem = {
  id: string;
  phone: string;
  fullName: string | null;
  status: OnboardingStatus;
  createdAt: string;
  reviewedAt: string | null;
  createdRiderId: string | null;
};

/** A guarantor attached to an onboarding application. */
export type OnboardingGuarantor = {
  name: string;
  contact: string;
  address: string;
  cnicFrontUrl: string | null;
  cnicBackUrl: string | null;
  position: number;
};

/** Full onboarding detail (GET /admin/onboarding/:id). */
export type OnboardingDetail = {
  id: string;
  phone: string;
  fullName: string | null;
  cnic?: string | null;
  status: OnboardingStatus;
  createdAt: string;
  reviewedAt: string | null;
  rejectedReason?: string | null;
  createdRiderId: string | null;
  billPhotoUrl: string | null;
  selfieUrl: string | null;
  /** Applicant's own CNIC scans (self-registration captures these too now). */
  cnicFrontUrl?: string | null;
  cnicBackUrl?: string | null;
  guarantors: OnboardingGuarantor[];
  /**
   * Per-document review state. OPTIONAL on purpose: the route has no response
   * schema, so an environment still running a backend without the review table
   * simply omits the key. The UI falls back to the flat URL fields rather than
   * rendering an empty page — degrade, never blank.
   */
  documents?: OnboardingDocument[];
};

export type OnboardingListResponse = {
  success: boolean;
  count: number;
  items: OnboardingListItem[];
};

/** Result of issuing a PIN — the `pin` is shown to the operator ONCE. */
export type IssuePinResult = {
  onboardingId: string;
  phone: string;
  pin: string;
  pinExpiresAt: string;
};

/** Result of approving — the rider login that was provisioned. */
export type ApproveResult = {
  riderId: string;
  riderCode: string;
  loginEmail: string;
  status: "approved";
};

// ─── Queries (#9) ──────────────────────────────────────────────────────────────

/**
 * Onboarding review queue. Pass a status to scope the queue (default 'submitted'
 * is supplied by the caller). Polls every 15 s so new applicants surface.
 */
export function useOnboardingList(status?: OnboardingStatus) {
  return useQuery({
    queryKey: ["admin-onboarding", { status }],
    queryFn: async () => {
      const r = await axiosInstance.get<OnboardingListResponse>("/api/v1/admin/onboarding", {
        params: status ? { status } : undefined,
      });
      return r.data;
    },
    refetchInterval: 15_000,
  });
}

/** Single onboarding application detail (applicant + photos + guarantors). */
export function useOnboardingById(id: string) {
  return useQuery({
    queryKey: ["admin-onboarding-detail", id],
    queryFn: async () => {
      const r = await axiosInstance.get<{ success: boolean; data: OnboardingDetail }>(
        `/api/v1/admin/onboarding/${id}`
      );
      return r.data.data;
    },
    enabled: !!id,
  });
}

// ─── Mutations (#9) ──────────────────────────────────────────────────────────

/**
 * Issue an onboarding PIN for a phone number. Returns { pin } to the caller's
 * local state ONLY — the PIN is shown once and never stored in the query cache.
 * Invalidates the queue so the new pin_issued application appears.
 */
export function useIssuePin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ phone }: { phone: string }): Promise<IssuePinResult> => {
      const r = await axiosInstance.post<{ success: boolean; data: IssuePinResult }>(
        "/api/v1/admin/onboarding/issue-pin",
        { phone }
      );
      return r.data.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin-onboarding"] });
    },
  });
}

/**
 * Approve an onboarding application → provisions a rider. password + email are
 * required; category / zoneIds are optional. Invalidates the onboarding queue,
 * this application's detail, and the riders list (a new rider now exists).
 */
export function useApproveOnboarding() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      password,
      email,
      category,
      zoneIds,
    }: {
      id: string;
      password: string;
      email: string;
      category?: string;
      zoneIds?: string[];
    }): Promise<ApproveResult> => {
      const r = await axiosInstance.post<{ success: boolean; data: ApproveResult }>(
        `/api/v1/admin/onboarding/${id}/approve`,
        {
          password,
          email,
          ...(category ? { category } : {}),
          ...(zoneIds && zoneIds.length > 0 ? { zoneIds } : {}),
        }
      );
      return r.data.data;
    },
    onSuccess: (_data, { id }) => {
      void queryClient.invalidateQueries({ queryKey: ["admin-onboarding"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-onboarding-detail", id] });
      void queryClient.invalidateQueries({ queryKey: ["admin-riders"] });
    },
  });
}

// ─── Per-document review (item 8A) ────────────────────────────────────────────
//   POST /api/v1/admin/onboarding/:id/documents/:docType/decision { decision, reason? }
//   POST /api/v1/admin/onboarding/:id/request-changes             { note? }
//
// Rejecting one blurry photo used to kill the whole application: review state
// was profile-level and singular (one reviewedAt, one rejectedReason) and
// `rejected` was terminal with no path back. These two calls are the round trip
// — decide each document, then send the application back for exactly those.

export type DocumentDecisionResult = {
  onboardingId: string;
  docType: OnboardingDocType;
  status: OnboardingDocStatus;
  reason: string | null;
  attempt: number;
};

/**
 * Record a verdict on ONE document. A reason is required when rejecting — the
 * backend enforces it with an ajv if/then, because a reasonless rejection sends
 * the applicant back with no idea what to fix.
 *
 * Deliberately does NOT move the application's status; the admin works through
 * the tiles and then makes one explicit `request-changes` call.
 */
export function useDecideOnboardingDocument() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      docType,
      decision,
      reason,
    }: {
      id: string;
      docType: OnboardingDocType;
      decision: Exclude<OnboardingDocStatus, "pending">;
      reason?: string;
    }): Promise<DocumentDecisionResult> => {
      const r = await axiosInstance.post<{ success: boolean; data: DocumentDecisionResult }>(
        `/api/v1/admin/onboarding/${id}/documents/${docType}/decision`,
        { decision, ...(reason ? { reason } : {}) }
      );
      return r.data.data;
    },
    onSuccess: (_data, { id }) => {
      void queryClient.invalidateQueries({ queryKey: ["admin-onboarding-detail", id] });
    },
  });
}

export type RequestChangesResult = {
  onboardingId: string;
  status: OnboardingStatus;
  rejectedDocTypes: OnboardingDocType[];
  pinIssued: boolean;
  /**
   * False when Firebase is down or the applicant's device token was never
   * captured. The admin must then relay `pin` by hand — so this flag has to be
   * shown, not swallowed, or the applicant is left waiting for a push that
   * never arrives.
   */
  pushSent: boolean;
  /** Plaintext PIN, returned ONCE. Never cached. */
  pin?: string;
  pinExpiresAt?: string;
};

/** Send an application back for targeted re-uploads. 409 unless ≥1 doc is rejected. */
export function useRequestOnboardingChanges() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      note,
    }: {
      id: string;
      note?: string;
    }): Promise<RequestChangesResult> => {
      const r = await axiosInstance.post<{ success: boolean; data: RequestChangesResult }>(
        `/api/v1/admin/onboarding/${id}/request-changes`,
        note ? { note } : {}
      );
      return r.data.data;
    },
    onSuccess: (_data, { id }) => {
      void queryClient.invalidateQueries({ queryKey: ["admin-onboarding"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-onboarding-detail", id] });
    },
  });
}

/**
 * Build the document list from the flat URL fields.
 *
 * Used when `detail.documents` is absent — i.e. the backend predates the review
 * table. Every slot comes back `pending` with `attempt: 1`, which renders the
 * same grid read-only-ish rather than showing the reviewer a blank page. The
 * per-document actions are hidden in that case (they would 500).
 */
export function documentsFromFlatFields(detail: OnboardingDetail): OnboardingDocument[] {
  const g = (position: number) => detail.guarantors?.find((x) => x.position === position);
  const urls: Record<OnboardingDocType, string | null | undefined> = {
    bill: detail.billPhotoUrl,
    selfie: detail.selfieUrl,
    cnicFront: detail.cnicFrontUrl,
    cnicBack: detail.cnicBackUrl,
    guarantor1CnicFront: g(1)?.cnicFrontUrl,
    guarantor1CnicBack: g(1)?.cnicBackUrl,
    guarantor2CnicFront: g(2)?.cnicFrontUrl,
    guarantor2CnicBack: g(2)?.cnicBackUrl,
  };
  return ONBOARDING_DOC_TYPES.filter((docType) => !!urls[docType]).map((docType) => ({
    docType,
    status: "pending" as const,
    rejectionReason: null,
    attempt: 1,
    url: urls[docType] ?? null,
    reviewedAt: null,
  }));
}

/** Reject an onboarding application. Reason is required. */
export function useRejectOnboarding() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, reason }: { id: string; reason: string }) => {
      const r = await axiosInstance.post<{ success: boolean }>(
        `/api/v1/admin/onboarding/${id}/reject`,
        { reason }
      );
      return r.data;
    },
    onSuccess: (_data, { id }) => {
      void queryClient.invalidateQueries({ queryKey: ["admin-onboarding"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-onboarding-detail", id] });
    },
  });
}

// ─── Go-online selfies (#12) ──────────────────────────────────────────────────
// A rider captures a selfie each time they go online; the admin reviews them.
//   GET  /api/v1/admin/riders/:id/go-online-selfies
//   POST /api/v1/admin/riders/go-online-selfies/:sessionId/review { status, note }

/** Review outcome for a go-online selfie session. */
export type GoOnlineSelfieStatus = "pending_review" | "approved" | "rejected";

/** One go-online selfie capture + its session window. */
export type GoOnlineSelfie = {
  id: string;
  sessionId: string;
  selfieUrl: string | null;
  capturedAt: string;
  startedAt: string | null;
  endedAt: string | null;
  status: GoOnlineSelfieStatus;
  reviewedAt: string | null;
};

export type GoOnlineSelfiesResponse = {
  success: boolean;
  count: number;
  items: GoOnlineSelfie[];
};

/** Fetch a rider's go-online selfie history (latest first per backend ordering). */
export function useGoOnlineSelfies(riderId: string) {
  return useQuery({
    queryKey: ["rider-selfies", riderId],
    queryFn: async () => {
      const r = await axiosInstance.get<GoOnlineSelfiesResponse>(
        `/api/v1/admin/riders/${riderId}/go-online-selfies`
      );
      return r.data;
    },
    enabled: !!riderId,
  });
}

/**
 * Approve / reject a go-online selfie session. note is optional. Invalidates the
 * rider's selfie list so the reviewed status updates immediately.
 */
export function useReviewGoOnlineSelfie() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (vars: {
      // riderId is carried only to scope cache invalidation in onSuccess; not sent to the API.
      riderId: string;
      sessionId: string;
      status: Extract<GoOnlineSelfieStatus, "approved" | "rejected">;
      note?: string;
    }) => {
      const r = await axiosInstance.post<{ success: boolean }>(
        `/api/v1/admin/riders/go-online-selfies/${vars.sessionId}/review`,
        { status: vars.status, ...(vars.note ? { note: vars.note } : {}) }
      );
      return r.data;
    },
    onSuccess: (_data, { riderId }) => {
      void queryClient.invalidateQueries({ queryKey: ["rider-selfies", riderId] });
    },
  });
}
