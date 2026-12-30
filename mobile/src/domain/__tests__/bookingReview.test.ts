/** The phone's side of the backend's pending-booking routes. */
import { describe, expect, it } from 'vitest';

import { PENDING_REVIEW_REQUEST, pendingForTrip, pendingTitle, reviewRequest, type PendingEntity } from '../bookingReview';

const item = (over: Partial<PendingEntity> = {}): PendingEntity => ({
  id: 1,
  entityType: 'LODGING',
  matchedTripId: null,
  parsedData: { name: 'Hotel Alfama' },
  ...over,
});

describe('pendingForTrip', () => {
  it('keeps items matched to this trip or to none, and leaves out other trips', () => {
    const list = [item({ id: 1 }), item({ id: 2, matchedTripId: 7 }), item({ id: 3, matchedTripId: 8 })];
    expect(pendingForTrip(list, 7).map((entity) => entity.id)).toEqual([1, 2]);
  });
});

describe('pendingTitle', () => {
  it('uses the name the server read', () => {
    expect(pendingTitle(item())).toBe('Hotel Alfama');
  });

  it('names a leg by its carrier and route, with whichever is known', () => {
    const leg = (parsedData: Record<string, unknown>) => pendingTitle(item({ entityType: 'TRANSPORTATION', parsedData }));
    expect(leg({ carrier: 'TAP', fromLocationName: 'JFK', toLocationName: 'LIS' })).toBe('TAP, JFK to LIS');
    expect(leg({ fromLocationName: 'JFK', toLocationName: 'LIS' })).toBe('JFK to LIS');
    expect(leg({ carrier: 'TAP', fromLocationName: 'JFK' })).toBe('TAP');
  });

  it('manages without any name', () => {
    expect(pendingTitle(item({ parsedData: null }))).toBe('Untitled booking');
    expect(pendingTitle(item({ entityType: 'TRANSPORTATION', parsedData: { carrier: ' ' } }))).toBe('Untitled booking');
  });
});

describe('requests', () => {
  it('asks only for items still waiting', () => {
    expect(PENDING_REVIEW_REQUEST).toEqual({ path: '/pdf-imports/pending', query: { status: 'PENDING' } });
  });

  it('accepts into the trip on screen: the server refuses an accept without a tripId', () => {
    expect(reviewRequest('accept', 5, 7)).toEqual({
      path: '/pdf-imports/pending/5/accept',
      options: { method: 'POST', body: { tripId: 7 } },
    });
  });

  it('rejects without a trip', () => {
    expect(reviewRequest('reject', 5, 7)).toEqual({
      path: '/pdf-imports/pending/5/reject',
      options: { method: 'POST', body: {} },
    });
  });
});
