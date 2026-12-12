import { describe, expect, it } from 'vitest';
import { buildDayRailSummaries } from '../chronicleDaySummary';
import { buildRippleShiftPlan, isRippleAnchor } from '../chronicleRippleShift';
import type { ChronicleBlock } from '../dayChronicle';

function makeBlock(overrides: Partial<ChronicleBlock> & { key: string }): ChronicleBlock {
  return {
    number: 1,
    entityType: 'activity',
    entityId: 1,
    lens: 'activity',
    title: 'Stop',
    subtitle: null,
    notes: null,
    time: '2026-10-14T09:00:00Z',
    timezone: 'UTC',
    allDay: false,
    cost: null,
    currency: null,
    rating: null,
    photoCount: 0,
    confirmationNumber: null,
    point: null,
    endPoint: null,
    ...overrides,
  };
}

describe('buildDayRailSummaries', () => {
  it('picks the primary city, pacing tier, weather icon, and warning dot', () => {
    const d1Blocks = [
      makeBlock({ key: 'a1', place: { id: 1, name: 'Senso-ji', city: 'Tokyo' } }),
      makeBlock({ key: 'a2', place: { id: 2, name: 'Shibuya', city: 'Tokyo' } }),
      makeBlock({ key: 'a3', place: { id: 3, name: 'Yokohama', city: 'Yokohama' } }),
    ];
    const summaries = buildDayRailSummaries({
      days: ['2026-10-14', '2026-10-15'],
      blocksByDay: new Map([
        ['2026-10-14', d1Blocks],
        ['2026-10-15', []],
      ]),
      overlapsByDay: new Map([
        ['2026-10-14', new Map([['a1', ['a2']]])],
      ]),
      weatherByDay: {
        '2026-10-14': {
          date: '2026-10-14',
          high: 72,
          low: 60,
          conditions: 'Sunny',
          icon: 'weatherClear',
          precipitation: 0,
          humidity: 50,
          windSpeed: 5,
          locationName: 'Tokyo',
          sunrise: null,
          sunset: null,
        },
      },
    });

    const s1 = summaries.get('2026-10-14')!;
    expect(s1.primaryCity).toBe('Tokyo');
    expect(s1.weatherIcon).toBe('weatherClear');
    expect(s1.pacingLevel).toBe('balanced');
    expect(s1.hasWarning).toBe(true);

    const s2 = summaries.get('2026-10-15')!;
    expect(s2.primaryCity).toBeNull();
    expect(s2.pacingLevel).toBe('empty');
    expect(s2.hasWarning).toBe(false);
  });
});

describe('buildRippleShiftPlan', () => {
  it('only treats transportation and lodging as ripple anchors', () => {
    expect(isRippleAnchor(makeBlock({ key: 't1', entityType: 'transportation' }))).toBe(true);
    expect(isRippleAnchor(makeBlock({ key: 'l1', entityType: 'lodging' }))).toBe(true);
    expect(isRippleAnchor(makeBlock({ key: 'a1', entityType: 'activity' }))).toBe(false);
  });

  it('builds patches for downstream days when an anchor flight shifts by +1 day', () => {
    const flight = makeBlock({ key: 't1', entityType: 'transportation', entityId: 10 });
    const actDay2 = makeBlock({ key: 'a2', entityType: 'activity', entityId: 20 });
    const plan = buildRippleShiftPlan({
      movedBlock: flight,
      fromDay: '2026-10-14',
      toDay: '2026-10-15',
      days: ['2026-10-14', '2026-10-15'],
      blocksByDay: new Map([
        ['2026-10-14', [flight]],
        ['2026-10-15', [actDay2]],
      ]),
      entities: {
        activities: [
          {
            id: 20,
            tripId: 1,
            parentId: null,
            locationId: null,
            name: 'Museum',
            description: null,
            category: null,
            allDay: false,
            startTime: '2026-10-15T10:00:00.000Z',
            endTime: '2026-10-15T12:00:00.000Z',
            timezone: 'UTC',
            cost: null,
            currency: null,
            bookingUrl: null,
            bookingReference: null,
            notes: null,
            dietaryTags: null,
            manualOrder: null,
            createdAt: '',
            updatedAt: '',
          },
        ],
        transportation: [],
        lodging: [],
      },
      resolveEntityTz: () => 'UTC',
    });

    expect(plan).not.toBeNull();
    expect(plan!.deltaDays).toBe(1);
    expect(plan!.itemCount).toBe(1);
    expect(plan!.patches[0]).toMatchObject({
      kind: 'activity',
      id: 20,
      data: {
        startTime: '2026-10-16T10:00:00.000Z',
        endTime: '2026-10-16T12:00:00.000Z',
      },
    });
  });
});
