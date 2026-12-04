/**
 * Command palette model tests
 *
 * - GSM-001: results group by type in display order; empty groups are dropped
 * - GSM-002: every group has an icon and a label; subtitle appends the trip
 * - GSM-003: day numbers parse from "day 3", "day3" and "Add to day 3"
 * - GSM-004: trip actions: "Add to today" always, day actions only with a day number
 */
import { describe, it, expect } from 'vitest';
import {
  groupResults,
  iconForType,
  parseDayNumber,
  resolveResultUrl,
  resultSubtitle,
  tripActionSpecs,
  RESULT_GROUP_DEFS,
} from '../globalSearchModel';
import type { SearchResult } from '../../services/search.service';

const result = (type: SearchResult['type'], id: number, extra: Partial<SearchResult> = {}): SearchResult => ({
  id,
  type,
  title: `${type} ${id}`,
  url: `/x/${id}`,
  ...extra,
});

describe('groupResults', () => {
  it('GSM-001: orders by type, keeps API order within a type, drops empty groups', () => {
    const groups = groupResults([
      result('photo', 1),
      result('lodging', 2),
      result('trip', 3),
      result('lodging', 4),
      result('expense', 5),
    ]);
    expect(groups.map((g) => g.type)).toEqual(['trip', 'lodging', 'expense', 'photo']);
    expect(groups[1].results.map((r) => r.id)).toEqual([2, 4]);
  });

  it('GSM-001: returns nothing for no results', () => {
    expect(groupResults([])).toEqual([]);
  });
});

describe('result presentation', () => {
  it('GSM-002: every result type has a label and an icon', () => {
    const types = RESULT_GROUP_DEFS.map((d) => d.type);
    expect(new Set(types).size).toBe(11);
    for (const def of RESULT_GROUP_DEFS) {
      expect(def.label).toBeTruthy();
      expect(iconForType(def.type)).toBe(def.icon);
    }
  });

  it('GSM-002: the subtitle is its detail then the trip title', () => {
    expect(resultSubtitle(result('lodging', 1, { subtitle: 'Mar 2, 2026 · Tokyo', tripTitle: 'Japan' }))).toBe(
      'Mar 2, 2026 · Tokyo · Japan'
    );
    expect(resultSubtitle(result('lodging', 1, { tripTitle: 'Japan' }))).toBe('Japan');
    expect(resultSubtitle(result('trip', 1))).toBe('');
  });
});

describe('parseDayNumber', () => {
  it.each([
    ['day 3', 3],
    ['Day3', 3],
    ['add to day 12', 12],
    ['go to Day 2', 2],
  ])('GSM-003: %s -> %s', (input, expected) => {
    expect(parseDayNumber(input)).toBe(expected);
  });

  it.each(['today', 'day', 'day 0', 'birthday 5', ''])('GSM-003: %j is not a day', (input) => {
    expect(parseDayNumber(input)).toBeNull();
  });
});

describe('tripActionSpecs', () => {
  it('GSM-004: offers "Add to today" on an empty query', () => {
    const specs = tripActionSpecs(7, '');
    expect(specs.map((s) => s.label)).toEqual(['Add to today']);
    expect(specs[0].command).toEqual({ kind: 'compose', tripId: 7, day: 'today' });
  });

  it('GSM-004: filters "Add to today" by the query', () => {
    expect(tripActionSpecs(7, 'add').map((s) => s.label)).toEqual(['Add to today']);
    expect(tripActionSpecs(7, 'lisbon')).toEqual([]);
  });

  it('GSM-004: a day number adds "Add to day N" and "Go to day N"', () => {
    const specs = tripActionSpecs(7, 'day 3');
    expect(specs.map((s) => s.label)).toEqual(['Add to day 3', 'Go to day 3']);
    expect(specs[0].command).toEqual({ kind: 'compose', tripId: 7, day: 3 });
    expect(specs[1].command).toEqual({ kind: 'goto-day', tripId: 7, day: 3 });
  });
});

describe('resolveResultUrl', () => {
  const base = { id: 7, title: 'x', url: '/server/url' } as const;

  it('rebuilds item, place and photo links for the layout', () => {
    expect(resolveResultUrl({ ...base, type: 'food', tripId: 3 }, 'chronicle')).toBe('/trips/3?item=food-7');
    expect(resolveResultUrl({ ...base, type: 'food', tripId: 3 }, 'tabs')).toBe('/trips/3?tab=food-log&edit=7');
    expect(resolveResultUrl({ ...base, type: 'location', tripId: 3 }, 'chronicle')).toBe(
      '/trips/3?view=cities&place=7'
    );
    expect(resolveResultUrl({ ...base, type: 'location', tripId: 3 }, 'sidebar')).toBe(
      '/trips/3?tab=cities&highlight=7'
    );
    expect(resolveResultUrl({ ...base, type: 'photo', tripId: 3 }, 'chronicle')).toBe(
      '/trips/3?tab=photos&photo=7'
    );
  });

  it('keeps the server url for trips and trip series', () => {
    expect(resolveResultUrl({ ...base, type: 'trip' }, 'chronicle')).toBe('/server/url');
    expect(resolveResultUrl({ ...base, type: 'trip-series' }, 'chronicle')).toBe('/server/url');
  });
});
