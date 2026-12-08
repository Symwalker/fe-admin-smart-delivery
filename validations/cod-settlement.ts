import { z } from "zod";

// ─── COD settlement claim (vendor raises, admin clears from the rider wallet) ──
//
// These two schemas are the Zod side of ONE shared shape (Ajv = Zod = Dart).
// The backend owner is foodgo-backend src/edge/http/routes/conflict.routes.js;
// the Flutter mirror is lib/features/conflicts/data/. Change all three together.
//
// What is deliberately NOT here: an amount or a list of orderIds on the raise
// body. The server snapshots both from its own pending-COD rule
// (helpers/codLedger.pendingCodWhere). A client that could send an amount could
// ask admin to pay a figure the ledger never accrued.
//
// `riderId` uses z.guid(), not z.uuid(): Zod 4's uuid() enforces the RFC
// version nibble, Ajv's `format: uuid` does not. guid() accepts exactly what
// the server accepts, so the two validators can never disagree on a rider id.

/** Ajv: `^\d+(\.\d{1,2})?$` — a 2dp decimal STRING, the wallet routes' money shape. */
export const MONEY_STRING_PATTERN = /^\d+(\.\d{1,2})?$/;

export const CLAIM_DESCRIPTION_MIN = 3;
export const CLAIM_DESCRIPTION_MAX = 2000;
export const CLIENT_REQUEST_ID_MAX = 200;
export const RESOLUTION_NOTE_MAX = 2000;

/** POST /api/v1/conflict/cod-settlement */
export const raiseCodSettlementSchema = z
  .object({
    riderId: z.guid({ message: "Pick a rider" }),
    description: z
      .string()
      .trim()
      .min(CLAIM_DESCRIPTION_MIN, { message: "Write at least 3 characters" })
      .max(CLAIM_DESCRIPTION_MAX, { message: "Keep it under 2000 characters" }),
    clientRequestId: z.string().max(CLIENT_REQUEST_ID_MAX).optional(),
  })
  // additionalProperties:false on the server — an extra key is a 400 there, so
  // it is a validation failure here too rather than a silent strip.
  .strict();

export type RaiseCodSettlementValues = z.infer<typeof raiseCodSettlementSchema>;

/** POST /api/v1/conflict/:id/approve-cod-settlement */
export const approveCodSettlementSchema = z
  .object({
    // The figure admin was SHOWN. The server pays only if it still matches the
    // live sum, else 409 cod_settlement_amount_changed — so this binds the
    // button label to the money that moves.
    expectedAmount: z.string().regex(MONEY_STRING_PATTERN, { message: "Invalid amount" }),
    resolutionNote: z.string().trim().max(RESOLUTION_NOTE_MAX).optional(),
  })
  .strict();

export type ApproveCodSettlementValues = z.infer<typeof approveCodSettlementSchema>;
