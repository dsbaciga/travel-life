import { describe, expect, it } from 'vitest';
import { timelineItemDayKey } from '../utils';
import type { TimelineItem } from '../types';

function item(partial: Partial<TimelineItem>): TimelineItem {
  return {
    id: 1,
    type: 'activity',
    dateTime: new Date('2026-11-12T23:30:00Z'),
    title: 'x',
    data: {} as TimelineItem['data'],
    ...partial,
  };
}

describe('timelineItemDayKey', () => {
  it('buckets an item in its own zone, even when that crosses midnight from the trip zone', () => {
    // 23:30 UTC is 08:30 on Nov 13 in Tokyo but 15:30 on Nov 12 in Los Angeles.
    const timed = item({});
    expect(timelineItemDayKey(timed, 'Asia/Tokyo')).toBe('Fri, Nov 13, 2026');
    expect(timelineItemDayKey(timed, 'America/Los_Angeles')).toBe('Thu, Nov 12, 2026');
  });

  it('keeps journal entries and in-between stay nights on their calendar day', () => {
    const noonLocal = new Date(2026, 10, 14, 12, 0, 0);
    expect(timelineItemDayKey(item({ type: 'journal', dateTime: noonLocal }), 'Pacific/Kiritimati')).toBe(
      'Sat, Nov 14, 2026'
    );
    expect(
      timelineItemDayKey(item({ type: 'lodging', isAllDay: true, dateTime: noonLocal }), 'Pacific/Pago_Pago')
    ).toBe('Sat, Nov 14, 2026');
  });
});
