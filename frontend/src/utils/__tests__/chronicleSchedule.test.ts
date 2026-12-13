import { describe, it, expect } from 'vitest';
import type { ChronicleBlock } from '../dayChronicle';
import { canUnschedule, planScheduleOnDay, planUnschedule } from '../chronicleSchedule';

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

describe('canUnschedule', () => {
  it('allows activities, custom items and transport only', () => {
    expect(canUnschedule(block('activity'))).toBe(true);
    expect(canUnschedule(block('custom'))).toBe(true);
    expect(canUnschedule(block('transportation'))).toBe(true);
    for (const kind of ['food', 'journal', 'expense', 'lodging'] as const) {
      expect(canUnschedule(block(kind))).toBe(false);
    }
  });
});

describe('planUnschedule', () => {
  const entities = {
    activities: [
      { id: 1, startTime: '2026-10-13T15:00:00.000Z', endTime: null, allDay: true },
      { id: 2, startTime: '2026-10-13T01:00:00.000Z', endTime: '2026-10-13T03:00:00.000Z', allDay: false },
    ],
    customItems: [{ id: 1, startTime: '2026-10-14T00:00:00.000Z', endTime: null, allDay: true }],
    transportation: [
      { id: 1, departureTime: '2026-10-13T09:00:00.000Z', arrivalTime: '2026-10-13T11:00:00.000Z' },
      { id: 2, departureTime: '2026-10-13T09:00:00.000Z', arrivalTime: null },
    ],
  } as unknown as Parameters<typeof planUnschedule>[1];

  it('clears the times and the all-day flag of an activity, and undoes to the exact values', () => {
    const plan = planUnschedule(block('activity'), entities);
    expect(plan?.patch).toEqual({
      kind: 'activity',
      id: 1,
      data: { startTime: null, endTime: null, allDay: false },
    });
    expect(plan?.undo).toEqual({
      kind: 'activity',
      id: 1,
      data: { startTime: '2026-10-13T15:00:00.000Z', endTime: null, allDay: true },
    });
  });

  it('restores a timed activity with its end', () => {
    const plan = planUnschedule({ ...block('activity'), entityId: 2 }, entities);
    expect(plan?.undo).toEqual({
      kind: 'activity',
      id: 2,
      data: { startTime: '2026-10-13T01:00:00.000Z', endTime: '2026-10-13T03:00:00.000Z', allDay: false },
    });
  });

  it('plans a custom item', () => {
    const plan = planUnschedule(block('custom'), entities);
    expect(plan?.patch).toMatchObject({ kind: 'custom', data: { startTime: null, endTime: null, allDay: false } });
    expect(plan?.undo).toMatchObject({ kind: 'custom', data: { allDay: true } });
  });

  it('clears departure and arrival of transport and keeps a null arrival on undo', () => {
    const plan = planUnschedule({ ...block('transportation'), entityId: 2 }, entities);
    expect(plan?.patch).toEqual({
      kind: 'transportation',
      id: 2,
      data: { departureTime: null, arrivalTime: null },
    });
    expect(plan?.undo).toEqual({
      kind: 'transportation',
      id: 2,
      data: { departureTime: '2026-10-13T09:00:00.000Z', arrivalTime: null },
    });
  });

  it('refuses kinds that hold only a date', () => {
    for (const kind of ['food', 'journal', 'expense', 'lodging'] as const) {
      expect(planUnschedule(block(kind), entities)).toBeNull();
    }
  });

  it('returns null when the item is not loaded', () => {
    expect(planUnschedule({ ...block('activity'), entityId: 99 }, entities)).toBeNull();
    expect(planUnschedule({ ...block('transportation'), entityId: 99 }, entities)).toBeNull();
    expect(planUnschedule({ ...block('custom'), entityId: 99 }, entities)).toBeNull();
  });
});
