/**
 * QueryClient Setup Tests
 *
 * Test cases:
 * - QCS-001: PERSISTABLE_QUERY_KEYS includes all core and offline-critical query keys
 * - QCS-002: shouldPersistQuery accepts persistable keys and prefix-hyphenated variants
 * - QCS-003: shouldPersistQuery rejects non-persistable, empty, and non-string keys
 * - QCS-004: dehydrateQueryFilter only persists successful queries with persistable keys
 */

import { describe, it, expect } from 'vitest';
import { AxiosError, type AxiosResponse } from 'axios';
import {
  createQueryClient,
  isRateLimitError,
  PERSISTABLE_QUERY_KEYS,
  shouldPersistQuery,
  dehydrateQueryFilter,
} from '../queryClientSetup';

describe('queryClientSetup', () => {
  it('QCS-005: queries retry network errors but not a 429', () => {
    const retry = createQueryClient().getDefaultOptions().queries?.retry;
    if (typeof retry !== 'function') throw new Error('retry should be a function');
    const rateLimited = new AxiosError('Too many', '429', undefined, undefined, {
      status: 429,
    } as AxiosResponse);
    expect(isRateLimitError(rateLimited)).toBe(true);
    expect(retry(0, rateLimited)).toBe(false);
    expect(retry(0, new Error('Network Error'))).toBe(true);
    expect(retry(3, new Error('Network Error'))).toBe(false);
  });

  it('QCS-006: mutations do not auto-retry and queries do not set global placeholderData', () => {
    const defaults = createQueryClient().getDefaultOptions();
    expect(defaults.mutations?.retry).toBe(0);
    expect(defaults.queries?.placeholderData).toBeUndefined();
  });

  it('QCS-001: PERSISTABLE_QUERY_KEYS includes all core and offline-critical query keys', () => {
    const requiredKeys = [
      'trips',
      'trip',
      'locations',
      'tripCities',
      'activities',
      'lodging',
      'transportation',
      'photos',
      'albums',
      'journal',
      'companions',
      'tags',
      'checklists',
      'savedLinks',
      'customItems',
      'budget-summary',
      'expenses',
      'emergency-card',
      'tripSeries',
      'user',
      'settings',
    ];

    for (const key of requiredKeys) {
      expect(PERSISTABLE_QUERY_KEYS).toContain(key);
    }
  });

  it('QCS-002: shouldPersistQuery accepts persistable keys and prefix-hyphenated variants', () => {
    expect(shouldPersistQuery(['trip', 123])).toBe(true);
    expect(shouldPersistQuery(['customItems', 123])).toBe(true);
    expect(shouldPersistQuery(['budget-summary', 123])).toBe(true);
    expect(shouldPersistQuery(['expenses', 123])).toBe(true);
    expect(shouldPersistQuery(['emergency-card', 123])).toBe(true);
    expect(shouldPersistQuery(['tripSeries', 5])).toBe(true);
    expect(shouldPersistQuery(['tripCities', 5])).toBe(true);
    // The Chronicle's day weather chips read from this, so they work offline.
    expect(shouldPersistQuery(['weather', 'trip', 5])).toBe(true);
    expect(shouldPersistQuery(['trip-stats', 123])).toBe(true);
  });

  it('QCS-003: shouldPersistQuery rejects non-persistable, empty, and non-string keys', () => {
    expect(shouldPersistQuery([])).toBe(false);
    expect(shouldPersistQuery([123])).toBe(false);
    expect(shouldPersistQuery(['geocode-search', 'Lisbon'])).toBe(false);
    expect(shouldPersistQuery(['flight-status', 'AA100'])).toBe(false);
  });

  it('QCS-004: dehydrateQueryFilter only persists successful queries with persistable keys', () => {
    expect(
      dehydrateQueryFilter({
        queryKey: ['emergency-card', 1],
        state: { status: 'success', data: {} },
      })
    ).toBe(true);

    expect(
      dehydrateQueryFilter({
        queryKey: ['customItems', 1],
        state: { status: 'pending' },
      })
    ).toBe(false);

    expect(
      dehydrateQueryFilter({
        queryKey: ['expenses', 1],
        state: { status: 'error' },
      })
    ).toBe(false);

    expect(
      dehydrateQueryFilter({
        queryKey: ['ephemeral-cache', 1],
        state: { status: 'success', data: {} },
      })
    ).toBe(false);
  });
});
