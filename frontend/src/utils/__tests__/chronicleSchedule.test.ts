import { describe, it, expect } from 'vitest';
import type { ChronicleBlock } from '../dayChronicle';
import { planScheduleOnDay } from '../chronicleSchedule';

function block(
  entityType: ChronicleBlock['entityType'],
  raw: ChronicleBlock['raw'] = { name: 'x', notes: null, cost: null, currency: null, start: null }
): ChronicleBlock {
  return {
    key: `${entityType}-1`,
    number: 0,
    entityType,
    entityId: 1,
    lens: 'activity',
    title: 'x',
    subtitle: null,
    notes: null,
    time: null,
    timezone: 'Asia/Tokyo',
    allDay: true,
    cost: null,
    currency: null,
    rating: null,
    photoCount: 0,
    confirmationNumber: null,
    point: null,
    endPoint: null,
    legacyTab: 'activities',
    unscheduled: true,
    raw,
  };
}

describe('planScheduleOnDay', () => {
  it('schedules an activity as all-day on the chosen day, not at 10:00', () => {
    const plan = planScheduleOnDay(block('activity'), '2026-10-14');
    // Midnight in Tokyo on the 14th is 15:00Z on the 13th.
    expect(plan).toMatchObject({
      kind: 'activity',
      needsTime: false,
      data: { startTime: '2026-10-13T15:00:00.000Z', allDay: true, timezone: 'Asia/Tokyo' },
    });
  });

  it('schedules a custom item as all-day too', () => {
    const plan = planScheduleOnDay(block('custom'), '2026-10-14');
    expect(plan).toMatchObject({ kind: 'custom', needsTime: false, data: { allDay: true } });
  });

  it('keeps the zone an item already has instead of overwriting it', () => {
    const plan = planScheduleOnDay(
      block('activity', { name: 'x', notes: null, cost: null, currency: null, start: null, timezone: 'Europe/Rome' }),
      '2026-10-14'
    );
    expect(plan && 'timezone' in plan.data).toBe(false);
  });

  it('gives transport the start of the day and asks for a time', () => {
    const transport = planScheduleOnDay(block('transportation'), '2026-10-14');
    expect(transport).toMatchObject({
      kind: 'transportation',
      needsTime: true,
      data: { departureTime: '2026-10-13T15:00:00.000Z', startTimezone: 'Asia/Tokyo' },
    });
  });

  it('has no plan for a stay: its check-in and check-out are required, so it is never unscheduled', () => {
    expect(planScheduleOnDay(block('lodging'), '2026-10-14')).toBeNull();
  });

  it('puts a meal, a journal entry and an expense on the day as a calendar date', () => {
    expect(planScheduleOnDay(block('food'), '2026-10-14')).toMatchObject({
      kind: 'food',
      needsTime: false,
      data: { date: '2026-10-14' },
    });
    expect(planScheduleOnDay(block('journal'), '2026-10-14')).toMatchObject({
      kind: 'journal',
      data: { entryDate: '2026-10-14' },
    });
    expect(planScheduleOnDay(block('expense'), '2026-10-14')).toMatchObject({
      kind: 'expense',
      data: { date: '2026-10-14' },
    });
  });

  it('has no plan for a stay, which always has a day', () => {
    expect(planScheduleOnDay(block('lodging'), '2026-10-14')).toBeNull();
  });
});
