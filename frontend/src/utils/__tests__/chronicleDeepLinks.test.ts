import { describe, it, expect } from 'vitest';
import {
  buildLegacyParams,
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
});
