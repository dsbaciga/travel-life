/**
 * The review queue: items the server read out of an imported booking, waiting for the user to
 * accept or reject them. Pure, so the field names and requests, which must match the backend's
 * `/pdf-imports/pending` routes, are tested in Node.
 */
import { transportRowTitle } from './rowTitles';

/** A waiting item as `GET /pdf-imports/pending` returns it (the fields the phone uses). */
export interface PendingEntity {
  id: number;
  entityType: string;
  /** The trip whose dates cover the booking, if the server found one. */
  matchedTripId: number | null;
  parsedData: Record<string, unknown> | null;
}

/** Only what still needs a decision: without the status the server also returns reviewed items. */
export const PENDING_REVIEW_REQUEST = {
  path: '/pdf-imports/pending',
  query: { status: 'PENDING' },
} as const;

/** The items to review while looking at a trip: matched to it, or to no trip yet. */
export function pendingForTrip(entities: readonly PendingEntity[], tripId: number): PendingEntity[] {
  return entities.filter((entity) => entity.matchedTripId === null || entity.matchedTripId === tripId);
}

/** The booking's own name, or the carrier and route ("TAP, JFK to LIS") for a leg, which has none. */
export function pendingTitle(entity: PendingEntity): string {
  const text = (key: string) => {
    const value = entity.parsedData?.[key];
    return typeof value === 'string' && value.trim() ? value.trim() : null;
  };
  const name = text('name');
  if (name) return name;
  if (entity.entityType === 'TRANSPORTATION') {
    const route = transportRowTitle(text('fromLocationName'), text('toLocationName'), '');
    const title = [text('carrier'), route].filter(Boolean).join(', ');
    if (title) return title;
  }
  return 'Untitled booking';
}

/** Accept adds the item to `tripId`, the trip on screen; reject needs no trip. */
export function reviewRequest(verb: 'accept' | 'reject', entityId: number, tripId: number) {
  return {
    path: `/pdf-imports/pending/${entityId}/${verb}`,
    options: { method: 'POST' as const, body: verb === 'accept' ? { tripId } : {} },
  };
}
