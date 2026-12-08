// lib/axios/server-error.ts
//
// Prefer the SERVER's message over a generic client string.
//
// WHY (wallet-issues #1 / #18): the withdrawal endpoints answer with a
// structured body — 409 { error, message: "Insufficient balance: requested X
// exceeds available Y", code: 'insufficient_balance' }, 400 code
// 'branch_required', 403 for a branch that is not yours. Every one of those was
// being swallowed into "Failed to submit withdrawal request. Please try again.",
// which tells the vendor nothing and generated support tickets.
//
// Backend envelope: walletWithdrawal.controller.js `safe()` replies
// `{ error: e.name, message: e.message }` and stamps `err.code` on the
// business-rule errors.

/** The structured body foodgo-backend sends on a handled error. */
type ServerErrorBody = {
  message?: string;
  error?: string;
  code?: string;
  /**
   * The CONSTRUCTIVE payload on a refusal that is not a dead end.
   *
   * The backend's helpers/httpError.helper.js forwards `details` (and `code`)
   * on every handled error precisely so a client can act on a refusal rather
   * than only report it: `vendor_balance_limit_reached` carries the figures,
   * `topup_request_pending` carries the request that already exists.
   */
  details?: unknown;
};

type AxiosLikeError = {
  response?: { status?: number; data?: ServerErrorBody };
  message?: string;
};

/** The server's own message, when it sent one. */
export function serverErrorMessage(err: unknown): string | undefined {
  const body = (err as AxiosLikeError)?.response?.data;
  if (body?.message) return body.message;
  return err instanceof Error ? err.message : undefined;
}

/**
 * The machine-readable error code, when the server sent one
 * (`insufficient_balance`, `branch_required`, …). Use it to pick a localized
 * message; fall back to `serverErrorMessage` when it is absent.
 */
export function serverErrorCode(err: unknown): string | undefined {
  return (err as AxiosLikeError)?.response?.data?.code;
}

/** HTTP status of a failed request, when there was a response at all. */
export function serverErrorStatus(err: unknown): number | undefined {
  return (err as AxiosLikeError)?.response?.status;
}

/**
 * The whole structured body, when the server sent one.
 *
 * ONE READER. Two pages had already inlined their own cast of this shape
 * (`errorBodyOf` in admin/orders/new), and a third was about to — each one a
 * place where a forgotten `details` silently turns a constructive refusal back
 * into a dead end.
 */
export function serverErrorBody(err: unknown): ServerErrorBody | undefined {
  return (err as AxiosLikeError)?.response?.data;
}

/** The figures the order-placement gate sends with a 422. */
export type PlacementLimitDetails = {
  available: number;
  limit: number;
  shortfall: number;
  currency?: string;
};

/**
 * Read a `422 vendor_balance_limit_reached` refusal, or null when the error is
 * something else.
 *
 * Returns null when `details` is absent even if the code matches, so the caller
 * falls back to the server's own figure-bearing sentence rather than rendering
 * an empty banner — the same rule the Flutter mirror
 * (`vendorBalanceLimitFromError`) follows.
 */
export function placementLimitFromError(err: unknown): PlacementLimitDetails | null {
  const body = serverErrorBody(err);
  if (body?.code !== "vendor_balance_limit_reached") return null;
  const d = body.details as Partial<PlacementLimitDetails> | undefined;
  if (!d || typeof d.available !== "number" || typeof d.limit !== "number") return null;
  return {
    available: d.available,
    limit: d.limit,
    // Derive it when the server omits it, exactly as the Dart mirror does.
    shortfall: typeof d.shortfall === "number" ? d.shortfall : d.limit - d.available,
    currency: d.currency,
  };
}

/** The figures the rider wallet lock sends with 403 (go online) / 422 (assign). */
export type RiderWalletNegativeDetails = {
  /** The (negative) wallet balance. */
  balance: number;
  /** What the rider must top up to reach 0. */
  shortfall: number;
  currency?: string;
};

function toFigure(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  // Money is a 2dp string on some routes; accept both rather than drop the figure.
  if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return null;
}

/**
 * Read a `rider_wallet_negative` refusal (422 on assign, 403 on go-online), or
 * null when the error is something else.
 *
 * Same rule as placementLimitFromError: a matching code with unusable
 * `details` returns null, so the caller falls back to the server's own
 * sentence instead of rendering "PKR NaN".
 */
export function riderWalletNegativeFromError(err: unknown): RiderWalletNegativeDetails | null {
  const body = serverErrorBody(err);
  if (body?.code !== "rider_wallet_negative") return null;
  const d = body.details as Record<string, unknown> | undefined;
  const balance = toFigure(d?.balance);
  const shortfall = toFigure(d?.shortfall);
  if (balance === null || shortfall === null) return null;
  return {
    balance,
    shortfall,
    currency: typeof d?.currency === "string" ? d.currency : undefined,
  };
}
