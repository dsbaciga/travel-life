import { describe, it, expect } from 'vitest';
import type { Activity } from '../../types/activity';
import type { Transportation } from '../../types/transportation';
import type { Lodging } from '../../types/lodging';
import type { FoodLogEntry } from '../../types/foodLog';
import type { CustomItem } from '../../types/customItem';
import type { ChronicleBlock } from '../dayChronicle';
import {
  addDaysToDayKey,
  dayDelta,
  planBulkMove,
  planCheckOutMove,
  shiftInstantByDays,
} from '../chronicleBulkMove';

const resolve = (tz: string | null | undefined) => tz || 'Asia/Tokyo';

function block(partial: Partial<ChronicleBlock> & Pick<ChronicleBlock, 'entityType' | 'entityId'>): ChronicleBlock {
  return {
    key: `${partial.entityType}-${partial.entityId}`,
    number: 1,
    lens: 'activity',
    title: 'x',
    subtitle: null,
    notes: null,
    time: null,
    timezone: 'Asia/Tokyo',
    allDay: false,
    cost: null,
    currency: null,
    rating: null,
    photoCount: 0,
    confirmationNumber: null,
    point: null,
    endPoint: null,
    ...partial,
  } as ChronicleBlock;
}

describe('day arithmetic', () => {
  it('computes whole-day deltas and shifts keys across month ends', () => {
    expect(dayDelta('2026-03-01', '2026-03-04')).toBe(3);
    expect(dayDelta('2026-03-04', '2026-03-01')).toBe(-3);
    expect(addDaysToDayKey('2026-02-27', 3)).toBe('2026-03-02');
  });
});

describe('shiftInstantByDays', () => {
  it('keeps the wall-clock time in the entity zone', () => {
    // 21:30 in Tokyo on 2026-03-01 is 12:30Z
    const shifted = shiftInstantByDays('2026-03-01T12:30:00.000Z', 2, 'Asia/Tokyo');
    expect(shifted).toBe('2026-03-03T12:30:00.000Z');
  });

  it('keeps local time across a DST change', () => {
    // 09:00 New York on 2026-03-07 (EST, 14:00Z) moved past the 2026-03-08 spring-forward
    const shifted = shiftInstantByDays('2026-03-07T14:00:00.000Z', 2, 'America/New_York');
    expect(shifted).toBe('2026-03-09T13:00:00.000Z'); // 09:00 EDT
  });

  it('returns null for missing input and the input itself for a zero delta', () => {
    expect(shiftInstantByDays(null, 1, 'UTC')).toBeNull();
    expect(shiftInstantByDays('2026-03-01T00:00:00.000Z', 0, 'UTC')).toBe('2026-03-01T00:00:00.000Z');
  });
});

describe('planBulkMove', () => {
  const activity = {
    id: 1,
    startTime: '2026-03-01T00:30:00.000Z', // 09:30 Tokyo
    endTime: '2026-03-01T03:00:00.000Z', // 12:00 Tokyo
    timezone: 'Asia/Tokyo',
    allDay: false,
  } as unknown as Activity;
  const allDayActivity = {
    id: 2,
    startTime: '2026-02-28T15:00:00.000Z', // 00:00 Tokyo on the 1st
    endTime: null,
    timezone: 'Asia/Tokyo',
    allDay: true,
  } as unknown as Activity;
  const transport = {
    id: 3,
    departureTime: '2026-03-01T22:00:00.000Z', // 07:00 Tokyo on the 2nd
    arrivalTime: '2026-03-02T06:00:00.000Z',
    startTimezone: 'Asia/Tokyo',
    endTimezone: 'Europe/Paris',
  } as unknown as Transportation;
  const stay = {
    id: 4,
    checkInDate: '2026-03-01T06:00:00.000Z',
    checkOutDate: '2026-03-04T02:00:00.000Z',
    timezone: 'Asia/Tokyo',
  } as unknown as Lodging;
  const entities = { activities: [activity, allDayActivity], transportation: [transport], lodging: [stay] };

  it('shifts start and end together, preserving duration and time of day', () => {
    const { patches } = planBulkMove(
      [block({ entityType: 'activity', entityId: 1 })],
      entities,
      '2026-03-01',
      '2026-03-04',
      resolve
    );
    expect(patches).toEqual([
      {
        kind: 'activity',
        id: 1,
        data: { startTime: '2026-03-04T00:30:00.000Z', endTime: '2026-03-04T03:00:00.000Z' },
      },
    ]);
  });

  it('keeps all-day items at their midnight and never sets a time on them', () => {
    const { patches } = planBulkMove(
      [block({ entityType: 'activity', entityId: 2, allDay: true })],
      entities,
      '2026-03-01',
      '2026-03-03',
      resolve
    );
    expect(patches).toEqual([
      { kind: 'activity', id: 2, data: { startTime: '2026-03-02T15:00:00.000Z' } },
    ]);
  });

  it('shifts transport departure and arrival, each in its own zone', () => {
    const { patches } = planBulkMove(
      [block({ entityType: 'transportation', entityId: 3 })],
      entities,
      '2026-03-01',
      '2026-03-02',
      resolve
    );
    expect(patches).toEqual([
      {
        kind: 'transportation',
        id: 3,
        data: { departureTime: '2026-03-02T22:00:00.000Z', arrivalTime: '2026-03-03T06:00:00.000Z' },
      },
    ]);
  });

  it('moves a stay once, shifting check-in and check-out together', () => {
    const { patches } = planBulkMove(
      [
        block({ entityType: 'lodging', entityId: 4, key: 'lodging-4-in' }),
        block({ entityType: 'lodging', entityId: 4, key: 'lodging-4-staying' }),
      ],
      entities,
      '2026-03-01',
      '2026-03-02',
      resolve
    );
    expect(patches).toEqual([
      {
        kind: 'lodging',
        id: 4,
        data: { checkInDate: '2026-03-02T06:00:00.000Z', checkOutDate: '2026-03-05T02:00:00.000Z' },
      },
    ]);
  });

  it('reports meals without their own date as skipped instead of moving them', () => {
    const food = block({ entityType: 'food', entityId: 9, lens: 'food' });
    const { patches, skipped } = planBulkMove(
      [food, block({ entityType: 'journal', entityId: 5, lens: 'journal' })],
      entities,
      '2026-03-01',
      '2026-03-02',
      resolve
    );
    expect(skipped).toEqual([food]);
    expect(patches).toEqual([{ kind: 'journal', id: 5, data: { entryDate: '2026-03-02' } }]);
  });

  it('shifts a dated meal by the day delta and skips a meal that has no date', () => {
    const meal = (id: number, date: string | null) => ({ id, date }) as unknown as FoodLogEntry;
    const dated = block({ entityType: 'food', entityId: 1, lens: 'food' });
    const undated = block({ entityType: 'food', entityId: 2, lens: 'food' });
    const { patches, skipped } = planBulkMove(
      [dated, undated],
      { ...entities, foodLogs: [meal(1, '2026-03-01T00:00:00.000Z'), meal(2, null)] },
      '2026-03-01',
      '2026-03-04',
      resolve
    );
    expect(patches).toEqual([{ kind: 'food', id: 1, data: { date: '2026-03-04' } }]);
    expect(skipped).toEqual([undated]);
  });
});

describe('planBulkMove custom items', () => {
  const item = {
    id: 9,
    startTime: '2026-03-01T12:30:00.000Z',
    endTime: '2026-03-01T14:00:00.000Z',
    timezone: 'Asia/Tokyo',
  } as CustomItem;

  it('shifts a custom item start and end together by whole days', () => {
    const plan = planBulkMove(
      [block({ entityType: 'custom', entityId: 9 })],
      { activities: [], transportation: [], lodging: [], customItems: [item] },
      '2026-03-01',
      '2026-03-03',
      resolve
    );
    expect(plan.patches).toEqual([
      {
        kind: 'custom',
        id: 9,
        data: { startTime: '2026-03-03T12:30:00.000Z', endTime: '2026-03-03T14:00:00.000Z' },
      },
    ]);
  });

  it('skips a custom item it has no data for', () => {
    const plan = planBulkMove(
      [block({ entityType: 'custom', entityId: 9 })],
      { activities: [], transportation: [], lodging: [] },
      '2026-03-01',
      '2026-03-03',
      resolve
    );
    expect(plan.patches).toEqual([]);
    expect(plan.skipped).toHaveLength(1);
  });
});

describe('planCheckOutMove', () => {
  // Check-in 15:00 Tokyo on 2026-03-01, check-out 11:00 Tokyo on 2026-03-04.
  const stay = {
    id: 4,
    checkInDate: '2026-03-01T06:00:00.000Z',
    checkOutDate: '2026-03-04T02:00:00.000Z',
    timezone: 'Asia/Tokyo',
  } as unknown as Lodging;

  it('extends the stay by moving only the check-out, keeping its wall-clock time', () => {
    expect(planCheckOutMove(4, [stay], '2026-03-04', '2026-03-06', resolve)).toEqual({
      ok: true,
      patch: { kind: 'lodging', id: 4, data: { checkOutDate: '2026-03-06T02:00:00.000Z' } },
    });
  });

  it('shortens the stay while the check-out stays after the check-in', () => {
    expect(planCheckOutMove(4, [stay], '2026-03-04', '2026-03-02', resolve)).toEqual({
      ok: true,
      patch: { kind: 'lodging', id: 4, data: { checkOutDate: '2026-03-02T02:00:00.000Z' } },
    });
  });

  it.each([
    ['before the check-in day', '2026-02-27'],
    ['on the check-in day, earlier than the check-in time', '2026-03-01'],
  ])('refuses a check-out %s', (_label, toDay) => {
    expect(planCheckOutMove(4, [stay], '2026-03-04', toDay, resolve)).toEqual({ ok: false, reason: 'not-after-check-in' });
  });

  it('is unavailable for an unknown stay or one without a check-out', () => {
    expect(planCheckOutMove(9, [stay], '2026-03-04', '2026-03-05', resolve)).toEqual({ ok: false, reason: 'unavailable' });
    const open = { ...stay, checkOutDate: null } as unknown as Lodging;
    expect(planCheckOutMove(4, [open], '2026-03-04', '2026-03-05', resolve)).toEqual({ ok: false, reason: 'unavailable' });
  });

  it('leaves planBulkMove moving check-in and check-out together, whatever block is dragged', () => {
    const { patches } = planBulkMove(
      [block({ entityType: 'lodging', entityId: 4, stayRole: 'check-out' })],
      { activities: [], transportation: [], lodging: [stay] },
      '2026-03-04',
      '2026-03-05',
      resolve
    );
    expect(patches).toEqual([
      {
        kind: 'lodging',
        id: 4,
        data: { checkInDate: '2026-03-02T06:00:00.000Z', checkOutDate: '2026-03-05T02:00:00.000Z' },
      },
    ]);
  });
});
