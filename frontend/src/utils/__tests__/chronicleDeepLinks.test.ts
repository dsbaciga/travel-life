import { describe, it, expect } from 'vitest';
import {
  buildLegacyParams,
  buildTabParams,
  clearLegacyParams,
  resolveLegacyOverride,
} from '../chronicleDeepLinks';

describe('resolveLegacyOverride', () => {
  it('shows the legacy tabs for ?tab= while the stored layout is chronicle', () => {
    const result = resolveLegacyOverride('chronicle', new URLSearchParams('tab=photos'));
    expect(result).toEqual({ isOverride: true, effectiveLayout: 'tabs' });
  });

  it('also covers ?tab= with ?edit=', () => {
    const result = resolveLegacyOverride('chronicle', new URLSearchParams('tab=activities&edit=12'));
    expect(result.isOverride).toBe(true);
  });

  it('stays on the chronicle without a tab, or with an unknown one', () => {
    expect(resolveLegacyOverride('chronicle', new URLSearchParams('')).effectiveLayout).toBe('chronicle');
    expect(resolveLegacyOverride('chronicle', new URLSearchParams('tab=nope')).isOverride).toBe(false);
  });

  it.each(['itinerary', 'daily'])(
    'opens the Chronicle itself, with no full-editor override, for an old ?tab=%s link',
    (tab) => {
      expect(resolveLegacyOverride('chronicle', new URLSearchParams(`tab=${tab}`))).toEqual({
        isOverride: false,
        effectiveLayout: 'chronicle',
      });
    }
  );

  it.each(['itinerary', 'daily'])('keeps ?tab=%s on the tab views for tabs and sidebar users', (tab) => {
    expect(resolveLegacyOverride('tabs', new URLSearchParams(`tab=${tab}`)).effectiveLayout).toBe('tabs');
    expect(resolveLegacyOverride('sidebar', new URLSearchParams(`tab=${tab}`)).effectiveLayout).toBe('sidebar');
  });

  it('leaves tabs and sidebar users alone', () => {
    expect(resolveLegacyOverride('sidebar', new URLSearchParams('tab=photos'))).toEqual({
      isOverride: false,
      effectiveLayout: 'sidebar',
    });
    expect(resolveLegacyOverride('tabs', new URLSearchParams('tab=photos')).effectiveLayout).toBe('tabs');
  });
});

describe('legacy params', () => {
  it('builds and clears tab/edit without touching other params', () => {
    const current = new URLSearchParams('foo=1&edit=3');
    const built = buildLegacyParams(current, 'budget');
    expect(built.get('tab')).toBe('budget');
    expect(built.has('edit')).toBe(false);
    expect(built.get('foo')).toBe('1');
    expect(buildLegacyParams(current, 'activities', 7).get('edit')).toBe('7');

    const cleared = clearLegacyParams(new URLSearchParams('tab=budget&edit=7&foo=1'));
    expect(cleared.toString()).toBe('foo=1');
  });

  it('keeps the Chronicle state params through a round trip to the full form', () => {
    const start = new URLSearchParams('day=2027-03-02&item=activity-9&view=places&place=4&phase=go');
    const out = buildLegacyParams(start, 'activities', 9);
    expect(out.get('tab')).toBe('activities');
    expect(out.get('day')).toBe('2027-03-02');
    const back = clearLegacyParams(out);
    expect(back.toString()).toBe(start.toString());
  });

  it('drops leftover highlight, action and photo params when returning', () => {
    const back = clearLegacyParams(
      new URLSearchParams('tab=budget&highlight=expense-3&action=add&photo=5&day=2027-03-02')
    );
    expect(back.toString()).toBe('day=2027-03-02');
  });
});

describe('buildTabParams', () => {
  it('replaces the query with the tab but keeps Chronicle state params', () => {
    const out = buildTabParams(
      new URLSearchParams('tab=photos&edit=3&highlight=x&day=2027-03-02&item=stay-1&view=places&place=8&phase=plan'),
      'budget'
    );
    expect(out.get('tab')).toBe('budget');
    expect(out.get('day')).toBe('2027-03-02');
    expect(out.get('item')).toBe('stay-1');
    expect(out.get('view')).toBe('places');
    expect(out.get('place')).toBe('8');
    expect(out.get('phase')).toBe('plan');
    expect(out.has('edit')).toBe(false);
    expect(out.has('highlight')).toBe(false);
  });
});

describe('the day param across Chronicle, Timeline and back', () => {
  it('keeps the same day through Chronicle -> Timeline -> Chronicle', () => {
    const chronicle = new URLSearchParams('day=2027-03-15&item=activity-4');
    const timeline = buildTabParams(chronicle, 'timeline');
    expect(timeline.get('tab')).toBe('timeline');
    expect(timeline.get('day')).toBe('2027-03-15');

    const back = clearLegacyParams(timeline);
    expect(back.get('tab')).toBeNull();
    expect(back.get('day')).toBe('2027-03-15');
    expect(back.get('item')).toBe('activity-4');
  });

  it('a Tabs/Sidebar day link keeps its day when the visitor returns to the Chronicle', () => {
    const link = new URLSearchParams('tab=timeline&day=2027-03-16');
    expect(resolveLegacyOverride('chronicle', link).isOverride).toBe(true);
    expect(resolveLegacyOverride('tabs', link).effectiveLayout).toBe('tabs');
    expect(clearLegacyParams(link).toString()).toBe('day=2027-03-16');
  });

  it('opening another tab from the Timeline keeps the day too', () => {
    const next = buildTabParams(new URLSearchParams('tab=timeline&day=2027-03-16'), 'photos');
    expect(next.get('tab')).toBe('photos');
    expect(next.get('day')).toBe('2027-03-16');
  });
});
