import { describe, it, expect } from 'vitest';
import { describeOpeningCheck, formatClockTime } from '../openingVerdict';

describe('describeOpeningCheck', () => {
  it('says nothing without a verdict', () => {
    expect(describeOpeningCheck(undefined)).toBeNull();
    expect(describeOpeningCheck(null)).toBeNull();
  });

  it('names the weekday of an all-day closure', () => {
    const text = describeOpeningCheck({ activityId: 1, status: 'CLOSED', closedAllDay: true, weekday: 1 });
    expect(text?.label).toBe('Closed Mondays');
    expect(text?.tone).toBe('warn');
  });

  it('says when a closed place opens later', () => {
    expect(describeOpeningCheck({ activityId: 1, status: 'CLOSED', closedAllDay: false, opensAt: '09:00' })?.label).toMatch(
      /^Opens 9:00\sAM$/
    );
  });

  it('still warns when it only knows the place is closed then', () => {
    expect(describeOpeningCheck({ activityId: 1, status: 'CLOSED', closedAllDay: false, opensAt: null })?.tone).toBe('warn');
  });

  it('shows the closing time, and warns when the visit runs past it', () => {
    expect(describeOpeningCheck({ activityId: 1, status: 'OPEN', closesAt: '17:00' })).toMatchObject({
      label: expect.stringMatching(/^Closes 5:00\sPM$/),
      tone: 'info',
    });
    expect(describeOpeningCheck({ activityId: 1, status: 'OPEN', closesAt: '17:00', runsPastClosing: true })).toMatchObject({
      label: expect.stringMatching(/^Runs past 5:00\sPM$/),
      tone: 'warn',
    });
    expect(describeOpeningCheck({ activityId: 1, status: 'OPEN', closesAt: '00:00' })?.label).toBe('Closes midnight');
  });

  it('says nothing for a place that never closes', () => {
    expect(describeOpeningCheck({ activityId: 1, status: 'OPEN', closesAt: null })).toBeNull();
  });
});

describe('formatClockTime', () => {
  it('uses the same 12-hour form as the rows, and reads a midnight closing as midnight', () => {
    expect(formatClockTime('09:30')).toMatch(/^9:30\sAM$/);
    expect(formatClockTime('12:00')).toMatch(/^12:00\sPM$/);
    expect(formatClockTime('00:00')).toBe('midnight');
    expect(formatClockTime('24:00')).toBe('midnight');
    expect(formatClockTime('later')).toBe('later');
  });
});
