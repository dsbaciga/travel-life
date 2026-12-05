import { describe, it, expect } from 'vitest';
import {
  applyChronicleUrlState,
  blockKeyToItem,
  findItemDay,
  parseChronicleUrlState,
  parseItemParam,
  removeChronicleParams,
  resolveItemBlockKey,
  type ChronicleBlockRef,
} from '../chronicleUrlState';

const params = (query: string) => new URLSearchParams(query);

describe('parseChronicleUrlState', () => {
  it('reads every Chronicle param', () => {
    const { state, invalid } = parseChronicleUrlState(
      params('day=2026-12-05&item=lodging-12&view=places&place=7&lens=journal&phase=go')
    );
    expect(state).toEqual({
      day: '2026-12-05',
      item: { type: 'lodging', id: 12 },
      view: 'places',
      place: 7,
      section: null,
      lens: 'journal',
      phase: 'go',
    });
    expect(invalid).toEqual([]);
  });

  it('reads the Photos, Budget and Essentials views and an Essentials section', () => {
    for (const view of ['photos', 'budget', 'essentials'] as const) {
      expect(parseChronicleUrlState(params(`view=${view}`)).state.view).toBe(view);
    }
    for (const section of ['checklists', 'deadlines', 'links', 'companions', 'emergency', 'local-norms'] as const) {
      const { state, invalid } = parseChronicleUrlState(params(`view=essentials&section=${section}`));
      expect(state.section).toBe(section);
      expect(invalid).toEqual([]);
    }
  });

  it('lists an unknown section as invalid', () => {
    const { state, invalid } = parseChronicleUrlState(params('view=essentials&section=packing'));
    expect(state.section).toBeNull();
    expect(invalid).toEqual(['section']);
  });

  it('reads every lens, and lists "all" or an unknown lens as invalid', () => {
    for (const lens of ['logistics', 'activity', 'food', 'journal', 'money', 'custom'] as const) {
      expect(parseChronicleUrlState(params(`lens=${lens}`)).state.lens).toBe(lens);
    }
    for (const bad of ['all', 'meals', '']) {
      const { state, invalid } = parseChronicleUrlState(params(`lens=${bad}`));
      expect(state.lens).toBeNull();
      expect(invalid).toEqual(['lens']);
    }
  });

  it('sets and clears the lens', () => {
    const next = applyChronicleUrlState(params('day=2026-12-05'), { lens: 'food' });
    expect(next.toString()).toBe('day=2026-12-05&lens=food');
    expect(applyChronicleUrlState(next, { lens: null }).toString()).toBe('day=2026-12-05');
  });

  it('is all null for a bare URL', () => {
    const { state, invalid } = parseChronicleUrlState(params('tab=chronicle'));
    expect(state).toEqual({ day: null, item: null, view: null, place: null, section: null, lens: null, phase: null });
    expect(invalid).toEqual([]);
  });

  it('lists unusable values and drops them', () => {
    const { state, invalid } = parseChronicleUrlState(
      params('day=2026-02-30&item=hotel-3&view=map&place=abc&section=x&lens=all&phase=later')
    );
    expect(state).toEqual({ day: null, item: null, view: null, place: null, section: null, lens: null, phase: null });
    expect(invalid).toEqual(['day', 'item', 'view', 'place', 'section', 'lens', 'phase']);
  });

  it('rejects malformed items', () => {
    for (const bad of ['activity', 'activity-', 'activity-0', 'activity-1-2', 'Activity-1', 'lodging-1-check-in']) {
      expect(parseItemParam(bad)).toBeNull();
    }
    expect(parseItemParam('expense-9')).toEqual({ type: 'expense', id: 9 });
  });
});

describe('applyChronicleUrlState', () => {
  it('sets and removes Chronicle params and keeps the rest', () => {
    const next = applyChronicleUrlState(params('tab=chronicle&highlight=3&day=2026-12-05'), {
      day: null,
      item: { type: 'activity', id: 4 },
      phase: 'relive',
    });
    expect(next.get('tab')).toBe('chronicle');
    expect(next.get('highlight')).toBe('3');
    expect(next.has('day')).toBe(false);
    expect(next.get('item')).toBe('activity-4');
    expect(next.get('phase')).toBe('relive');
  });

  it('leaves a param alone when the patch does not name it', () => {
    const next = applyChronicleUrlState(params('day=2026-12-05&view=places'), { place: 3 });
    expect(next.toString()).toBe('day=2026-12-05&view=places&place=3');
  });

  it('reads the earlier view=cities as places', () => {
    const { state, invalid } = parseChronicleUrlState(params('view=cities&place=4'));
    expect(state.view).toBe('places');
    expect(invalid).toEqual([]);
  });

  it('rewrites view=cities to view=places on the next URL update', () => {
    const next = applyChronicleUrlState(params('day=2026-12-05&view=cities'), { place: 3 });
    expect(next.toString()).toBe('day=2026-12-05&view=places&place=3');
  });

  it('round-trips through parse', () => {
    const state = {
      day: '2026-12-05',
      item: { type: 'food' as const, id: 2 },
      view: 'places' as const,
      place: 9,
      section: null,
      lens: 'money' as const,
      phase: 'plan' as const,
    };
    expect(parseChronicleUrlState(applyChronicleUrlState(params(''), state)).state).toEqual(state);
    const essentials = { ...state, view: 'essentials' as const, place: null, section: 'emergency' as const };
    expect(parseChronicleUrlState(applyChronicleUrlState(params(''), essentials)).state).toEqual(essentials);
  });

  it('sets and clears the section, and keeps a photo link when the view is Photos', () => {
    const next = applyChronicleUrlState(params('view=essentials'), { section: 'links' });
    expect(next.toString()).toBe('view=essentials&section=links');
    expect(applyChronicleUrlState(next, { view: null, section: null }).toString()).toBe('');
    expect(applyChronicleUrlState(params('view=photos&photo=12'), { day: '2026-12-05' }).toString()).toBe(
      'view=photos&photo=12&day=2026-12-05'
    );
  });

  it('removes named params', () => {
    expect(removeChronicleParams(params('a=1&day=2026-12-05&item=x'), ['day', 'item']).toString()).toBe('a=1');
  });
});

describe('blockKeyToItem', () => {
  it('maps a block key to its item', () => {
    expect(blockKeyToItem('activity-5')).toEqual({ type: 'activity', id: 5 });
    expect(blockKeyToItem('lodging-12-check-out')).toEqual({ type: 'lodging', id: 12 });
    expect(blockKeyToItem('nonsense')).toBeNull();
    expect(blockKeyToItem(null)).toBeNull();
  });
});

const block = (key: string, entityType: ChronicleBlockRef['entityType'], entityId: number, stayRole?: ChronicleBlockRef['stayRole']): ChronicleBlockRef => ({
  key,
  entityType,
  entityId,
  stayRole,
});

describe('resolveItemBlockKey', () => {
  it('finds a plain item on the day', () => {
    expect(resolveItemBlockKey({ type: 'activity', id: 4 }, [block('activity-4', 'activity', 4)])).toBe('activity-4');
    expect(resolveItemBlockKey({ type: 'activity', id: 5 }, [block('activity-4', 'activity', 4)])).toBeNull();
  });

  it('picks the best block of a stay on that day', () => {
    const ref = { type: 'lodging' as const, id: 12 };
    expect(resolveItemBlockKey(ref, [block('lodging-12-staying', 'lodging', 12, 'staying')])).toBe('lodging-12-staying');
    expect(
      resolveItemBlockKey(ref, [
        block('lodging-12-check-out', 'lodging', 12, 'check-out'),
        block('lodging-12-check-in', 'lodging', 12, 'check-in'),
      ])
    ).toBe('lodging-12-check-in');
    expect(resolveItemBlockKey(ref, [block('lodging-12-check-out', 'lodging', 12, 'check-out')])).toBe('lodging-12-check-out');
  });
});

describe('findItemDay', () => {
  const days = ['2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06'];
  const byDay = new Map<string, ChronicleBlockRef[]>([
    ['2026-12-04', [block('lodging-12-check-in', 'lodging', 12, 'check-in'), block('activity-1', 'activity', 1)]],
    ['2026-12-05', [block('lodging-12-staying', 'lodging', 12, 'staying')]],
    ['2026-12-06', [block('lodging-12-check-out', 'lodging', 12, 'check-out')]],
  ]);

  it('opens a stay on its check-in day', () => {
    expect(findItemDay(days, byDay, { type: 'lodging', id: 12 })).toBe('2026-12-04');
  });

  it('falls back to the first day a stay appears on when it has no check-in block', () => {
    const noCheckIn = new Map(byDay);
    noCheckIn.set('2026-12-04', [block('activity-1', 'activity', 1)]);
    expect(findItemDay(days, noCheckIn, { type: 'lodging', id: 12 })).toBe('2026-12-05');
  });

  it('finds another item on its day, or null', () => {
    expect(findItemDay(days, byDay, { type: 'activity', id: 1 })).toBe('2026-12-04');
    expect(findItemDay(days, byDay, { type: 'activity', id: 99 })).toBeNull();
  });
});
