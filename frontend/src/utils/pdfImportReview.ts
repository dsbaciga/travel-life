import type { AcceptAllResult, PendingEntity, PendingEntityType } from '../types/pdfImport';

export const ENTITY_TYPE_LABELS: Record<PendingEntityType, string> = {
  TRANSPORTATION: 'Transport',
  LODGING: 'Stay',
  ACTIVITY: 'Activity',
  LOCATION: 'Place',
};

/** Fields shown (and editable) for each kind of booking, in display order. */
export const ENTITY_FIELDS: Record<PendingEntityType, string[]> = {
  TRANSPORTATION: ['type', 'carrier', 'vehicleNumber', 'fromLocationName', 'toLocationName', 'departureTime', 'arrivalTime', 'confirmationNumber', 'notes'],
  LODGING: ['type', 'name', 'address', 'checkInDate', 'checkOutDate', 'confirmationNumber', 'notes'],
  ACTIVITY: ['name', 'description', 'startTime', 'endTime', 'bookingReference', 'notes'],
  LOCATION: ['name', 'address'],
};

/** A short name for a booking, e.g. the hotel, or the carrier and route. */
export function describeEntity(data: Record<string, unknown>): string | null {
  const text = (key: string) => (typeof data[key] === 'string' && data[key] ? (data[key] as string) : null);
  const route =
    text('fromLocationName') && text('toLocationName')
      ? `${text('fromLocationName')} → ${text('toLocationName')}`
      : null;
  return text('name') ?? ([text('carrier'), route].filter(Boolean).join(', ') || null);
}

/** The trip most items were matched to by date, if any (ties go to the first seen). */
export function pickDefaultTripId(entities: Pick<PendingEntity, 'matchedTripId'>[]): number | undefined {
  const counts = new Map<number, number>();
  for (const entity of entities) {
    if (entity.matchedTripId != null) {
      counts.set(entity.matchedTripId, (counts.get(entity.matchedTripId) ?? 0) + 1);
    }
  }
  let best: number | undefined;
  let bestCount = 0;
  for (const [id, count] of counts) {
    if (count > bestCount) {
      best = id;
      bestCount = count;
    }
  }
  return best;
}

export interface NewTripDraft {
  title: string;
  startDate: string;
  endDate: string;
}

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/** What is wrong with a new-trip form, or null when it can be sent. Dates compare as plain strings. */
export function validateNewTrip(draft: NewTripDraft): string | null {
  if (!draft.title.trim()) return 'Give the trip a title.';
  if (!DATE_ONLY.test(draft.startDate) || !DATE_ONLY.test(draft.endDate)) return 'Choose the trip dates.';
  if (draft.endDate < draft.startDate) return "The trip can't end before it starts.";
  return null;
}

/** One sentence on how an accept went, for the banner. */
export function summariseAccept(result: AcceptAllResult, tripTitle?: string): string {
  const where = tripTitle ? ` to ${tripTitle}` : '';
  const added = result.accepted;
  if (added === 0 && result.failed === 0) return 'Everything here was already added.';
  if (added === 0) return `Nothing was added. ${result.failed === 1 ? 'The item has' : 'The items have'} a problem to fix.`;
  const noun = added === 1 ? 'booking' : 'bookings';
  const base = `Added ${added} ${noun}${where}.`;
  return result.failed > 0
    ? `${base} ${result.failed} could not be added; see below.`
    : base;
}
