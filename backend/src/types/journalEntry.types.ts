import { z } from 'zod';
import {
  optionalNullable,
  optionalNumericId,
  requiredStringWithMax,
  optionalDatetime,
  optionalStringWithMax,
  optionalNotes,
} from '../validation/zodHelpers';

export interface JournalEntry {
  id: number;
  tripId: number;
  /** The place the entry is about (a place of the same trip), or null. */
  locationId: number | null;
  date: Date | null;
  title: string | null;
  content: string;
  entryType: string;
  mood: string | null;
  weatherNotes: string | null;
  createdAt: Date;
  updatedAt: Date;
}

// Validation schemas
export const createJournalEntrySchema = z.object({
  tripId: z.number(),
  title: requiredStringWithMax(500),
  content: z.string().min(1),
  // Null makes a trip-level entry that belongs to no day; omitted means today.
  entryDate: z.string().nullable().optional(),
  // Alias for entryDate: the response shape uses `date`, so accept it as an
  // input alias too and allow round-tripping without breaking entryDate callers.
  date: z.string().optional(),
  entryType: z.string().optional(), // Optional, defaults to 'daily' in service
  mood: z.string().max(50).optional(),
  weatherNotes: z.string().optional(),
  // The place the entry is about: a place of the same trip.
  locationId: z.number().int().positive().optional().nullable(),
});

export const updateJournalEntrySchema = z.object({
  title: optionalNullable(requiredStringWithMax(500)),
  content: z.string().min(1).optional(),
  entryDate: optionalDatetime(),
  // Alias for entryDate (see createJournalEntrySchema)
  date: optionalDatetime(),
  mood: optionalStringWithMax(50),
  weatherNotes: optionalNotes(),
  // Null clears the place. It must be a place of the entry's trip.
  locationId: optionalNumericId(),
});

export type CreateJournalEntryInput = z.infer<typeof createJournalEntrySchema>;
export type UpdateJournalEntryInput = z.infer<typeof updateJournalEntrySchema>;
