/**
 * Legacy tab redirect tests
 *
 * Test cases:
 * - LTR-001: A link with no `tab` (and no #locations hash) is not redirected
 * - LTR-002: Every id in the old tab list maps to its Chronicle equivalent
 * - LTR-003: `edit` becomes an open item, or a place or expense, where the tab has one
 * - LTR-004: tab, edit and highlight are always dropped; the one-shot actions survive only on their view
 * - LTR-005: Chronicle params are kept, and the ones that belong to another view are dropped
 * - LTR-006: Unknown tabs and the #locations hash
 * - LTR-007: The result is the Chronicle's own state, with nothing left to redirect
 */
import { describe, it, expect } from 'vitest';
import { legacyTabRedirect } from '../legacyTabRedirect';
import { parseChronicleUrlState } from '../chronicleUrlState';

/** The redirect as an object, so the order the params end up in does not matter. */
const redirect = (query: string, hash = '') => {
  const result = legacyTabRedirect(new URLSearchParams(query), hash);
  return result === null ? null : Object.fromEntries(result);
};
/** The same shape for an expected query string. */
const q = (query: string) => Object.fromEntries(new URLSearchParams(query));

const OLD_TAB_IDS = [
  'dashboard', 'timeline', 'trip-map', 'route-planner', 'places', 'photos', 'photo-map', 'photo-timeline',
  'journal', 'activities', 'transportation', 'lodging', 'budget', 'food-log', 'deadlines', 'links', 'custom',
  'unscheduled', 'companions', 'emergency', 'local-norms', 'locations', 'cities', 'itinerary', 'daily',
];

describe('legacyTabRedirect', () => {
  it('LTR-001: leaves a link with no tab alone', () => {
    expect(redirect('')).toBeNull();
    expect(redirect('day=2027-03-14&item=activity-4')).toBeNull();
    expect(redirect('view=places', '#something')).toBeNull();
  });

  it.each(['dashboard', 'timeline', 'itinerary', 'daily', 'trip-map', 'route-planner', 'unscheduled'])(
    'LTR-002: %s opens Days',
    (tab) => {
      expect(redirect(`tab=${tab}`)).toEqual(q(''));
    }
  );

  it.each(['places', 'locations', 'cities'])('LTR-002: %s opens the Places view', (tab) => {
    expect(redirect(`tab=${tab}`)).toEqual(q('view=places'));
  });

  it.each(['photos', 'photo-map', 'photo-timeline'])('LTR-002: %s opens the Photos view', (tab) => {
    expect(redirect(`tab=${tab}`)).toEqual(q('view=photos'));
  });

  it('LTR-002: budget opens the Budget view', () => {
    expect(redirect('tab=budget')).toEqual(q('view=budget'));
  });

  it.each([
    ['activities', 'activity'],
    ['transportation', 'logistics'],
    ['lodging', 'logistics'],
    ['custom', 'custom'],
    ['journal', 'journal'],
    ['food-log', 'food'],
  ])('LTR-002: %s opens the %s lens', (tab, lens) => {
    expect(redirect(`tab=${tab}`)).toEqual(q(`lens=${lens}`));
  });

  it.each(['deadlines', 'links', 'companions', 'emergency', 'local-norms'])(
    'LTR-002: %s opens that Essentials section',
    (tab) => {
      expect(redirect(`tab=${tab}`)).toEqual(q(`view=essentials&section=${tab}`));
    }
  );

  it('LTR-002: covers every tab id the old tab UI had', () => {
    for (const tab of OLD_TAB_IDS) {
      expect(legacyTabRedirect(new URLSearchParams({ tab }))).not.toBeNull();
      expect(legacyTabRedirect(new URLSearchParams({ tab }))?.has('tab')).toBe(false);
    }
  });

  it('LTR-003: an edit id opens that item', () => {
    expect(redirect('tab=activities&edit=12')).toEqual(q('item=activity-12'));
    expect(redirect('tab=transportation&edit=3')).toEqual(q('item=transportation-3'));
    expect(redirect('tab=lodging&edit=4')).toEqual(q('item=lodging-4'));
    expect(redirect('tab=custom&edit=5')).toEqual(q('item=custom-5'));
    expect(redirect('tab=journal&edit=6')).toEqual(q('item=journal-6'));
    expect(redirect('tab=food-log&edit=7')).toEqual(q('item=food-7'));
    expect(redirect('tab=budget&edit=8')).toEqual(q('item=expense-8'));
  });

  it('LTR-003: an edit id that is not an id falls back to the lens or view', () => {
    expect(redirect('tab=activities&edit=abc')).toEqual(q('lens=activity'));
    expect(redirect('tab=activities&edit=0')).toEqual(q('lens=activity'));
    expect(redirect('tab=budget&edit=')).toEqual(q('view=budget'));
  });

  it('LTR-003: highlight or edit becomes the highlighted place', () => {
    expect(redirect('tab=places&highlight=9')).toEqual(q('view=places&place=9'));
    expect(redirect('tab=cities&edit=9')).toEqual(q('view=places&place=9'));
    expect(redirect('tab=places&highlight=x')).toEqual(q('view=places'));
  });

  it('LTR-003: photo and album ids stay on the Photos view', () => {
    expect(redirect('tab=photos&photo=31')).toEqual(q('view=photos&photo=31'));
    expect(redirect('tab=photo-map&photo=31&album=2')).toEqual(q('view=photos&photo=31&album=2'));
  });

  it('LTR-004: always drops tab, edit and highlight', () => {
    for (const tab of ['dashboard', 'places', 'photos', 'budget', 'activities', 'deadlines', 'nope']) {
      const result = legacyTabRedirect(new URLSearchParams({ tab, edit: '3', highlight: '4' }));
      expect(result?.has('tab')).toBe(false);
      expect(result?.has('edit')).toBe(false);
      expect(result?.has('highlight')).toBe(false);
    }
  });

  it('LTR-004: keeps action=new only on Places and action=upload only on Photos', () => {
    expect(redirect('tab=places&action=new')).toEqual(q('view=places&action=new'));
    expect(redirect('tab=photos&action=upload')).toEqual(q('view=photos&action=upload'));
    expect(redirect('tab=places&action=upload')).toEqual(q('view=places'));
    expect(redirect('tab=photos&action=new')).toEqual(q('view=photos'));
    expect(redirect('tab=journal&action=new')).toEqual(q('lens=journal'));
    expect(redirect('tab=companions&action=add')).toEqual(q('view=essentials&section=companions'));
  });

  it('LTR-005: keeps day, phase and an open item', () => {
    expect(redirect('tab=timeline&day=2027-03-14&phase=go')).toEqual(q('day=2027-03-14&phase=go'));
    expect(redirect('tab=dashboard&item=lodging-2')).toEqual(q('item=lodging-2'));
    expect(redirect('tab=activities&day=2027-03-14')).toEqual(q('day=2027-03-14&lens=activity'));
  });

  it('LTR-005: drops params that belong to a view the link does not open', () => {
    expect(redirect('tab=timeline&view=places&place=4')).toEqual(q(''));
    expect(redirect('tab=photos&view=essentials&section=links&place=2')).toEqual(q('view=photos'));
    expect(redirect('tab=places&photo=3&section=links')).toEqual(q('view=places'));
    expect(redirect('tab=links&lens=food')).toEqual(q('view=essentials&section=links'));
    expect(redirect('tab=budget&edit=2&view=photos&photo=1')).toEqual(q('item=expense-2'));
  });

  it('LTR-006: an unknown tab is only dropped', () => {
    expect(redirect('tab=nope&day=2027-03-14')).toEqual(q('day=2027-03-14'));
    expect(redirect('tab=constructor')).toEqual(q(''));
  });

  it('LTR-006: the #locations hash opens Places, with or without a tab', () => {
    expect(redirect('', '#locations')).toEqual(q('view=places'));
    expect(redirect('highlight=5', '#locations')).toEqual(q('view=places&place=5'));
    expect(redirect('tab=photos', '#locations')).toEqual(q('view=photos'));
  });

  it('LTR-007: the result is valid Chronicle state and is not redirected again', () => {
    for (const query of [
      'tab=places&highlight=9&action=new',
      'tab=budget&edit=2',
      'tab=food-log',
      'tab=emergency&day=2027-03-14',
    ]) {
      const result = legacyTabRedirect(new URLSearchParams(query));
      expect(result).not.toBeNull();
      expect(parseChronicleUrlState(result!).invalid).toEqual([]);
      expect(legacyTabRedirect(result!)).toBeNull();
    }
  });

  it('does not change the params it is given', () => {
    const params = new URLSearchParams('tab=places&highlight=9');
    legacyTabRedirect(params);
    expect(params.toString()).toBe('tab=places&highlight=9');
  });
});
