import { z } from "zod";

/**
 * ─── Auto-assign settings contract ────────────────────────────────────────────
 *
 * Shared field group `auto_assign` {enabled, waitSeconds, batchLimit}. Peers that
 * MUST keep the same ranges (change them in the same PR — see field-contracts.md):
 *   • foodgo-backend → src/services/settings.service.js   (sanitizeAutoAssign clamps)
 *   • foodgo-backend → src/edge/http/routes/admin.routes.js (PATCH body schema)
 *
 * The ranges below are deliberately IDENTICAL to the server clamp, not stricter:
 * a UI-only tightening would silently lock an operator out of editing a stored
 * value that already violates it (CLAUDE.md rule 10).
 *
 * `sweepEveryMs` is read-only over the API — it is returned by GET so the UI can
 * state the honest window (waitSeconds … waitSeconds + sweepEveryMs) instead of
 * inventing precision, and it is absent from the PATCH body on purpose.
 */

export const WAIT_SECONDS_MIN = 0;
export const WAIT_SECONDS_MAX = 3600;

export const BATCH_LIMIT_MIN = 1;
export const BATCH_LIMIT_MAX = 500;

/**
 * The single wait-window knob. Coerces because it is bound to a text input —
 * `z.coerce` turns "" into 0, which is a LEGAL value here (0 means "assign as
 * soon as the next tick sees it"), so the caller must reject a blank string
 * before parsing rather than relying on the schema to catch it.
 */
export const waitSecondsSchema = z.coerce
  .number({ error: "Wait window must be a number" })
  .int({ message: "Wait window must be a whole number of seconds" })
  .min(WAIT_SECONDS_MIN, { message: `Wait window cannot be less than ${WAIT_SECONDS_MIN}s` })
  .max(WAIT_SECONDS_MAX, { message: `Wait window cannot be more than ${WAIT_SECONDS_MAX}s` });

export const batchLimitSchema = z.coerce
  .number({ error: "Batch limit must be a number" })
  .int({ message: "Batch limit must be a whole number" })
  .min(BATCH_LIMIT_MIN)
  .max(BATCH_LIMIT_MAX);

/** Mirrors the PATCH /admin/settings/auto-assign body — every field optional. */
export const autoAssignSettingsSchema = z.object({
  enabled: z.boolean().optional(),
  waitSeconds: waitSecondsSchema.optional(),
  batchLimit: batchLimitSchema.optional(),
  // zoneDispatchMode is no longer patchable — automatic dispatch is always
  // same-zone only (backend settings.service).
});

export type AutoAssignSettingsValues = z.infer<typeof autoAssignSettingsSchema>;
