import { describe, it, expect } from 'vitest';
import type { BookingDeadline } from '../../types/bookingDeadline';
import { deadlineLabel, upcomingDeadlines } from '../chronicleDeadlines';

const deadline = (overrides: Partial<BookingDeadline>): BookingDeadline => ({
  id: 1,
  tripId: 10,
  entityType: null,
  entityId: null,
  title: null,
  kind: 'cancellation',
  dueAt: '2026-10-20T12:00:00.000Z',
  note: null,
  dismissedAt: null,
  createdAt: '2026-10-01T00:00:00.000Z',
  updatedAt: '2026-10-01T00:00:00.000Z',
  ...overrides,
});

describe('upcomingDeadlines', () => {
  const now = new Date('2026-10-15T00:00:00.000Z');

  it('lists the soonest first and leaves out passed and dismissed ones', () => {
    const list = upcomingDeadlines(
      [
        deadline({ id: 1, dueAt: '2026-10-25T00:00:00.000Z' }),
        deadline({ id: 2, dueAt: '2026-10-10T00:00:00.000Z' }),
        deadline({ id: 3, dueAt: '2026-10-18T00:00:00.000Z', dismissedAt: '2026-10-14T00:00:00.000Z' }),
        deadline({ id: 4, dueAt: '2026-10-17T00:00:00.000Z' }),
      ],
      now
    );
    expect(list.map((d) => d.id)).toEqual([4, 1]);
  });

  it('caps the list', () => {
    const many = [1, 2, 3, 4, 5].map((n) => deadline({ id: n, dueAt: `2026-10-${15 + n}T00:00:00.000Z` }));
    expect(upcomingDeadlines(many, now, 2)).toHaveLength(2);
    expect(upcomingDeadlines(many, now)).toHaveLength(3);
  });
});

describe('deadlineLabel', () => {
  it('uses the title, then the kind', () => {
    expect(deadlineLabel(deadline({ title: ' Pay the deposit ' }))).toBe('Pay the deposit');
    expect(deadlineLabel(deadline({ kind: 'check_in' }))).toBe('Online check-in opens');
  });
});
