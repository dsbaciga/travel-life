import { describe, it, expect } from 'vitest';
import {
  computeDayGaps,
  gapTravelPair,
  gapTravelKey,
  summarizeGap,
  formatMinutes,
  type DayGap,
  type TravelEstimate,
} from '../dayGaps';
import { findOverlappingBlocks } from '../chronicleOverlaps';
import type { ChronicleBlock } from '../dayChronicle';

const A = { latitude: 48.8566, longitude: 2.3522 };
const B = { latitude: 48.8738, longitude: 2.295 };

function block(
  key: string,
  extra: Partial<ChronicleBlock> = {},
  raw: Partial<NonNullable<ChronicleBlock['raw']>> = {}
): ChronicleBlock {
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
    raw: { name: key, notes: null, cost: null, currency: null, start: null, ...raw },
    ...extra,
  };
}
const at = (h: number, m = 0) => `2026-10-14T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00.000Z`;

function gap(extra: Partial<DayGap> = {}): DayGap {
  return {
    afterKey: 'a',
    beforeKey: 'b',
    startIso: at(15),
    endIso: at(15, 45),
    freeMinutes: 45,
    near: A,
    endKnown: true,
    from: A,
    to: B,
    ...extra,
  };
}
const drive = (minutes: number, source: TravelEstimate['source'] = 'route'): TravelEstimate => ({
  mode: 'drive',
  distanceKm: 5,
  durationMinutes: minutes,
  source,
});

describe('computeDayGaps', () => {
  it('pairs consecutive timed items with end, next start, free minutes and coordinates', () => {
    const a = block('a', { time: at(13), point: A }, { endTime: at(15) });
    const b = block('b', { time: at(15, 45), point: B }, { endTime: at(17) });
    const [g] = computeDayGaps([b, a]);
    expect(g).toMatchObject({
      afterKey: 'a',
      beforeKey: 'b',
      startIso: at(15),
      endIso: at(15, 45),
      freeMinutes: 45,
      endKnown: true,
      from: A,
      to: B,
      near: A,
    });
  });

  it('keeps back-to-back items: zero free minutes across town is the case to catch', () => {
    const a = block('a', { time: at(13), point: A }, { endTime: at(15) });
    const b = block('b', { time: at(15), point: B });
    expect(computeDayGaps([a, b])[0].freeMinutes).toBe(0);
  });

  it('starts a transport leg at its destination', () => {
    const train = block(
      't',
      { entityType: 'transportation', time: at(9), point: A, endPoint: B },
      { arrivalTime: at(11) }
    );
    const museum = block('m', { time: at(12), point: B });
    expect(computeDayGaps([train, museum])[0]).toMatchObject({ from: B, to: B, freeMinutes: 60 });
  });

  it('never invents an end: with none, the gap runs from the start and is flagged', () => {
    const a = block('a', { time: at(13), point: A });
    const b = block('b', { time: at(15), point: B });
    expect(computeDayGaps([a, b])[0]).toMatchObject({ endKnown: false, startIso: at(13), freeMinutes: 120 });
  });

  it('skips pairs the overlap chip already warns about, and items still running', () => {
    const a = block('a', { time: at(10), point: A }, { endTime: at(14) });
    const b = block('b', { time: at(11), point: A }, { endTime: at(12) });
    const c = block('c', { time: at(13), point: B });
    expect(findOverlappingBlocks([a, b, c]).has('a')).toBe(true);
    // a runs until 14:00, so neither a-b (overlap) nor b-c (a still running) is a gap.
    expect(computeDayGaps([a, b, c])).toEqual([]);
  });

  it('starts the gap at the latest end: a short item nested in a longer one is not free time', () => {
    const park = block('park', { time: at(9), point: A }, { endTime: at(17) });
    const lunch = block('lunch', { time: at(10), point: B }, { endTime: at(11) });
    const dinner = block('dinner', { time: at(18), point: B });
    const gaps = computeDayGaps([park, lunch, dinner]);
    expect(gaps).toHaveLength(1);
    expect(gaps[0]).toMatchObject({
      afterKey: 'park',
      beforeKey: 'dinner',
      startIso: at(17),
      freeMinutes: 60,
      endKnown: true,
      from: A,
      near: A,
    });
  });

  it('keeps an unknown-end item after the latest end as the gap start', () => {
    const park = block('park', { time: at(9), point: A }, { endTime: at(12) });
    const walk = block('walk', { time: at(13), point: B });
    const dinner = block('dinner', { time: at(18), point: B });
    const gaps = computeDayGaps([park, walk, dinner]);
    expect(gaps[1]).toMatchObject({ afterKey: 'walk', startIso: at(13), endKnown: false });
  });

  it('skips items that share a start with no end', () => {
    expect(computeDayGaps([block('a', { time: at(13) }), block('b', { time: at(13) })])).toEqual([]);
  });

  it('ignores untimed, all-day, stay and journal blocks', () => {
    const a = block('a', { time: at(10), point: A }, { endTime: at(11) });
    const stay = block('s', { entityType: 'lodging', time: at(12), point: A });
    const allDay = block('d', { time: at(12), allDay: true });
    const none = block('n');
    const c = block('c', { time: at(13), point: B });
    const gaps = computeDayGaps([a, stay, allDay, none, c]);
    expect(gaps).toHaveLength(1);
    expect([gaps[0].afterKey, gaps[0].beforeKey]).toEqual(['a', 'c']);
  });
});

describe('gapTravelPair', () => {
  it('is null with missing coordinates, at the same place, or for a long open gap', () => {
    expect(gapTravelPair(gap({ from: null }))).toBeNull();
    expect(gapTravelPair(gap({ to: null }))).toBeNull();
    expect(gapTravelPair(gap({ to: { ...A, latitude: A.latitude + 0.0001 } }))).toBeNull();
    expect(gapTravelPair(gap({ freeMinutes: 600 }))).toBeNull();
    expect(gapTravelPair(gap())).toEqual({ from: A, to: B });
  });

  it('keys on rounded coordinates', () => {
    const near = { latitude: A.latitude + 0.00001, longitude: A.longitude };
    expect(gapTravelKey({ from: A, to: B })).toBe(gapTravelKey({ from: near, to: B }));
  });
});

describe('summarizeGap', () => {
  it('is quiet when there is plenty of spare time', () => {
    expect(summarizeGap(gap({ freeMinutes: 60 }), drive(22))).toEqual({
      tone: 'quiet',
      text: '22 min drive · 38 min spare',
      mode: 'drive',
    });
  });

  it('warns when spare time is under the health check threshold, with words as well as colour', () => {
    const s = summarizeGap(gap({ freeMinutes: 30 }), drive(22))!;
    expect(s.tone).toBe('tight');
    expect(s.text).toBe('Tight: 22 min drive · 8 min spare');
  });

  it('is an error when there is not enough time', () => {
    const s = summarizeGap(gap({ freeMinutes: 10 }), drive(35))!;
    expect(s.tone).toBe('impossible');
    expect(s.text).toBe('Not enough time: 35 min drive, 10 min free');
  });

  it('treats exactly zero spare as tight, not an error', () => {
    expect(summarizeGap(gap({ freeMinutes: 22 }), drive(22))!.tone).toBe('tight');
  });

  it('says "about" for a straight-line estimate', () => {
    expect(summarizeGap(gap({ freeMinutes: 90 }), drive(22, 'estimate'))!.text).toBe(
      'About 22 min drive · 1 h 8 min spare'
    );
    expect(summarizeGap(gap({ freeMinutes: 10 }), drive(35, 'estimate'))!.text).toBe(
      'Not enough time: about 35 min drive, 10 min free'
    );
  });

  it('shows walking', () => {
    const walk: TravelEstimate = { mode: 'walk', distanceKm: 1, durationMinutes: 12, source: 'route' };
    expect(summarizeGap(gap({ freeMinutes: 60 }), walk)!.text).toBe('12 min walk · 48 min spare');
  });

  it('shows free time for a long gap', () => {
    expect(summarizeGap(gap({ freeMinutes: 180 }), drive(22))!.text).toBe('22 min drive · 3 h free');
    expect(summarizeGap(gap({ freeMinutes: 120 }), null)).toEqual({ tone: 'quiet', text: '2 h free', mode: null });
  });

  it('shows free time from 45 minutes when there is no travel to mention', () => {
    expect(summarizeGap(gap({ freeMinutes: 45 }), null)).toEqual({ tone: 'quiet', text: '45 min free', mode: null });
    expect(summarizeGap(gap({ freeMinutes: 45, endKnown: false }), null)).toBeNull();
  });

  it('says nothing for a short gap with no travel time (offline, same place, no coordinates)', () => {
    expect(summarizeGap(gap({ freeMinutes: 44 }), null)).toBeNull();
    expect(summarizeGap(gap({ freeMinutes: 10 }), undefined)).toBeNull();
  });

  it('with no known end, never claims "not enough time" from a guess', () => {
    // 60 minutes from the start, 35 to travel: the end is unknown, so just show the travel.
    const s = summarizeGap(gap({ endKnown: false, freeMinutes: 60 }), drive(35))!;
    expect(s).toEqual({ tone: 'quiet', text: '35 min drive', mode: 'drive' });
    // But when even start-to-start is too short, no end time could make it work.
    expect(summarizeGap(gap({ endKnown: false, freeMinutes: 20 }), drive(35))!.tone).toBe('impossible');
    // And an unknown end is never called "free".
    expect(summarizeGap(gap({ endKnown: false, freeMinutes: 300 }), null)).toBeNull();
  });
});

describe('formatMinutes', () => {
  it('formats minutes and hours', () => {
    expect(formatMinutes(45)).toBe('45 min');
    expect(formatMinutes(120)).toBe('2 h');
    expect(formatMinutes(95)).toBe('1 h 35 min');
  });
});
