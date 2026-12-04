import { describe, it, expect } from 'vitest';
import { renderHook } from '@testing-library/react';
import { isLegacyTabAlias, isRetiredTabAlias, isTabId, toTabId, useTripTabGroups } from '../tripDetailTabs';
import { resolveLegacyOverride } from '../../../utils/chronicleDeepLinks';

describe('trip tab ids', () => {
  it('knows the Places tab', () => {
    expect(isTabId('places')).toBe(true);
    expect(toTabId('places')).toBe('places');
  });

  it.each(['locations', 'cities'])('opens Places for an old ?tab=%s link', (id) => {
    expect(isTabId(id)).toBe(false);
    expect(isLegacyTabAlias(id)).toBe(true);
    expect(isRetiredTabAlias(id)).toBe(false);
    expect(toTabId(id)).toBe('places');
  });

  it.each(['itinerary', 'daily'])('opens Timeline for an old ?tab=%s link, and the tab is gone', (id) => {
    expect(isTabId(id)).toBe(false);
    expect(isLegacyTabAlias(id)).toBe(true);
    expect(isRetiredTabAlias(id)).toBe(true);
    expect(toTabId(id)).toBe('timeline');
  });

  it('does not treat the Locations alias as a retired tab', () => {
    expect(isRetiredTabAlias('locations')).toBe(false);
  });

  it('offers neither Day plan nor Day by day in the tab groups', () => {
    const counts = {
      activitiesCount: 0,
      transportationCount: 0,
      lodgingCount: 0,
      savedLinksCount: 0,
      customItemsCount: 0,
      unscheduledCount: 0,
      totalPhotosCount: 0,
      journalCount: 0,
      companionsCount: 0,
    };
    const { result } = renderHook(() => useTripTabGroups(counts));
    const ids = result.current.flatMap((group) => [group.id, ...(group.subTabs?.map((tab) => tab.id) ?? [])]);
    expect(ids).toContain('timeline');
    expect(ids).not.toContain('itinerary');
    expect(ids).not.toContain('daily');
  });

  it('ignores values that are no tab', () => {
    expect(toTabId('nope')).toBeNull();
    expect(toTabId(null)).toBeNull();
    expect(toTabId(undefined)).toBeNull();
    expect(isLegacyTabAlias('photos')).toBe(false);
  });

  it('shows the tab views, not the Chronicle, for an old ?tab=locations link', () => {
    const result = resolveLegacyOverride('chronicle', new URLSearchParams('tab=locations&highlight=7'));
    expect(result).toEqual({ isOverride: true, effectiveLayout: 'tabs' });
  });

  it.each(['itinerary', 'daily'])('opens the Chronicle, not the tab views, for an old ?tab=%s link', (id) => {
    expect(resolveLegacyOverride('chronicle', new URLSearchParams(`tab=${id}`))).toEqual({
      isOverride: false,
      effectiveLayout: 'chronicle',
    });
    expect(resolveLegacyOverride('tabs', new URLSearchParams(`tab=${id}`)).effectiveLayout).toBe('tabs');
  });
});
