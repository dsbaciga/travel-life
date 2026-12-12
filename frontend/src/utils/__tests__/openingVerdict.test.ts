import { describe, it, expect } from 'vitest';
import { describeOpeningCheck } from '../openingVerdict';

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
    expect(describeOpeningCheck({ activityId: 1, status: 'CLOSED', closedAllDay: false, opensAt: '09:00' })?.label).toBe(
      'Opens 09:00'
    );
  });

  it('still warns when it only knows the place is closed then', () => {
    expect(describeOpeningCheck({ activityId: 1, status: 'CLOSED', closedAllDay: false, opensAt: null })?.tone).toBe('warn');
  });

  it('shows the closing time, and warns when the visit runs past it', () => {
    expect(describeOpeningCheck({ activityId: 1, status: 'OPEN', closesAt: '17:00' })).toMatchObject({
      label: 'Closes 17:00',
      tone: 'info',
    });
    expect(describeOpeningCheck({ activityId: 1, status: 'OPEN', closesAt: '17:00', runsPastClosing: true })).toMatchObject({
      label: 'Runs past 17:00',
      tone: 'warn',
    });
  });

  it('says nothing for a place that never closes', () => {
    expect(describeOpeningCheck({ activityId: 1, status: 'OPEN', closesAt: null })).toBeNull();
  });
});
