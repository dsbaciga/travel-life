import { describe, it, expect } from 'vitest';
import { isLegacyTabAlias, isTabId, toTabId } from '../tripDetailTabs';
import { resolveLegacyOverride } from '../../../utils/chronicleDeepLinks';

describe('trip tab ids', () => {
  it('knows the Cities tab', () => {
    expect(isTabId('cities')).toBe(true);
    expect(toTabId('cities')).toBe('cities');
  });

  it('opens Cities for an old ?tab=locations link', () => {
    expect(isTabId('locations')).toBe(false);
    expect(isLegacyTabAlias('locations')).toBe(true);
    expect(toTabId('locations')).toBe('cities');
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
});
