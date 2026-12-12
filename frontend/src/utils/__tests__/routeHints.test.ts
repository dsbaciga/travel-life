import { describe, it, expect, beforeEach } from 'vitest';
import { installMemoryLocalStorage } from '../../test/memoryStorage';
import {
  formatStopDuration,
  readDismissals,
  routeDismissalsKey,
  skippedHintId,
  stopHintId,
  writeDismissals,
} from '../routeHints';

describe('routeHints', () => {
  beforeEach(() => installMemoryLocalStorage());

  it('formats a stop duration', () => {
    expect(formatStopDuration(45)).toBe('45 min');
    expect(formatStopDuration(60)).toBe('1 h');
    expect(formatStopDuration(80)).toBe('1 h 20 min');
    expect(formatStopDuration(-5)).toBe('0 min');
  });

  it('keeps dismissals per trip and user', () => {
    const a = routeDismissalsKey(1, 7);
    writeDismissals(a, new Set([skippedHintId('2027-03-14', 5), stopHintId('2027-03-14', { startedAt: 'x' })]));
    expect(readDismissals(a).size).toBe(2);
    expect(readDismissals(routeDismissalsKey(1, 8)).size).toBe(0);
    expect(readDismissals(routeDismissalsKey(2, 7)).size).toBe(0);
  });

  it('reads corrupt storage as nothing dismissed', () => {
    const key = routeDismissalsKey(1, 7);
    localStorage.setItem(key, '{not json');
    expect(readDismissals(key).size).toBe(0);
    localStorage.setItem(key, '{"a":1}');
    expect(readDismissals(key).size).toBe(0);
  });
});
