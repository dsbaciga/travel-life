import { z } from 'zod';

export const PdfImportStatusEnum = z.enum(['UPLOADED', 'PARSING', 'PARSED', 'PARSE_FAILED', 'NO_ENTITIES']);
export type PdfImportStatus = z.infer<typeof PdfImportStatusEnum>;

export const PendingEntityTypeEnum = z.enum(['TRANSPORTATION', 'LODGING', 'ACTIVITY', 'LOCATION']);
export type PendingEntityType = z.infer<typeof PendingEntityTypeEnum>;

export const PendingEntityStatusEnum = z.enum(['PENDING', 'ACCEPTED', 'REJECTED']);
export type PendingEntityStatus = z.infer<typeof PendingEntityStatusEnum>;

export const acceptPendingEntitySchema = z.object({
  tripId: z.number().int().positive(),
  overrides: z.record(z.string(), z.unknown()).optional(),
});
export type AcceptPendingEntityInput = z.infer<typeof acceptPendingEntitySchema>;

export const updatePendingEntitySchema = z.object({
  parsedData: z.record(z.string(), z.unknown()).optional(),
  matchedTripId: z.number().int().positive().nullable().optional(),
});
export type UpdatePendingEntityInput = z.infer<typeof updatePendingEntitySchema>;

export const listPdfImportsQuerySchema = z.object({
  status: PdfImportStatusEnum.optional(),
  limit: z.coerce.number().int().positive().default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

export const listPendingEntitiesQuerySchema = z.object({
  pdfImportId: z.coerce.number().int().positive().optional(),
  status: PendingEntityStatusEnum.optional(),
  entityType: PendingEntityTypeEnum.optional(),
});

/** Longest pasted text accepted by POST /pdf-imports/text. */
export const MAX_IMPORT_TEXT_CHARS = 50000;

export const importTextSchema = z.object({
  text: z
    .string()
    .refine((value) => value.trim().length > 0, { message: 'Paste the booking text first.' })
    .refine((value) => value.length <= MAX_IMPORT_TEXT_CHARS, {
      message: `That text is too long. The limit is ${MAX_IMPORT_TEXT_CHARS.toLocaleString('en-US')} characters.`,
    }),
  tripId: z.number().int().positive().optional(),
});
export type ImportTextInput = z.infer<typeof importTextSchema>;

const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date like 2027-03-12.');

/** A trip to create from the import itself, with the title and dates the user confirmed. */
export const newTripFromImportSchema = z
  .object({
    title: z.string().trim().min(1, 'Give the trip a title.').max(500),
    startDate: dateOnly,
    endDate: dateOnly,
  })
  .refine((trip) => trip.endDate >= trip.startDate, {
    message: 'The trip cannot end before it starts.',
    path: ['endDate'],
  });
export type NewTripFromImportInput = z.infer<typeof newTripFromImportSchema>;

/**
 * Accept several pending items of one import into one trip: an existing one
 * (`tripId`) or a new one made from the import (`newTrip`), never both.
 * `items` limits which items are accepted (default: every pending one) and can
 * carry per-item edits.
 */
export const acceptAllSchema = z
  .object({
    tripId: z.number().int().positive().optional(),
    newTrip: newTripFromImportSchema.optional(),
    items: z
      .array(
        z.object({
          id: z.number().int().positive(),
          overrides: z.record(z.string(), z.unknown()).optional(),
        })
      )
      .min(1)
      .max(200)
      .optional(),
  })
  .refine((body) => (body.tripId === undefined) !== (body.newTrip === undefined), {
    message: 'Choose a trip, or create a new one.',
  });
export type AcceptAllInput = z.infer<typeof acceptAllSchema>;
