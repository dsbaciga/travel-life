import { describe, it, expect } from 'vitest';
import { findOverlappingBlocks } from '../chronicleOverlaps';
import type { ChronicleBlock } from '../dayChronicle';

function block(key: string, extra: Partial<ChronicleBlock> = {}, raw: Partial<NonNullable<ChronicleBlock['raw']>> = {}): ChronicleBlock {
  return {
    key,
    number: 1,
    entityType: 'activity',
    entityId: 1,
    lens: 'activity',
    title: key,
    subtitle: null,
    notes: null,
    time: null,
    timezone: 'UTC',
    allDay: false,
    cost: null,
    currency: null,
    rating: null,
    photoCount: 0,
    confirmationNumber: null,
    point: null,
    endPoint: null,
    legacyTab: 'activities',
    raw: { name: key, notes: null, cost: null, currency: null, start: null, ...raw },
    ...extra,
  };
}

const at = (h: number, m = 0) => `2026-10-14T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00.000Z`;

describe('findOverlappingBlocks', () => {
  it('flags two activities whose ranges overlap, naming the other', () => {
    const a = block('activity-1', { time: at(10) }, { endTime: at(12) });
    const b = block('activity-2', { time: at(11) }, { endTime: at(13) });
    const result = findOverlappingBlocks([a, b]);
    expect(result.get('activity-1')).toEqual(['activity-2']);
    expect(result.get('activity-2')).toEqual(['activity-1']);
  });

  it('does not flag back-to-back blocks', () => {
    const a = block('activity-1', { time: at(10) }, { endTime: at(11) });
    const b = block('activity-2', { time: at(11) }, { endTime: at(12) });
    expect(findOverlappingBlocks([a, b]).size).toBe(0);
  });

  it('flags a block that starts inside another range even when it has no end', () => {
    const a = block('activity-1', { time: at(10) }, { endTime: at(14) });
    const b = block('food-1', { entityType: 'food', time: at(12) });
    const result = findOverlappingBlocks([a, b]);
    expect([...result.keys()].sort()).toEqual(['activity-1', 'food-1']);
  });

  it('does not flag two blocks with no end, even at the same time', () => {
    const a = block('activity-1', { time: at(10) });
    const b = block('activity-2', { time: at(10) });
    expect(findOverlappingBlocks([a, b]).size).toBe(0);
  });

  it('uses a transport arrival as its end', () => {
    const flight = block('transportation-1', { entityType: 'transportation', time: at(9) }, { arrivalTime: at(13) });
    const lunch = block('activity-2', { time: at(12) });
    expect(findOverlappingBlocks([flight, lunch]).size).toBe(2);
  });

  it('ignores all-day blocks, stays, journal entries and untimed blocks', () => {
    const range = block('activity-1', { time: at(10) }, { endTime: at(18) });
    const allDay = block('activity-2', { allDay: true, time: null }, { endTime: at(18) });
    const stay = block('lodging-1-staying', { entityType: 'lodging', time: at(12) }, { endTime: at(15) });
    const journal = block('journal-1', { entityType: 'journal', time: at(12) });
    const untimed = block('activity-3', { time: null });
    expect(findOverlappingBlocks([range, allDay, stay, journal, untimed]).size).toBe(0);
  });

  it('handles blocks given out of order and a long block covering several', () => {
    const long = block('activity-1', { time: at(9) }, { endTime: at(17) });
    const late = block('activity-3', { time: at(15) }, { endTime: at(16) });
    const early = block('activity-2', { time: at(10) }, { endTime: at(11) });
    const result = findOverlappingBlocks([late, long, early]);
    expect(result.get('activity-1')?.sort()).toEqual(['activity-2', 'activity-3']);
    expect(result.get('activity-2')).toEqual(['activity-1']);
    expect(result.get('activity-3')).toEqual(['activity-1']);
  });

  it('treats an end at or before the start as no end', () => {
    const a = block('activity-1', { time: at(10) }, { endTime: at(9) });
    const b = block('activity-2', { time: at(10, 30) }, { endTime: at(11) });
    expect(findOverlappingBlocks([a, b]).size).toBe(0);
  });
});
