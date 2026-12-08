import { z } from "zod";

// ─── Announcement composer schema ────────────────────────────────────────────
// Matches the fixed cross-stack contract for POST /api/v1/announcement:
//   { title, body, imageUrl?, category, audience, targetUserIds? }
// Field names are camelCase and must NOT be renamed — they're shared with the
// backend and the mobile clients.

export const ANNOUNCEMENT_CATEGORIES = ["promo", "news", "system"] as const;
export const ANNOUNCEMENT_AUDIENCES = ["all", "riders", "vendors", "specific"] as const;

export type AnnouncementCategory = (typeof ANNOUNCEMENT_CATEGORIES)[number];
export type AnnouncementAudience = (typeof ANNOUNCEMENT_AUDIENCES)[number];

export const announcementSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, { message: "Title is required" })
      .max(200, { message: "Title must be 200 characters or fewer" }),
    body: z
      .string()
      .trim()
      .min(1, { message: "Body is required" })
      .max(5000, { message: "Body must be 5000 characters or fewer" }),
    // Optional image. Empty string is normalised to undefined so a blank field
    // never fails the url() check and is simply omitted from the request.
    imageUrl: z
      .union([z.string().url({ message: "Image URL is invalid" }), z.literal(""), z.null()])
      .optional()
      .transform((v) => (v === "" || v === null ? undefined : v)),
    category: z.enum(ANNOUNCEMENT_CATEGORIES, { message: "Select a category" }),
    audience: z.enum(ANNOUNCEMENT_AUDIENCES, { message: "Select an audience" }),
    // USER ids of the specific recipients. Only meaningful when audience is
    // "specific"; ignored by the backend otherwise.
    targetUserIds: z
      .array(z.string().uuid({ message: "Invalid user id" }))
      .optional()
      .default([]),
  })
  .refine((data) => data.audience !== "specific" || (data.targetUserIds?.length ?? 0) > 0, {
    message: "Select at least one recipient",
    path: ["targetUserIds"],
  });

export type AnnouncementFormValues = z.infer<typeof announcementSchema>;
