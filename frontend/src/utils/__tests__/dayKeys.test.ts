import { afterEach, describe, expect, it } from 'vitest';
import { dayKeyForDateOnly } from '../dayKeys';

/**
 * A date-only value keys to the same calendar day whatever zone the device is in, including zones
 * far behind or ahead of the trip's own zone.
 */
describe('dayKeyForDateOnly', () => {
  const originalTz = process.env.TZ;
  afterEach(() => {
    if (originalTz === undefined) delete process.env.TZ;
    else process.env.TZ = originalTz;
  });

  const deviceZones = ['America/New_York', 'Pacific/Auckland', 'Asia/Tokyo', 'Pacific/Kiritimati', 'UTC'];

  it.each(deviceZones)('keys date-only values with the device in %s', (zone) => {
    process.env.TZ = zone;
    expect(dayKeyForDateOnly('2026-11-12')).toBe('Thu, Nov 12, 2026');
    expect(dayKeyForDateOnly('2026-11-12T00:00:00.000Z')).toBe('Thu, Nov 12, 2026');
  });

  it('returns nothing for unparseable input', () => {
    expect(dayKeyForDateOnly('nope')).toBeNull();
  });
});
